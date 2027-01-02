package handler

import (
	"context"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

// updateConsumerRequest holds the consumer settings JetStream lets an update
// change. Each is optional: a field left out keeps its current value. Ack
// policy, deliver policy and max waiting are fixed at creation, so they are
// not accepted here at all.
type updateConsumerRequest struct {
	Description   *string `json:"description"`
	FilterSubject *string `json:"filterSubject"`
	MaxDeliver    *int    `json:"maxDeliver"`    // -1 for unlimited
	MaxAckPending *int    `json:"maxAckPending"` // -1 for unlimited
	AckWait       *int64  `json:"ackWait"`       // seconds
}

// validate returns the field at fault and why, or "" when the request is fine.
func (req *updateConsumerRequest) validate() (field, reason string) {
	switch {
	case req.MaxDeliver != nil && (*req.MaxDeliver == 0 || *req.MaxDeliver < -1):
		return "maxDeliver", "max deliver must be -1 (unlimited) or at least 1"
	case req.MaxAckPending != nil && (*req.MaxAckPending == 0 || *req.MaxAckPending < -1):
		return "maxAckPending", "max ack pending must be -1 (unlimited) or at least 1"
	case req.AckWait != nil && *req.AckWait < 1:
		return "ackWait", "ack wait must be at least 1 second"
	case req.FilterSubject != nil && strings.ContainsAny(*req.FilterSubject, " \t\r\n"):
		return "filterSubject", "filter subject must not contain spaces"
	}
	return "", ""
}

// consumerFieldHints point a JetStream refusal of a consumer update at the
// form field that caused it.
var consumerFieldHints = []fieldHint{
	{"filter", "filterSubject"},
	{"ack wait", "ackWait"},
	{"max deliver", "maxDeliver"},
	{"max ack pending", "maxAckPending"},
	{"description", "description"},
}

// Update changes the editable settings of a consumer and keeps the rest.
func (h *ConsumersHandler) Update(c *gin.Context) {
	var req updateConsumerRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if field, reason := req.validate(); field != "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": reason, "field": field})
		return
	}

	ctx, cancel := context.WithTimeout(c.Request.Context(), 5*time.Second)
	defer cancel()

	streamName := c.Param("name")
	stream, err := h.nc.JS().Stream(ctx, streamName)
	if err != nil {
		respondJetStreamError(c, err, nil)
		return
	}
	consumer, err := stream.Consumer(ctx, c.Param("consumer"))
	if err != nil {
		respondJetStreamError(c, err, nil)
		return
	}

	cfg := consumer.CachedInfo().Config
	if req.Description != nil {
		cfg.Description = *req.Description
	}
	if req.FilterSubject != nil {
		cfg.FilterSubject = strings.TrimSpace(*req.FilterSubject)
		cfg.FilterSubjects = nil
	}
	if req.MaxDeliver != nil {
		cfg.MaxDeliver = *req.MaxDeliver
	}
	if req.MaxAckPending != nil {
		cfg.MaxAckPending = *req.MaxAckPending
	}
	if req.AckWait != nil {
		cfg.AckWait = time.Duration(*req.AckWait) * time.Second
	}

	updated, err := stream.UpdateConsumer(ctx, cfg)
	if err != nil {
		respondJetStreamError(c, err, consumerFieldHints)
		return
	}
	info, err := updated.Info(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, consumerPayload(streamName, info))
}
