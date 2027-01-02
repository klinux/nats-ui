package middleware

import (
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

type recordedRequest struct {
	method, route string
	status        int
}

type fakeRecorder struct {
	mu   sync.Mutex
	seen []recordedRequest
}

func (f *fakeRecorder) ObserveRequest(method, route string, status int, _ time.Duration) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.seen = append(f.seen, recordedRequest{method, route, status})
}

func TestRecordRequestsLabelsByRouteTemplate(t *testing.T) {
	gin.SetMode(gin.TestMode)
	rec := &fakeRecorder{}
	r := gin.New()
	r.Use(RecordRequests(rec))
	r.GET("/api/streams/:name", func(c *gin.Context) { c.Status(http.StatusOK) })
	r.NoRoute(func(c *gin.Context) { c.Status(http.StatusNotFound) })

	for _, path := range []string{"/api/streams/ORDERS", "/api/streams/PAYMENTS", "/no/such/path/42"} {
		r.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, path, nil))
	}

	want := []recordedRequest{
		{http.MethodGet, "/api/streams/:name", http.StatusOK},
		{http.MethodGet, "/api/streams/:name", http.StatusOK},
		{http.MethodGet, "unmatched", http.StatusNotFound},
	}
	if len(rec.seen) != len(want) {
		t.Fatalf("recorded %d requests, want %d: %+v", len(rec.seen), len(want), rec.seen)
	}
	for i := range want {
		if rec.seen[i] != want[i] {
			t.Errorf("request %d: got %+v, want %+v", i, rec.seen[i], want[i])
		}
	}
}

func TestRecordRequestsFoldsUnknownMethods(t *testing.T) {
	gin.SetMode(gin.TestMode)
	rec := &fakeRecorder{}
	r := gin.New()
	r.Use(RecordRequests(rec))
	r.NoRoute(func(c *gin.Context) { c.Status(http.StatusNotFound) })

	r.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest("BREW", "/x", nil))
	if len(rec.seen) != 1 || rec.seen[0].method != "OTHER" {
		t.Fatalf("got %+v, want method OTHER", rec.seen)
	}
}

func TestRecordRequestsWithoutRecorderIsANoOp(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(RecordRequests(nil))
	r.GET("/x", func(c *gin.Context) { c.Status(http.StatusOK) })
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/x", nil))
	if w.Code != http.StatusOK {
		t.Fatalf("status %d", w.Code)
	}
}
