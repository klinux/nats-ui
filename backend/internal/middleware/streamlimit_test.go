package middleware

import (
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"

	"github.com/gin-gonic/gin"
)

// heldStreams serves /s with a handler that stays open until release is
// closed, the way an SSE stream does. The user comes from ?u=, standing in for
// the stream ticket's subject.
type heldStreams struct {
	r       *gin.Engine
	started chan struct{}
	release chan struct{}
	wg      sync.WaitGroup
}

func newHeldStreams(limits StreamLimits) *heldStreams {
	gin.SetMode(gin.TestMode)
	h := &heldStreams{started: make(chan struct{}, 16), release: make(chan struct{})}
	h.r = gin.New()
	h.r.GET("/s",
		func(c *gin.Context) { c.Set("user", c.Query("u")); c.Next() },
		LimitStreams(limits),
		func(c *gin.Context) {
			h.started <- struct{}{}
			<-h.release
			c.Status(http.StatusOK)
		},
	)
	return h
}

// open starts a stream for user and waits until it is being served.
func (h *heldStreams) open(t *testing.T, user string) {
	t.Helper()
	h.wg.Add(1)
	go func() {
		defer h.wg.Done()
		h.r.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/s?u="+user, nil))
	}()
	<-h.started
}

// try makes a request that must be answered without reaching the handler.
func (h *heldStreams) try(user string) *httptest.ResponseRecorder {
	w := httptest.NewRecorder()
	h.r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/s?u="+user, nil))
	return w
}

func (h *heldStreams) closeAll() {
	close(h.release)
	h.wg.Wait()
}

func TestLimitStreamsCapsStreamsPerUser(t *testing.T) {
	h := newHeldStreams(StreamLimits{Total: 10, PerUser: 2})
	h.open(t, "alice")
	h.open(t, "alice")

	if w := h.try("alice"); w.Code != http.StatusTooManyRequests {
		t.Fatalf("third stream for alice: status %d, want 429", w.Code)
	}
	h.open(t, "bob") // another user keeps their own budget
	h.closeAll()
}

func TestLimitStreamsCapsStreamsOverall(t *testing.T) {
	h := newHeldStreams(StreamLimits{Total: 2, PerUser: 2})
	h.open(t, "alice")
	h.open(t, "bob")

	w := h.try("carol")
	if w.Code != http.StatusTooManyRequests {
		t.Fatalf("stream over the total: status %d, want 429", w.Code)
	}
	if w.Body.Len() == 0 || w.Header().Get("Retry-After") == "" {
		t.Errorf("want a JSON error and Retry-After, got %q / %q", w.Body.String(), w.Header().Get("Retry-After"))
	}
	h.closeAll()
}

func TestLimitStreamsFreesASlotWhenAStreamEnds(t *testing.T) {
	h := newHeldStreams(StreamLimits{Total: 1, PerUser: 1})
	h.open(t, "alice")
	h.closeAll()

	// With release closed, the handler returns at once.
	if w := h.try("alice"); w.Code != http.StatusOK {
		t.Fatalf("after the first stream ended: status %d, want 200", w.Code)
	}
}

func TestLimitStreamsZeroMeansUnlimited(t *testing.T) {
	h := newHeldStreams(StreamLimits{})
	for range 5 {
		h.open(t, "alice")
	}
	h.closeAll()
}

type countingObserver struct {
	mu   sync.Mutex
	open int
}

func (o *countingObserver) StreamOpened() { o.mu.Lock(); o.open++; o.mu.Unlock() }
func (o *countingObserver) StreamClosed() { o.mu.Lock(); o.open--; o.mu.Unlock() }
func (o *countingObserver) count() int    { o.mu.Lock(); defer o.mu.Unlock(); return o.open }

func TestLimitStreamsReportsOpenStreams(t *testing.T) {
	obs := &countingObserver{}
	h := newHeldStreams(StreamLimits{Total: 2, PerUser: 2, Observer: obs})
	h.open(t, "alice")
	h.open(t, "bob")
	h.try("carol") // refused: never counted as open

	if got := obs.count(); got != 2 {
		t.Fatalf("open streams %d, want 2", got)
	}
	h.closeAll()
	if got := obs.count(); got != 0 {
		t.Fatalf("after closing: %d, want 0", got)
	}
}
