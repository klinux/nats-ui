package middleware

import (
	"net/http"
	"strings"
)

// contentSecurityPolicy limits the SPA to its own origin. Scripts must come
// from files this server serves — no inline script, no eval — so an injected
// <script> does not run and cannot read the session token from localStorage.
//
// style-src keeps 'unsafe-inline' because React style props and the chart and
// sidebar components set inline styles; that cannot execute code. The Google
// Fonts hosts are the only third-party origins, from index.html.
var contentSecurityPolicy = strings.Join([]string{
	"default-src 'self'",
	"script-src 'self'",
	"style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
	"font-src 'self' https://fonts.gstatic.com data:",
	"img-src 'self' data: blob:",
	"connect-src 'self'",
	"object-src 'none'",
	"base-uri 'self'",
	"form-action 'self'",
	"frame-ancestors 'none'",
}, "; ")

// hstsMaxAge is one year, the value browsers' preload lists expect.
const hstsMaxAge = "max-age=31536000; includeSubDomains"

// SecurityHeaders sets browser hardening headers on every response — API,
// static assets and the SPA shell alike, which is why it wraps the whole HTTP
// handler instead of living in the gin chain the static files bypass.
//
// HSTS is only sent when the deployment is served over HTTPS (https
// BASE_URL); sending it over plain HTTP is ignored by browsers at best and
// locks users out of an HTTP-only install at worst.
func SecurityHeaders(https bool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			h := w.Header()
			h.Set("Content-Security-Policy", contentSecurityPolicy)
			h.Set("X-Content-Type-Options", "nosniff")
			h.Set("X-Frame-Options", "DENY")
			h.Set("Referrer-Policy", "no-referrer")
			h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()")
			h.Set("Cross-Origin-Opener-Policy", "same-origin")
			if https {
				h.Set("Strict-Transport-Security", hstsMaxAge)
			}
			next.ServeHTTP(w, r)
		})
	}
}
