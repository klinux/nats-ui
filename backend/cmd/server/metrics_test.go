package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"nats-ui-backend/internal/config"
	"nats-ui-backend/internal/metrics"
)

const testMetricsToken = "metrics-test-token-0123"

func fetch(t *testing.T, url, bearer string) (int, string) {
	t.Helper()
	req, err := http.NewRequest(http.MethodGet, url, nil)
	if err != nil {
		t.Fatal(err)
	}
	if bearer != "" {
		req.Header.Set("Authorization", "Bearer "+bearer)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatal(err)
	}
	return resp.StatusCode, string(body)
}

// With metrics off, or on their own listener, the public API port must not
// answer /metrics at all.
func TestAPIPortDoesNotServeMetricsWithoutAToken(t *testing.T) {
	for name, tune := range map[string]func(*config.Config){
		"disabled":     func(*config.Config) {},
		"own listener": func(cfg *config.Config) { cfg.MetricsAddr = ":19090" },
	} {
		t.Run(name, func(t *testing.T) {
			srv, _, _ := testServerWith(t, tune)
			_, body := fetch(t, srv.URL+"/metrics", "")
			if strings.Contains(body, "nats_ui_") {
				t.Fatalf("API port served metrics:\n%s", body)
			}
		})
	}
}

func TestAPIPortServesMetricsOnlyWithTheToken(t *testing.T) {
	srv, _, _ := testServerWith(t, func(cfg *config.Config) { cfg.MetricsToken = testMetricsToken })

	if status, _ := fetch(t, srv.URL+"/metrics", ""); status != http.StatusUnauthorized {
		t.Fatalf("without token: status %d, want 401", status)
	}
	if status, _ := fetch(t, srv.URL+"/metrics", "wrong-token-wrong-token"); status != http.StatusUnauthorized {
		t.Fatalf("wrong token: status %d, want 401", status)
	}
	status, body := fetch(t, srv.URL+"/metrics", testMetricsToken)
	if status != http.StatusOK || !strings.Contains(body, "nats_ui_nats_connected 1") {
		t.Fatalf("with token: status %d, body:\n%s", status, body)
	}
}

// Route labels are templates: two different stream names are one series, and
// a random path never becomes a label.
func TestRequestMetricsUseRouteTemplates(t *testing.T) {
	srv, auth, _ := testServerWith(t, func(cfg *config.Config) { cfg.MetricsToken = testMetricsToken })
	session, err := auth.GenerateToken("admin")
	if err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{"/api/streams/ORDERS", "/api/streams/PAYMENTS", "/api/definitely/not/a/route-7f3a"} {
		fetch(t, srv.URL+path, session)
	}

	_, body := fetch(t, srv.URL+"/metrics", testMetricsToken)
	if !strings.Contains(body, `route="/api/streams/:name"`) {
		t.Errorf("no templated stream route in:\n%s", body)
	}
	for _, raw := range []string{"ORDERS", "PAYMENTS", "route-7f3a"} {
		if strings.Contains(body, raw) {
			t.Errorf("raw path %q leaked into the labels", raw)
		}
	}
	if !strings.Contains(body, `route="unmatched"`) {
		t.Errorf("unmatched requests not folded into one route:\n%s", body)
	}
}

func TestOwnMetricsListenerHonoursTheToken(t *testing.T) {
	app := metrics.New()
	for name, tc := range map[string]struct {
		token, bearer string
		want          int
	}{
		"open":          {"", "", http.StatusOK},
		"token missing": {testMetricsToken, "", http.StatusUnauthorized},
		"token given":   {testMetricsToken, testMetricsToken, http.StatusOK},
	} {
		t.Run(name, func(t *testing.T) {
			cfg := &config.Config{MetricsAddr: ":19091", MetricsToken: tc.token}
			srv := httptest.NewServer(newMetricsServer(cfg, app).Handler)
			defer srv.Close()
			if status, _ := fetch(t, srv.URL+"/metrics", tc.bearer); status != tc.want {
				t.Fatalf("status %d, want %d", status, tc.want)
			}
			// Nothing but /metrics lives on this listener.
			if status, _ := fetch(t, srv.URL+"/api/health", tc.bearer); status != http.StatusNotFound {
				t.Fatalf("/api/health on the metrics listener: status %d, want 404", status)
			}
		})
	}
}
