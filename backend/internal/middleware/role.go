package middleware

import (
	"fmt"
	"net/http"
	"slices"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"

	"nats-ui-backend/internal/config"
)

// sessionTTL is how long a session token stays valid.
const sessionTTL = 24 * time.Hour

// GenerateSessionToken issues a session token for user with the given role.
func (a *AuthMiddleware) GenerateSessionToken(username, role string) (string, error) {
	if role != config.RoleAdmin && role != config.RoleViewer {
		return "", fmt.Errorf("unknown role %q", role)
	}
	now := time.Now()
	claims := jwt.MapClaims{
		"sub":  username,
		"role": role,
		"iat":  now.Unix(),
		"exp":  now.Add(sessionTTL).Unix(),
	}
	return jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(a.secret)
}

// roleOf reads the role claim. Tokens from before roles existed carry none;
// every session was an admin session then, so they stay one until they expire.
// Anything else unrecognised is treated as the least privileged role.
func roleOf(claims jwt.MapClaims) string {
	switch claims["role"] {
	case nil, config.RoleAdmin:
		return config.RoleAdmin
	default:
		return config.RoleViewer
	}
}

// Role is the authenticated session's role, as set by RequireAuth.
func Role(c *gin.Context) string {
	if v, ok := c.Get("role"); ok {
		if role, ok := v.(string); ok {
			return role
		}
	}
	return config.RoleViewer
}

// readMethods change nothing on the server.
var readMethods = []string{http.MethodGet, http.MethodHead, http.MethodOptions}

// ReadOnlyForViewers refuses every request that is not a read from a viewer
// session, with 403. allowed lists full route templates (e.g.
// "/api/auth/stream-ticket") that a viewer may POST to anyway
// because they only serve reads. It goes after RequireAuth.
//
// It works on methods rather than a list of write routes, so a new route is
// closed to viewers unless it is a read.
func ReadOnlyForViewers(allowed ...string) gin.HandlerFunc {
	return func(c *gin.Context) {
		if Role(c) == config.RoleAdmin || slices.Contains(readMethods, c.Request.Method) {
			c.Next()
			return
		}
		if slices.Contains(allowed, c.FullPath()) {
			c.Next()
			return
		}
		c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "your account is read-only"})
	}
}
