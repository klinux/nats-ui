package handler

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"

	natsclient "nats-ui-backend/internal/nats"
)

// healthResponse turns a /healthz fetch into the reply for the UI.
//
// An unhealthy server answers 503 with a JSON body naming the problem. That is
// a successful answer to "how is the server?", so it is passed through as 200
// with the body intact; collapsing it into a 502 used to throw the reason away.
// Anything else — a monitor that cannot be reached, or an answer that is not a
// health report (a 401 from an auth proxy, an HTML error page) — is a gateway
// error, so the UI shows the failure instead of waiting for a status.
func healthResponse(data json.RawMessage, err error) (int, []byte) {
	if err == nil {
		return http.StatusOK, data
	}

	var merr *natsclient.MonitoringError
	if errors.As(err, &merr) && isHealthReport(merr.Body) {
		return http.StatusOK, merr.Body
	}

	body, marshalErr := json.Marshal(map[string]string{"error": err.Error()})
	if marshalErr != nil {
		log.Printf("server: encoding health error: %v", marshalErr)
		return http.StatusBadGateway, []byte(`{"error":"health check failed"}`)
	}
	return http.StatusBadGateway, body
}

// isHealthReport reports whether body is a /healthz answer: JSON with a string
// "status" field.
func isHealthReport(body []byte) bool {
	var report struct {
		Status *string `json:"status"`
	}
	return json.Unmarshal(body, &report) == nil && report.Status != nil
}
