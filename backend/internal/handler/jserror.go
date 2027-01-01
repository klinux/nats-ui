package handler

import (
	"errors"
	"net/http"

	"github.com/nats-io/nats.go/jetstream"
)

// jetStreamStatus picks the HTTP status for a failed JetStream call. A request
// JetStream refused as malformed or conflicting is the caller's to fix, so it
// keeps JetStream's own 4xx code; anything else is the server's problem.
func jetStreamStatus(err error) int {
	var apiErr *jetstream.APIError
	if errors.As(err, &apiErr) && apiErr.Code >= 400 && apiErr.Code < 500 {
		return apiErr.Code
	}
	if errors.Is(err, jetstream.ErrInvalidStreamName) || errors.Is(err, jetstream.ErrStreamNameRequired) {
		return http.StatusBadRequest
	}
	return http.StatusInternalServerError
}
