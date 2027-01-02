package handler

import (
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	"nats-ui-backend/internal/config"
	"nats-ui-backend/internal/middleware"
)

func loginRouter(t *testing.T) *gin.Engine {
	t.Helper()
	gin.SetMode(gin.TestMode)

	cfg := &config.Config{JWTSecret: "login-test-secret", AdminUser: "admin", AdminPass: "correct-horse"}
	h := NewAuthHandler(cfg, middleware.NewAuthMiddleware(cfg.JWTSecret))
	h.guard = middleware.NewLoginGuard(middleware.LoginGuardConfig{PerIP: 3, PerUser: 50, Window: time.Minute, Capacity: 100})

	r := gin.New()
	r.POST("/api/auth/login", h.Login)
	return r
}

func login(r *gin.Engine, user, pass string) *httptest.ResponseRecorder {
	w := httptest.NewRecorder()
	body := `{"username":"` + user + `","password":"` + pass + `"}`
	req := httptest.NewRequest(http.MethodPost, "/api/auth/login", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.RemoteAddr = "203.0.113.7:5555"
	r.ServeHTTP(w, req)
	return w
}

func TestLoginLocksOutAfterRepeatedFailures(t *testing.T) {
	r := loginRouter(t)

	for i := 0; i < 3; i++ {
		if w := login(r, "admin", "guess"); w.Code != http.StatusUnauthorized {
			t.Fatalf("attempt %d = %d, want 401", i+1, w.Code)
		}
	}

	// Once blocked, even the right password is refused: otherwise the block
	// would tell an attacker exactly when a guess was correct.
	w := login(r, "admin", "correct-horse")
	if w.Code != http.StatusTooManyRequests {
		t.Fatalf("blocked attempt = %d, want 429 (body %s)", w.Code, w.Body)
	}
	secs, err := strconv.Atoi(w.Header().Get("Retry-After"))
	if err != nil || secs < 1 || secs > 60 {
		t.Errorf("Retry-After = %q, want whole seconds within the window", w.Header().Get("Retry-After"))
	}
	if strings.Contains(w.Body.String(), "token") {
		t.Errorf("blocked attempt returned a token: %s", w.Body)
	}
}

func TestLoginUnknownUsersCountToo(t *testing.T) {
	r := loginRouter(t)

	for _, u := range []string{"root", "administrator", "test"} {
		login(r, u, "x")
	}
	if w := login(r, "admin", "correct-horse"); w.Code != http.StatusTooManyRequests {
		t.Errorf("status = %d, want 429: probing usernames must spend the same budget", w.Code)
	}
}

func TestLoginSuccessResetsTheBudget(t *testing.T) {
	r := loginRouter(t)

	login(r, "admin", "typo")
	login(r, "admin", "typo")
	if w := login(r, "admin", "correct-horse"); w.Code != http.StatusOK {
		t.Fatalf("valid login = %d, want 200", w.Code)
	}
	login(r, "admin", "typo")
	login(r, "admin", "typo")
	if w := login(r, "admin", "correct-horse"); w.Code != http.StatusOK {
		t.Errorf("valid login after a reset = %d, want 200", w.Code)
	}
}

func TestSameUsername(t *testing.T) {
	cases := []struct {
		a, b string
		want bool
	}{
		{"admin", "admin", true},
		{"admin", "admi", false},
		{"admin", "administrator", false},
		{"Admin", "admin", false},
		{"", "admin", false},
	}
	for _, tc := range cases {
		if got := sameUsername(tc.a, tc.b); got != tc.want {
			t.Errorf("sameUsername(%q, %q) = %v, want %v", tc.a, tc.b, got, tc.want)
		}
	}
}

type loginCounts struct{ failed, lockedOut int }

func (l *loginCounts) LoginFailed()    { l.failed++ }
func (l *loginCounts) LoginLockedOut() { l.lockedOut++ }

func TestLoginReportsFailuresAndLockouts(t *testing.T) {
	gin.SetMode(gin.TestMode)
	cfg := &config.Config{JWTSecret: "login-test-secret", AdminUser: "admin", AdminPass: "correct-horse"}
	counts := &loginCounts{}
	h := NewAuthHandler(cfg, middleware.NewAuthMiddleware(cfg.JWTSecret)).WithLoginObserver(counts)
	h.guard = middleware.NewLoginGuard(middleware.LoginGuardConfig{PerIP: 2, PerUser: 50, Window: time.Minute, Capacity: 100})
	r := gin.New()
	r.POST("/api/auth/login", h.Login)

	login(r, "admin", "guess")
	login(r, "nobody", "guess")
	login(r, "admin", "correct-horse") // locked out by now

	if counts.failed != 2 || counts.lockedOut != 1 {
		t.Fatalf("failed=%d lockedOut=%d, want 2 and 1", counts.failed, counts.lockedOut)
	}
}
