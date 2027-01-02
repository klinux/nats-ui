package metrics

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func scrape(t *testing.T, h http.Handler, auth string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, "/metrics", nil)
	if auth != "" {
		req.Header.Set("Authorization", auth)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	return w
}

func TestAppExposesTheInstrumentsItIsFed(t *testing.T) {
	app := New()
	app.ObserveRequest(http.MethodGet, "/api/streams/:name", http.StatusOK, 20*time.Millisecond)
	app.StreamOpened()
	app.StreamOpened()
	app.StreamClosed()
	app.LoginFailed()
	app.LoginLockedOut()
	app.WatchNATS(func() bool { return true })

	var buf bytes.Buffer
	if err := app.Registry().Write(&buf); err != nil {
		t.Fatal(err)
	}
	out := buf.String()
	for _, want := range []string{
		`nats_ui_http_requests_total{method="GET",route="/api/streams/:name",code="200"} 1`,
		`nats_ui_http_request_duration_seconds_count{method="GET",route="/api/streams/:name"} 1`,
		"nats_ui_sse_streams_open 1",
		"nats_ui_login_failures_total 1",
		"nats_ui_login_lockouts_total 1",
		"nats_ui_nats_connected 1",
	} {
		if !strings.Contains(out, want) {
			t.Errorf("missing %q in:\n%s", want, out)
		}
	}
}

func TestHandlerWithoutTokenServesEveryone(t *testing.T) {
	w := scrape(t, Handler(New().Registry(), ""), "")
	if w.Code != http.StatusOK {
		t.Fatalf("status %d, want 200", w.Code)
	}
	if ct := w.Header().Get("Content-Type"); !strings.HasPrefix(ct, "text/plain; version=0.0.4") {
		t.Errorf("Content-Type %q", ct)
	}
}

func TestHandlerWithTokenRefusesOthers(t *testing.T) {
	h := Handler(New().Registry(), "s3cret-token")
	for name, auth := range map[string]string{
		"no header":    "",
		"wrong token":  "Bearer nope",
		"not a bearer": "Basic s3cret-token",
		"prefix only":  "Bearer s3cret",
	} {
		if w := scrape(t, h, auth); w.Code != http.StatusUnauthorized {
			t.Errorf("%s: status %d, want 401", name, w.Code)
		}
	}
	if w := scrape(t, h, "Bearer s3cret-token"); w.Code != http.StatusOK {
		t.Fatalf("right token: status %d, want 200", w.Code)
	}
}
