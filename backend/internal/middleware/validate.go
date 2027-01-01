package middleware

import (
	"net/http"
	"regexp"
	"strings"

	"github.com/gin-gonic/gin"
)

// validName matches NATS-safe identifiers: alphanumeric, dash, underscore, dot
var validName = regexp.MustCompile(`^[a-zA-Z0-9_\-\.]+$`)

// maxNameLen bounds identifiers taken from requests.
const maxNameLen = 256

// maxSubjectLen bounds subjects taken from requests.
const maxSubjectLen = 1024

// IsValidName reports whether s is a safe NATS identifier of sane length, as
// used for stream, consumer and bucket names.
func IsValidName(s string) bool {
	return s != "" && len(s) <= maxNameLen && validName.MatchString(s)
}

// ValidatePathParam validates that a URL parameter is a safe NATS identifier.
func ValidatePathParam(paramName string) gin.HandlerFunc {
	return func(c *gin.Context) {
		value := c.Param(paramName)
		if value == "" {
			c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{"error": paramName + " is required"})
			return
		}
		if len(value) > maxNameLen {
			c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{"error": paramName + " is too long (max 256)"})
			return
		}
		if !validName.MatchString(value) {
			c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{"error": paramName + " contains invalid characters"})
			return
		}
		c.Next()
	}
}

// IsPublishSubject reports whether s is a literal subject a message can be
// sent to: dot-separated non-empty tokens, no wildcards, no whitespace.
func IsPublishSubject(s string) bool {
	if s == "" || len(s) > maxSubjectLen {
		return false
	}
	for _, token := range strings.Split(s, ".") {
		if token == "" || token == "*" || token == ">" || strings.ContainsAny(token, " \t\r\n*>") {
			return false
		}
	}
	return true
}
