package handler

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/nats-io/nats.go"

	"nats-ui-backend/internal/audit"
	"nats-ui-backend/internal/middleware"
)

const (
	// defaultRequestTimeoutMs applies when a request names no timeout.
	defaultRequestTimeoutMs = 5_000
	// maxRequestTimeoutMs caps how long one request may hold a goroutine and
	// an inbox subscription waiting for a reply. It matches the UI's limit.
	maxRequestTimeoutMs = 30_000
)

type requestReplyReq struct {
	Subject string            `json:"subject" binding:"required"`
	Data    json.RawMessage   `json:"data" binding:"required"`
	Headers map[string]string `json:"headers"`
	Timeout int               `json:"timeout"` // milliseconds; 0 means the default
}

func (req *requestReplyReq) timeout() (time.Duration, error) {
	switch {
	case req.Timeout < 0 || req.Timeout > maxRequestTimeoutMs:
		return 0, fmt.Errorf("timeout must be between 1 and %d milliseconds", maxRequestTimeoutMs)
	case req.Timeout == 0:
		return defaultRequestTimeoutMs * time.Millisecond, nil
	default:
		return time.Duration(req.Timeout) * time.Millisecond, nil
	}
}

// RequestReply sends one request and waits for the first reply, at most the
// requested timeout, and no longer than the caller stays connected.
func (h *MessagesHandler) RequestReply(c *gin.Context) {
	var req requestReplyReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	audit.SetResource(c, "subject", req.Subject)
	if !middleware.IsPublishSubject(req.Subject) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "subject must be a literal subject: no wildcards or spaces"})
		return
	}
	timeout, err := req.timeout()
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	msg := &nats.Msg{Subject: req.Subject, Data: req.Data}
	if len(req.Headers) > 0 {
		msg.Header = nats.Header{}
		for k, v := range req.Headers {
			msg.Header.Set(k, v)
		}
	}

	ctx, cancel := context.WithTimeout(c.Request.Context(), timeout)
	defer cancel()
	resp, err := h.nc.Conn().RequestMsgWithContext(ctx, msg)
	if err != nil {
		status, message := requestError(c.Request.Context(), err, timeout)
		c.JSON(status, gin.H{"error": message})
		return
	}

	var data any
	if err := json.Unmarshal(resp.Data, &data); err != nil {
		data = string(resp.Data)
	}
	c.JSON(http.StatusOK, map[string]any{
		"subject":   resp.Subject,
		"data":      data,
		"headers":   flattenHeaders(resp.Header),
		"timestamp": time.Now().UnixMilli(),
	})
}

// requestError maps a failed request to a status and a message a person can
// act on. parent is the caller's request context.
func requestError(parent context.Context, err error, timeout time.Duration) (int, string) {
	switch {
	case errors.Is(err, nats.ErrNoResponders):
		return http.StatusServiceUnavailable, "no service is listening on this subject"
	case parent.Err() != nil:
		// The caller left; nobody will read this answer.
		log.Printf("messages: request abandoned by client: %v", err)
		return http.StatusRequestTimeout, "request cancelled"
	case errors.Is(err, context.DeadlineExceeded), errors.Is(err, nats.ErrTimeout):
		return http.StatusGatewayTimeout, fmt.Sprintf("no reply within %v", timeout)
	default:
		log.Printf("messages: request failed: %v", err)
		return http.StatusBadGateway, err.Error()
	}
}

// flattenHeaders keeps the first value of each NATS header, the shape the UI
// shows.
func flattenHeaders(h nats.Header) map[string]string {
	out := make(map[string]string, len(h))
	for k, v := range h {
		if len(v) > 0 {
			out[k] = v[0]
		}
	}
	return out
}
