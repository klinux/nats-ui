package handler

import (
	"crypto/sha256"
	"crypto/subtle"
	"fmt"
	"log"
	"math"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"

	"nats-ui-backend/internal/audit"
	"nats-ui-backend/internal/config"
	"nats-ui-backend/internal/middleware"
)

type AuthHandler struct {
	cfg      *config.Config
	auth     *middleware.AuthMiddleware
	hash     []byte
	guard    *middleware.LoginGuard
	observer LoginObserver
}

// LoginObserver is told of refused password logins, e.g. for metrics.
type LoginObserver interface {
	LoginFailed()
	LoginLockedOut()
}

// noLoginObserver is used when nobody is watching.
type noLoginObserver struct{}

func (noLoginObserver) LoginFailed()    {}
func (noLoginObserver) LoginLockedOut() {}

// WithLoginObserver reports refused logins to o.
func (h *AuthHandler) WithLoginObserver(o LoginObserver) *AuthHandler {
	if o != nil {
		h.observer = o
	}
	return h
}

func NewAuthHandler(cfg *config.Config, auth *middleware.AuthMiddleware) *AuthHandler {
	hash, err := bcrypt.GenerateFromPassword([]byte(cfg.AdminPass), bcrypt.DefaultCost)
	if err != nil {
		// config.Validate rejects the one input that fails (over 72 bytes), so
		// this is unexpected; with no hash every password login is refused.
		log.Printf("auth: hashing ADMIN_PASS failed, password login is disabled: %v", err)
	}
	return &AuthHandler{
		cfg:      cfg,
		auth:     auth,
		hash:     hash,
		guard:    middleware.NewLoginGuard(middleware.DefaultLoginGuardConfig),
		observer: noLoginObserver{},
	}
}

type loginRequest struct {
	Username string `json:"username" binding:"required"`
	Password string `json:"password" binding:"required"`
}

func (h *AuthHandler) Login(c *gin.Context) {
	var req loginRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "username and password required"})
		return
	}
	audit.SetUser(c, req.Username)

	ip := c.ClientIP()
	if retry, blocked := h.guard.Blocked(ip, req.Username); blocked {
		h.observer.LoginLockedOut()
		refuseLockedOut(c, retry)
		return
	}

	// Both checks always run, and the username comparison is constant-time,
	// so response timing does not reveal whether a username exists.
	userOK := sameUsername(req.Username, h.cfg.AdminUser)
	passOK := h.hash != nil && bcrypt.CompareHashAndPassword(h.hash, []byte(req.Password)) == nil
	if !userOK || !passOK {
		h.guard.Fail(ip, req.Username)
		h.observer.LoginFailed()
		log.Printf("auth: failed login attempt for user %q from %s", req.Username, ip)
		c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid credentials"})
		return
	}
	h.guard.Succeed(ip, req.Username)

	token, err := h.auth.GenerateToken(req.Username)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to generate token"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"token":    token,
		"username": req.Username,
	})
}

// refuseLockedOut answers a login attempt made while blocked.
func refuseLockedOut(c *gin.Context, retry time.Duration) {
	secs := int(math.Ceil(retry.Seconds()))
	mins := int(math.Ceil(retry.Minutes()))
	log.Printf("auth: login refused for %s: too many failed attempts, blocked for %ds", c.ClientIP(), secs)
	c.Header("Retry-After", fmt.Sprint(secs))
	c.JSON(http.StatusTooManyRequests, gin.H{
		"error": fmt.Sprintf("too many failed login attempts; try again in %d minute(s)", mins),
	})
}

func (h *AuthHandler) Me(c *gin.Context) {
	user, ok := c.Get("user")
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "no session"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"username": user, "role": middleware.Role(c)})
}

// StreamTicket issues a short-lived, SSE-scoped ticket for the caller.
//
// EventSource cannot send an Authorization header, so the SSE endpoints
// authenticate with this ticket in the query string instead of the 24h session
// token — a URL-borne credential ends up in proxy logs, so it must expire fast
// and be useless anywhere else.
func (h *AuthHandler) StreamTicket(c *gin.Context) {
	user, ok := c.Get("user")
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "not authenticated"})
		return
	}

	username, ok := user.(string)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid user claim"})
		return
	}

	ticket, err := h.auth.GenerateStreamTicket(username)
	if err != nil {
		log.Printf("auth: failed to generate stream ticket for %q: %v", username, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to generate stream ticket"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"ticket":     ticket,
		"expires_in": int(middleware.StreamTicketTTL.Seconds()),
	})
}

// sameUsername compares two usernames in time that depends on neither their
// content nor their length: ConstantTimeCompare returns at once when lengths
// differ, which would leak the admin username's length, so it compares
// fixed-size digests instead.
func sameUsername(a, b string) bool {
	da, db := sha256.Sum256([]byte(a)), sha256.Sum256([]byte(b))
	return subtle.ConstantTimeCompare(da[:], db[:]) == 1
}
