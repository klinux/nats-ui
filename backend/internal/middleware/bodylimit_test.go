package middleware

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func bodyLimitRouter(limit int64) *gin.Engine {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(LimitJSONBody(limit))
	bind := func(c *gin.Context) {
		var body map[string]any
		if err := c.ShouldBindJSON(&body); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		c.Status(http.StatusOK)
	}
	r.POST("/json", bind)
	r.PUT("/objectstore/:bucket/objects/:name", bind)
	return r
}

func send(r *gin.Engine, method, path, body string) *httptest.ResponseRecorder {
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(method, path, strings.NewReader(body)))
	return w
}

func TestLimitJSONBodyRefusesOversizedBodies(t *testing.T) {
	r := bodyLimitRouter(32)
	big := `{"data":"` + strings.Repeat("x", 64) + `"}`

	if w := send(r, http.MethodPost, "/json", big); w.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("oversized body: status %d, want 413 (%s)", w.Code, w.Body.String())
	}
	if w := send(r, http.MethodPost, "/json", `{"a":1}`); w.Code != http.StatusOK {
		t.Fatalf("small body: status %d, want 200", w.Code)
	}
}

func TestLimitJSONBodyRefusesADeclaredOversizedBodyUpFront(t *testing.T) {
	r := bodyLimitRouter(32)
	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/json", strings.NewReader(`{}`))
	req.ContentLength = 1 << 30
	r.ServeHTTP(w, req)
	if w.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("declared 1 GiB body: status %d, want 413", w.Code)
	}
}

func TestLimitJSONBodyLeavesObjectUploadsToTheirOwnLimit(t *testing.T) {
	r := bodyLimitRouter(32)
	big := `{"data":"` + strings.Repeat("x", 64) + `"}`
	if w := send(r, http.MethodPut, "/objectstore/b/objects/o", big); w.Code != http.StatusOK {
		t.Fatalf("object upload: status %d, want 200", w.Code)
	}
}
