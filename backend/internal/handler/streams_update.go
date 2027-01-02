package handler

import (
	"context"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/nats-io/nats.go/jetstream"
)

// streamFieldHints point a JetStream refusal of a stream update at the form
// field that caused it.
var streamFieldHints = []fieldHint{
	{"storage", "storage"},
	{"retention", "retention"},
	{"mirror", "mirror"},
	{"replicas", "replicas"},
	{"source", "sources"},
	{"subject", "subjects"},
}

// Update edits the fields the stream form shows. It starts from the stream's
// current configuration, so settings the form never displays (duplicate
// window, max message size, discard policy…) survive the save.
func (h *StreamsHandler) Update(c *gin.Context) {
	var settings streamSettings
	if err := c.ShouldBindJSON(&settings); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	req := createStreamRequest{Name: c.Param("name"), streamSettings: settings}
	if err := req.validate(); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	ctx, cancel := context.WithTimeout(c.Request.Context(), 5*time.Second)
	defer cancel()

	current, err := h.nc.JS().Stream(ctx, req.Name)
	if err != nil {
		respondJetStreamError(c, err, nil)
		return
	}

	cfg := mergeStreamEdit(current.CachedInfo().Config, req.toStreamConfig())
	stream, err := h.nc.JS().UpdateStream(ctx, cfg)
	if err != nil {
		respondJetStreamError(c, err, streamFieldHints)
		return
	}

	info, err := stream.Info(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, map[string]any{"config": info.Config, "state": info.State})
}

// mergeStreamEdit copies the form's fields onto the current configuration.
// An upstream that is still named keeps its current definition, so filters
// and transforms set outside the UI are not lost.
func mergeStreamEdit(current, edit jetstream.StreamConfig) jetstream.StreamConfig {
	current.Subjects = edit.Subjects
	current.Description = edit.Description
	current.MaxMsgs = edit.MaxMsgs
	current.MaxBytes = edit.MaxBytes
	current.MaxAge = edit.MaxAge
	current.Replicas = edit.Replicas
	current.Retention = edit.Retention
	current.Storage = edit.Storage

	if edit.Mirror == nil || current.Mirror == nil || edit.Mirror.Name != current.Mirror.Name {
		current.Mirror = edit.Mirror
	}

	existing := make(map[string]*jetstream.StreamSource, len(current.Sources))
	for _, src := range current.Sources {
		existing[src.Name] = src
	}
	sources := make([]*jetstream.StreamSource, 0, len(edit.Sources))
	for _, src := range edit.Sources {
		if kept, ok := existing[src.Name]; ok {
			src = kept
		}
		sources = append(sources, src)
	}
	current.Sources = sources
	return current
}
