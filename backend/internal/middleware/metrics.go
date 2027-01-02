package middleware

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
)

// RequestRecorder receives one observation per served request.
type RequestRecorder interface {
	ObserveRequest(method, route string, status int, d time.Duration)
}

// unmatchedRoute labels requests no route matched (404s, probes, scanners),
// so arbitrary paths never become series of their own.
const unmatchedRoute = "unmatched"

// knownMethods bounds the method label the same way.
var knownMethods = map[string]bool{
	http.MethodGet: true, http.MethodHead: true, http.MethodPost: true, http.MethodPut: true,
	http.MethodPatch: true, http.MethodDelete: true, http.MethodOptions: true,
}

// RecordRequests reports every request by its route template (such as
// /api/streams/:name) rather than its path. A nil recorder disables it.
func RecordRequests(rec RequestRecorder) gin.HandlerFunc {
	if rec == nil {
		return func(c *gin.Context) { c.Next() }
	}
	return func(c *gin.Context) {
		start := time.Now()
		c.Next()

		route := c.FullPath()
		if route == "" {
			route = unmatchedRoute
		}
		method := c.Request.Method
		if !knownMethods[method] {
			method = "OTHER"
		}
		rec.ObserveRequest(method, route, c.Writer.Status(), time.Since(start))
	}
}
