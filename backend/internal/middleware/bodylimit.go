package middleware

import (
	"bytes"
	"io"
	"log"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
)

// DefaultMaxJSONBody bounds API request bodies. It is well above NATS's
// default 1 MiB max_payload, so any message the server accepts can be
// published, while a client can no longer make the backend buffer gigabytes.
const DefaultMaxJSONBody int64 = 8 << 20 // 8 MiB

// LimitJSONBody refuses request bodies larger than limit with 413. A body that
// declares a larger size is refused before it is read; any other is read up to
// the limit before the handler runs. Handlers bind the whole body anyway, so
// reading it here costs no extra memory and lets the refusal be a clear 413
// rather than a bind error.
//
// Object uploads are left alone: they stream under their own MAX_UPLOAD_SIZE.
func LimitJSONBody(limit int64) gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.Request.Body == nil || c.Request.Body == http.NoBody || isObjectUpload(c) {
			c.Next()
			return
		}
		if c.Request.ContentLength > limit {
			refuseTooLarge(c)
			return
		}

		body, err := io.ReadAll(io.LimitReader(c.Request.Body, limit+1))
		if err != nil {
			log.Printf("request body: reading %s: %v", c.Request.URL.Path, err)
			c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{"error": "could not read request body"})
			return
		}
		if int64(len(body)) > limit {
			refuseTooLarge(c)
			return
		}
		c.Request.Body = io.NopCloser(bytes.NewReader(body))
		c.Next()
	}
}

func refuseTooLarge(c *gin.Context) {
	c.AbortWithStatusJSON(http.StatusRequestEntityTooLarge, gin.H{"error": "request body too large"})
}

// isObjectUpload matches PUT .../objectstore/:bucket/objects/:name.
func isObjectUpload(c *gin.Context) bool {
	path := c.FullPath()
	return c.Request.Method == http.MethodPut &&
		strings.Contains(path, "/objectstore/") && strings.Contains(path, "/objects/")
}
