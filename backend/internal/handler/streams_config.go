package handler

import (
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/nats-io/nats.go/jetstream"

	"nats-ui-backend/internal/middleware"
)

// streamNameRule is what JetStream accepts as a stream name. It is stricter
// than the general identifier check: a dot would read as a subject separator.
const streamNameRule = "stream names may only contain letters, digits, '-' and '_'"

// isStreamName reports whether JetStream would accept s as a stream name.
func isStreamName(s string) bool {
	return middleware.IsValidName(s) && !strings.Contains(s, ".")
}

// streamSourceRequest names an upstream stream for a mirror or a source.
type streamSourceRequest struct {
	Name string `json:"name"`
}

// streamSettings are the fields the create and edit forms share.
type streamSettings struct {
	Subjects    []string              `json:"subjects"`
	Description string                `json:"description"`
	Retention   string                `json:"retention"`
	Storage     string                `json:"storage"`
	MaxMsgs     int64                 `json:"maxMsgs"`
	MaxBytes    int64                 `json:"maxBytes"`
	MaxAge      int64                 `json:"maxAge"` // seconds
	Replicas    int                   `json:"replicas"`
	Mirror      *streamSourceRequest  `json:"mirror"`
	Sources     []streamSourceRequest `json:"sources"`
}

type createStreamRequest struct {
	Name string `json:"name" binding:"required"`
	streamSettings
}

// validate normalises the request and rejects shapes JetStream would refuse,
// with a message a person can act on instead of a raw API error code.
//
// A stream takes its messages either from subjects, from one mirrored stream,
// or from a list of source streams (optionally alongside subjects). A mirror
// is an exact copy, so it can have neither subjects nor sources.
func (req *createStreamRequest) validate() error {
	if !isStreamName(req.Name) {
		return errors.New(streamNameRule)
	}
	if err := req.validateLimits(); err != nil {
		return err
	}

	subjects := req.Subjects[:0]
	for _, s := range req.Subjects {
		if s = strings.TrimSpace(s); s != "" {
			subjects = append(subjects, s)
		}
	}
	req.Subjects = subjects

	if req.Mirror != nil {
		if len(req.Subjects) > 0 {
			return errors.New("a mirror cannot have subjects: it copies the mirrored stream exactly")
		}
		if len(req.Sources) > 0 {
			return errors.New("a mirror cannot also have sources")
		}
		return validateUpstream(req.Name, req.Mirror.Name)
	}

	seen := make(map[string]bool, len(req.Sources))
	for _, src := range req.Sources {
		if err := validateUpstream(req.Name, src.Name); err != nil {
			return err
		}
		if seen[src.Name] {
			return fmt.Errorf("source %q is listed twice", src.Name)
		}
		seen[src.Name] = true
	}

	if len(req.Subjects) == 0 && len(req.Sources) == 0 {
		return errors.New("a stream needs at least one subject, a mirror, or a source")
	}
	return nil
}

// fieldError is a validation failure the client can pin on one field.
type fieldError struct{ field, msg string }

func (e *fieldError) Error() string { return e.msg }

// respondInvalid answers a failed validation with 400, naming the field when
// the failure belongs to one.
func respondInvalid(c *gin.Context, err error) {
	body := gin.H{"error": err.Error()}
	var fe *fieldError
	if errors.As(err, &fe) {
		body["field"] = fe.field
	}
	c.JSON(http.StatusBadRequest, body)
}

// validateLimits accepts JetStream's encoding: -1 is unlimited for max msgs
// and max bytes, and 0 is forever for max age.
func (req *createStreamRequest) validateLimits() error {
	switch {
	case req.MaxMsgs < -1:
		return &fieldError{"maxMsgs", "max messages must be -1 (unlimited) or more"}
	case req.MaxBytes < -1:
		return &fieldError{"maxBytes", "max bytes must be -1 (unlimited) or more"}
	case req.MaxAge < 0:
		return &fieldError{"maxAge", "max age must be 0 (forever) or more seconds"}
	}
	return nil
}

func validateUpstream(stream, upstream string) error {
	if !isStreamName(upstream) {
		return fmt.Errorf("upstream stream name %q is invalid: %s", upstream, streamNameRule)
	}
	if upstream == stream {
		return errors.New("a stream cannot mirror or source itself")
	}
	return nil
}

func (req *createStreamRequest) toStreamConfig() jetstream.StreamConfig {
	cfg := jetstream.StreamConfig{
		Name:        req.Name,
		Subjects:    req.Subjects,
		Description: req.Description,
		MaxMsgs:     req.MaxMsgs,
		MaxBytes:    req.MaxBytes,
		MaxAge:      time.Duration(req.MaxAge) * time.Second,
		Replicas:    req.Replicas,
	}
	if req.Mirror != nil {
		cfg.Mirror = &jetstream.StreamSource{Name: req.Mirror.Name}
	}
	for _, src := range req.Sources {
		cfg.Sources = append(cfg.Sources, &jetstream.StreamSource{Name: src.Name})
	}
	switch req.Retention {
	case "interest":
		cfg.Retention = jetstream.InterestPolicy
	case "workqueue":
		cfg.Retention = jetstream.WorkQueuePolicy
	default:
		cfg.Retention = jetstream.LimitsPolicy
	}
	switch req.Storage {
	case "memory":
		cfg.Storage = jetstream.MemoryStorage
	default:
		cfg.Storage = jetstream.FileStorage
	}
	if cfg.Replicas == 0 {
		cfg.Replicas = 1
	}
	return cfg
}
