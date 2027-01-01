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
// Only a monitor that cannot be reached, or that answers with something other
// than JSON, is a gateway error.
func healthResponse(data json.RawMessage, err error) (int, []byte) {
	if err == nil {
		return http.StatusOK, data
	}

	var merr *natsclient.MonitoringError
	if errors.As(err, &merr) && json.Valid(merr.Body) {
		return http.StatusOK, merr.Body
	}

	body, marshalErr := json.Marshal(map[string]string{"error": err.Error()})
	if marshalErr != nil {
		log.Printf("server: encoding health error: %v", marshalErr)
		return http.StatusBadGateway, []byte(`{"error":"health check failed"}`)
	}
	return http.StatusBadGateway, body
}
