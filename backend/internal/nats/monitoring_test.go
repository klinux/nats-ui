package nats

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
)

// A failing health check answers 503 with a JSON body that says why; callers
// need both, not just "HTTP 503".
func TestFetchMonitoringKeepsStatusAndBodyOnError(t *testing.T) {
	body := `{"status":"unavailable","status_code":503,"error":"JetStream stream 'A > ORDERS' is not current"}`
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusServiceUnavailable)
		if _, err := w.Write([]byte(body)); err != nil {
			t.Errorf("write: %v", err)
		}
	}))
	defer srv.Close()

	c := &Client{httpURL: srv.URL}
	_, err := c.FetchMonitoring("/healthz")

	var merr *MonitoringError
	if !errors.As(err, &merr) {
		t.Fatalf("err = %v, want *MonitoringError", err)
	}
	if merr.Status != http.StatusServiceUnavailable {
		t.Errorf("Status = %d, want 503", merr.Status)
	}
	if string(merr.Body) != body {
		t.Errorf("Body = %q, want the upstream body", merr.Body)
	}
}
