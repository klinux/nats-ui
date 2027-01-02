package metrics

import (
	"bytes"
	"crypto/sha256"
	"crypto/subtle"
	"log"
	"net/http"
	"strings"
)

// contentType is the Prometheus text exposition format, version 0.0.4.
const contentType = "text/plain; version=0.0.4; charset=utf-8"

// Handler serves the registry. With a token, only requests carrying
// "Authorization: Bearer <token>" are answered; without one, everyone is,
// which is only acceptable on a listener of its own.
func Handler(reg *Registry, token string) http.Handler {
	want := sha256.Sum256([]byte(token))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if token != "" && !bearerMatches(r.Header.Get("Authorization"), want) {
			w.Header().Set("WWW-Authenticate", `Bearer realm="metrics"`)
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}

		// Render first, so a failure is a clean 500 rather than half a scrape.
		var buf bytes.Buffer
		if err := reg.Write(&buf); err != nil {
			log.Printf("metrics: rendering: %v", err)
			http.Error(w, "metrics unavailable", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", contentType)
		w.Header().Set("Cache-Control", "no-store")
		if _, err := w.Write(buf.Bytes()); err != nil {
			log.Printf("metrics: writing response: %v", err)
		}
	})
}

// bearerMatches compares digests, so the check takes the same time whatever
// the length or content of the presented token.
func bearerMatches(header string, want [sha256.Size]byte) bool {
	presented, ok := strings.CutPrefix(header, "Bearer ")
	if !ok {
		return false
	}
	got := sha256.Sum256([]byte(presented))
	return subtle.ConstantTimeCompare(got[:], want[:]) == 1
}
