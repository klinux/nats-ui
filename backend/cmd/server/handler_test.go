package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"nats-ui-backend/internal/config"
)

// TestSecurityHeadersCoverStaticFiles guards the wiring: static assets are
// served by http.FileServer outside gin, so headers set in the gin chain would
// never reach index.html — the one response a CSP exists to protect.
func TestSecurityHeadersCoverStaticFiles(t *testing.T) {
	dir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dir, "static"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "static", "app.js"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	t.Chdir(dir)

	api := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusOK) })
	h := newHTTPHandler(&config.Config{BaseURL: "https://nats-ui.example.com"}, api)

	for _, path := range []string{"/app.js", "/api/health"} {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
		if rec.Code != http.StatusOK {
			t.Fatalf("GET %s = %d", path, rec.Code)
		}
		if rec.Header().Get("Content-Security-Policy") == "" {
			t.Errorf("GET %s: no Content-Security-Policy", path)
		}
		if rec.Header().Get("Strict-Transport-Security") == "" {
			t.Errorf("GET %s: no HSTS for an https BASE_URL", path)
		}
	}
}

func TestNoHSTSForPlainHTTPBaseURL(t *testing.T) {
	api := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusOK) })
	h := newHTTPHandler(&config.Config{BaseURL: "http://localhost:8080"}, api)

	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/health", nil))
	if got := rec.Header().Get("Strict-Transport-Security"); got != "" {
		t.Errorf("HSTS = %q for a plain-HTTP BASE_URL", got)
	}
}
