package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

func roleRouter(t *testing.T, a *AuthMiddleware) *gin.Engine {
	t.Helper()
	gin.SetMode(gin.TestMode)
	r := gin.New()
	g := r.Group("", a.RequireAuth(), ReadOnlyForViewers("/auth/stream-ticket"))
	ok := func(c *gin.Context) { c.JSON(http.StatusOK, gin.H{"role": Role(c)}) }
	g.GET("/streams", ok)
	g.POST("/streams", ok)
	g.DELETE("/streams/:name", ok)
	g.POST("/auth/stream-ticket", ok)
	return r
}

func call(r *gin.Engine, method, path, token string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, nil)
	req.Header.Set("Authorization", "Bearer "+token)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	return w
}

func TestViewerCanReadButNotWrite(t *testing.T) {
	a := NewAuthMiddleware("role-test-secret")
	token, err := a.GenerateSessionToken("carol@example.com", "viewer")
	if err != nil {
		t.Fatal(err)
	}
	r := roleRouter(t, a)

	if w := call(r, http.MethodGet, "/streams", token); w.Code != http.StatusOK {
		t.Errorf("viewer GET: %d, want 200", w.Code)
	}
	for _, m := range []string{http.MethodPost, http.MethodDelete} {
		path := "/streams"
		if m == http.MethodDelete {
			path = "/streams/ORDERS"
		}
		if w := call(r, m, path, token); w.Code != http.StatusForbidden {
			t.Errorf("viewer %s: %d, want 403", m, w.Code)
		}
	}
	if w := call(r, http.MethodPost, "/auth/stream-ticket", token); w.Code != http.StatusOK {
		t.Errorf("viewer stream ticket: %d, want 200 (live views are reads)", w.Code)
	}
}

func TestAdminCanWrite(t *testing.T) {
	a := NewAuthMiddleware("role-test-secret")
	token, err := a.GenerateSessionToken("alice@example.com", "admin")
	if err != nil {
		t.Fatal(err)
	}
	if w := call(roleRouter(t, a), http.MethodPost, "/streams", token); w.Code != http.StatusOK {
		t.Fatalf("admin POST: %d, want 200", w.Code)
	}
}

// Tokens issued before roles existed carry none; every session then was an
// admin session, so they keep working until they expire.
func TestTokenWithoutRoleIsAdmin(t *testing.T) {
	a := NewAuthMiddleware("role-test-secret")
	legacy := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
		"sub": "admin", "iat": time.Now().Unix(), "exp": time.Now().Add(time.Hour).Unix(),
	})
	token, err := legacy.SignedString([]byte("role-test-secret"))
	if err != nil {
		t.Fatal(err)
	}
	w := call(roleRouter(t, a), http.MethodPost, "/streams", token)
	if w.Code != http.StatusOK || w.Body.String() != `{"role":"admin"}` {
		t.Fatalf("got %d %s, want 200 with role admin", w.Code, w.Body.String())
	}
}

func TestUnknownRoleIsRefused(t *testing.T) {
	a := NewAuthMiddleware("role-test-secret")
	if _, err := a.GenerateSessionToken("x", "root"); err == nil {
		t.Fatal("GenerateSessionToken accepted an unknown role")
	}
}
