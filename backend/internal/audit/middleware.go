package audit

import (
	"net/http"
	"slices"
	"strings"

	"github.com/gin-gonic/gin"
)

const (
	keyResource = "audit.resource"
	keyUser     = "audit.user"
	keyMark     = "audit.mark"
)

// Middleware records one entry per request that changes something: every
// method but GET, HEAD and OPTIONS, plus reads a handler marked with Mark.
// Routes in skip (full route templates) are never recorded.
//
// It reads the user and role after the rest of the chain has run, so it can
// sit before the auth middleware and still record refused requests.
func Middleware(l *Logger, skip ...string) gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Next()

		route := c.FullPath()
		if route == "" || slices.Contains(skip, route) {
			return
		}
		if isRead(c.Request.Method) && !c.GetBool(keyMark) {
			return
		}
		l.Record(Entry{
			User:     userOf(c),
			Role:     c.GetString("role"),
			IP:       c.ClientIP(),
			Method:   c.Request.Method,
			Route:    route,
			Resource: resourceOf(c, route),
			Status:   c.Writer.Status(),
		})
	}
}

// SetResource names a resource the path does not carry, such as the stream a
// POST /api/streams creates. Handlers call it once the body is parsed.
func SetResource(c *gin.Context, kind, name string) {
	res, _ := c.Get(keyResource)
	m, ok := res.(map[string]string)
	if !ok {
		m = map[string]string{}
	}
	m[kind] = name
	c.Set(keyResource, m)
}

// SetUser records who attempted a request that has no session yet, such as
// the username given to a failed login.
func SetUser(c *gin.Context, user string) { c.Set(keyUser, user) }

// Mark records a read request that would otherwise be skipped, such as the
// OAuth2 callback that signs someone in.
func Mark(c *gin.Context) { c.Set(keyMark, true) }

func isRead(method string) bool {
	return method == http.MethodGet || method == http.MethodHead || method == http.MethodOptions
}

func userOf(c *gin.Context) string {
	if u, ok := c.Get("user"); ok {
		if s, ok := u.(string); ok && s != "" {
			return s
		}
	}
	return c.GetString(keyUser)
}

// resourceOf names the path parameters by what they are. ":name" is a
// stream everywhere except under /api/objectstore, where it is an object.
func resourceOf(c *gin.Context, route string) map[string]string {
	m := map[string]string{}
	if res, ok := c.Get(keyResource); ok {
		if set, ok := res.(map[string]string); ok {
			for k, v := range set {
				m[k] = v
			}
		}
	}
	for _, p := range c.Params {
		kind := p.Key
		if kind == "name" {
			kind = "stream"
			if strings.HasPrefix(route, "/api/objectstore") {
				kind = "object"
			}
		}
		m[kind] = p.Value
	}
	if len(m) == 0 {
		return nil
	}
	return m
}
