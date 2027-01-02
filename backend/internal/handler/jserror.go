package handler

import (
	"errors"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/nats-io/nats.go/jetstream"
)

// refusedConfig lists JetStream error codes that reject a configuration the
// caller sent, although JetStream reports them with status 500.
var refusedConfig = map[jetstream.ErrorCode]bool{
	10012: true, // consumer create or update refused ("… can not be updated")
	10052: true, // stream configuration update refused
	10074: true, // replicas > 1 on a server that is not clustered
}

// jetStreamStatus picks the HTTP status for a failed JetStream call. A request
// JetStream refused as malformed or conflicting is the caller's to fix, so it
// gets a 4xx; anything else is the server's problem.
func jetStreamStatus(err error) int {
	var apiErr *jetstream.APIError
	if errors.As(err, &apiErr) {
		switch {
		case apiErr.Code >= 400 && apiErr.Code < 500:
			return apiErr.Code
		case refusedConfig[apiErr.ErrorCode]:
			return http.StatusBadRequest
		}
	}
	switch {
	case errors.Is(err, jetstream.ErrStreamNotFound), errors.Is(err, jetstream.ErrConsumerNotFound):
		return http.StatusNotFound
	case errors.Is(err, jetstream.ErrInvalidStreamName), errors.Is(err, jetstream.ErrStreamNameRequired):
		return http.StatusBadRequest
	}
	return http.StatusInternalServerError
}

// fieldHint maps a word in JetStream's error description to a form field.
type fieldHint struct{ word, field string }

// refusedField names the form field a refusal is about, or "" when the
// description mentions none of the hints. The first matching hint wins.
func refusedField(err error, hints []fieldHint) string {
	var apiErr *jetstream.APIError
	if !errors.As(err, &apiErr) {
		return ""
	}
	desc := strings.ToLower(apiErr.Description)
	for _, h := range hints {
		if strings.Contains(desc, h.word) {
			return h.field
		}
	}
	return ""
}

// respondJetStreamError answers a failed JetStream call with its status, the
// server's message and, for a client error, the field at fault when known.
func respondJetStreamError(c *gin.Context, err error, hints []fieldHint) {
	status := jetStreamStatus(err)
	body := gin.H{"error": err.Error()}
	if status < 500 {
		if field := refusedField(err, hints); field != "" {
			body["field"] = field
		}
	}
	c.JSON(status, body)
}
