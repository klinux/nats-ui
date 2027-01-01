package middleware

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func serveWithHeaders(t *testing.T, https bool) http.Header {
	t.Helper()
	h := SecurityHeaders(https)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))
	return rec.Header()
}

func TestSecurityHeadersAreSet(t *testing.T) {
	h := serveWithHeaders(t, false)

	want := map[string]string{
		"X-Content-Type-Options": "nosniff",
		"X-Frame-Options":        "DENY",
		"Referrer-Policy":        "no-referrer",
	}
	for k, v := range want {
		if got := h.Get(k); got != v {
			t.Errorf("%s = %q, want %q", k, got, v)
		}
	}
	if h.Get("Permissions-Policy") == "" {
		t.Error("Permissions-Policy missing")
	}
}

func TestContentSecurityPolicy(t *testing.T) {
	csp := serveWithHeaders(t, false).Get("Content-Security-Policy")
	for _, directive := range []string{
		"default-src 'self'",
		"script-src 'self'",
		"frame-ancestors 'none'",
		"object-src 'none'",
		"base-uri 'self'",
		"form-action 'self'",
	} {
		if !strings.Contains(csp, directive) {
			t.Errorf("CSP %q lacks %q", csp, directive)
		}
	}
	// Inline scripts are the XSS vector that matters; allowing them would
	// make the policy decorative.
	if scriptSrc := directiveValue(csp, "script-src"); strings.Contains(scriptSrc, "unsafe-inline") || strings.Contains(scriptSrc, "unsafe-eval") {
		t.Errorf("script-src must not allow inline or eval: %q", scriptSrc)
	}
}

func TestHSTSOnlyOverHTTPS(t *testing.T) {
	if got := serveWithHeaders(t, false).Get("Strict-Transport-Security"); got != "" {
		t.Errorf("HSTS sent for a plain-HTTP deployment: %q", got)
	}
	if got := serveWithHeaders(t, true).Get("Strict-Transport-Security"); !strings.HasPrefix(got, "max-age=") {
		t.Errorf("HSTS = %q, want max-age=…", got)
	}
}

func directiveValue(csp, name string) string {
	for _, d := range strings.Split(csp, ";") {
		d = strings.TrimSpace(d)
		if strings.HasPrefix(d, name+" ") {
			return d
		}
	}
	return ""
}
