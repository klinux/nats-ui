package middleware

import (
	"fmt"
	"net/http"
	"sync"

	"github.com/gin-gonic/gin"
)

// StreamLimits caps concurrent Server-Sent Event streams. Each stream holds a
// NATS subscription and a goroutine for as long as the browser keeps it open,
// so without a ceiling one session could open them until the server runs out.
// Zero disables a limit.
type StreamLimits struct {
	// Total caps streams across all users.
	Total int
	// PerUser caps streams for one authenticated user, so a single session
	// (or a leaked ticket) cannot take the whole budget.
	PerUser int
	// Observer, when set, is told of every stream that opens and closes.
	Observer StreamObserver
}

// StreamObserver follows the number of open streams, e.g. for a gauge.
type StreamObserver interface {
	StreamOpened()
	StreamClosed()
}

// streamRetryAfter is the Retry-After, in seconds, sent with a refusal. The
// frontend reconnects with its own backoff, so this is a hint for other clients.
const streamRetryAfter = 30

// LimitStreams refuses a stream with 429 once a limit is reached, and frees
// the slot when the stream's handler returns. It must run after the stream
// authentication, which sets "user".
func LimitStreams(limits StreamLimits) gin.HandlerFunc {
	var (
		mu     sync.Mutex
		total  int
		byUser = make(map[string]int)
	)

	acquire := func(user string) bool {
		mu.Lock()
		defer mu.Unlock()
		if limits.Total > 0 && total >= limits.Total {
			return false
		}
		if limits.PerUser > 0 && byUser[user] >= limits.PerUser {
			return false
		}
		total++
		byUser[user]++
		return true
	}

	release := func(user string) {
		mu.Lock()
		defer mu.Unlock()
		total--
		if byUser[user]--; byUser[user] <= 0 {
			delete(byUser, user)
		}
	}

	return func(c *gin.Context) {
		user := streamUser(c)
		if !acquire(user) {
			c.Header("Retry-After", fmt.Sprint(streamRetryAfter))
			c.AbortWithStatusJSON(http.StatusTooManyRequests, gin.H{
				"error": "too many live streams open; close another live view and try again",
			})
			return
		}
		defer release(user)
		if obs := limits.Observer; obs != nil {
			obs.StreamOpened()
			defer obs.StreamClosed()
		}
		c.Next()
	}
}

// streamUser is the authenticated user's name, or "" when none was set.
func streamUser(c *gin.Context) string {
	v, ok := c.Get("user")
	if !ok {
		return ""
	}
	name, ok := v.(string)
	if !ok {
		return ""
	}
	return name
}
