package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"testing"

	natsclient "nats-ui-backend/internal/nats"
)

func TestHealthResponse(t *testing.T) {
	unhealthy := []byte(`{"status":"unavailable","status_code":503,"error":"not current"}`)

	tests := []struct {
		name       string
		data       []byte
		err        error
		wantStatus int
		wantBody   string // exact body; empty means check wantError instead
		wantError  bool
	}{
		{"healthy passes through", []byte(`{"status":"ok"}`), nil, http.StatusOK, `{"status":"ok"}`, false},
		// An unhealthy server is a successful answer to "how is the server?":
		// the UI must get the reason, not a transport error.
		{"unhealthy keeps the reason", nil, &natsclient.MonitoringError{Path: "/healthz", Status: 503, Body: unhealthy}, http.StatusOK, string(unhealthy), false},
		// A monitor behind auth answers 401 with JSON that is not a health
		// report; passing it through left the card on "Checking…" forever.
		{"JSON without a status is a gateway error", nil, &natsclient.MonitoringError{Path: "/healthz", Status: 401, Body: []byte(`{"error":"unauthorized"}`)}, http.StatusBadGateway, "", true},
		{"non-JSON upstream error is a gateway error", nil, &natsclient.MonitoringError{Path: "/healthz", Status: 503, Body: []byte("<html>")}, http.StatusBadGateway, "", true},
		{"unreachable monitor is a gateway error", nil, errors.New("connection refused"), http.StatusBadGateway, "", true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			status, body := healthResponse(tt.data, tt.err)
			if status != tt.wantStatus {
				t.Errorf("status = %d, want %d", status, tt.wantStatus)
			}
			if tt.wantBody != "" && string(body) != tt.wantBody {
				t.Errorf("body = %s, want %s", body, tt.wantBody)
			}
			if tt.wantError {
				var payload map[string]string
				if err := json.Unmarshal(body, &payload); err != nil || payload["error"] == "" {
					t.Errorf("body %s is not a {\"error\": …} payload", body)
				}
			}
		})
	}
}
