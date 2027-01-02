package audit

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/gin-gonic/gin"
)

func init() { gin.SetMode(gin.TestMode) }

// lines decodes every JSON line written to buf.
func lines(t *testing.T, buf *bytes.Buffer) []Entry {
	t.Helper()
	var out []Entry
	for _, l := range strings.Split(strings.TrimSpace(buf.String()), "\n") {
		if l == "" {
			continue
		}
		var e Entry
		if err := json.Unmarshal([]byte(l), &e); err != nil {
			t.Fatalf("audit line is not JSON: %q: %v", l, err)
		}
		out = append(out, e)
	}
	return out
}

// router mounts the audit middleware, then a fake auth step that sets the
// user and role the way the real RequireAuth does.
func router(l *Logger) *gin.Engine {
	r := gin.New()
	api := r.Group("/api", Middleware(l, "/api/auth/stream-ticket"))
	authed := api.Group("", func(c *gin.Context) {
		c.Set("user", "alice@x.io")
		c.Set("role", "admin")
	})
	ok := func(c *gin.Context) { c.Status(http.StatusNoContent) }
	authed.GET("/streams/:name", ok)
	authed.DELETE("/streams/:name", ok)
	authed.DELETE("/streams/:name/consumers/:consumer", ok)
	authed.PUT("/kv/:bucket/keys/:key", ok)
	authed.DELETE("/objectstore/:bucket/objects/:name", ok)
	authed.POST("/auth/stream-ticket", ok)
	authed.POST("/streams", func(c *gin.Context) {
		SetResource(c, "stream", "ORDERS")
		c.Status(http.StatusCreated)
	})
	api.GET("/auth/oauth2/:provider/callback", func(c *gin.Context) {
		SetUser(c, "bob@x.io")
		Mark(c)
		c.Status(http.StatusForbidden)
	})
	return r
}

func do(r http.Handler, method, path, body string) {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer secret-token")
	req.RemoteAddr = "203.0.113.7:5555"
	r.ServeHTTP(httptest.NewRecorder(), req)
}

func TestEachWriteEmitsOneEntryWithUserAndResource(t *testing.T) {
	cases := []struct {
		method, path, route string
		resource            map[string]string
	}{
		{"DELETE", "/api/streams/ORDERS", "/api/streams/:name", map[string]string{"stream": "ORDERS"}},
		{"DELETE", "/api/streams/ORDERS/consumers/worker", "/api/streams/:name/consumers/:consumer",
			map[string]string{"stream": "ORDERS", "consumer": "worker"}},
		{"PUT", "/api/kv/cfg/keys/db.url", "/api/kv/:bucket/keys/:key", map[string]string{"bucket": "cfg", "key": "db.url"}},
		{"DELETE", "/api/objectstore/files/objects/report.pdf", "/api/objectstore/:bucket/objects/:name",
			map[string]string{"bucket": "files", "object": "report.pdf"}},
		{"POST", "/api/streams", "/api/streams", map[string]string{"stream": "ORDERS"}},
	}
	for _, tc := range cases {
		t.Run(tc.method+" "+tc.route, func(t *testing.T) {
			var buf bytes.Buffer
			do(router(New(&buf, nil, "")), tc.method, tc.path, `{"name":"ORDERS"}`)
			got := lines(t, &buf)
			if len(got) != 1 {
				t.Fatalf("want exactly one entry, got %d: %s", len(got), buf.String())
			}
			e := got[0]
			if e.Log != "audit" || e.User != "alice@x.io" || e.Role != "admin" || e.IP != "203.0.113.7" ||
				e.Method != tc.method || e.Route != tc.route || e.Status == 0 || e.Time.IsZero() {
				t.Errorf("unexpected entry: %+v", e)
			}
			if len(e.Resource) != len(tc.resource) {
				t.Fatalf("resource = %v, want %v", e.Resource, tc.resource)
			}
			for k, v := range tc.resource {
				if e.Resource[k] != v {
					t.Errorf("resource[%s] = %q, want %q", k, e.Resource[k], v)
				}
			}
		})
	}
}

func TestReadsAndSkippedRoutesAreNotAudited(t *testing.T) {
	var buf bytes.Buffer
	r := router(New(&buf, nil, ""))
	do(r, "GET", "/api/streams/ORDERS", "")
	do(r, "POST", "/api/auth/stream-ticket", "")
	if buf.Len() != 0 {
		t.Fatalf("expected no entries, got %s", buf.String())
	}
}

func TestMarkedReadIsAudited(t *testing.T) {
	var buf bytes.Buffer
	do(router(New(&buf, nil, "")), "GET", "/api/auth/oauth2/google/callback", "")
	got := lines(t, &buf)
	if len(got) != 1 || got[0].User != "bob@x.io" || got[0].Status != http.StatusForbidden {
		t.Fatalf("unexpected entries: %s", buf.String())
	}
}

func TestBodiesAndHeadersAreNeverLogged(t *testing.T) {
	var buf bytes.Buffer
	do(router(New(&buf, nil, "")), "PUT", "/api/kv/cfg/keys/k", `{"value":"hunter2-password"}`)
	if s := buf.String(); strings.Contains(s, "hunter2") || strings.Contains(s, "secret-token") {
		t.Fatalf("audit line leaked the body or a header: %s", s)
	}
}

type fakePub struct {
	mu      sync.Mutex
	subject string
	data    []byte
	err     error
}

func (p *fakePub) Publish(subject string, data []byte) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.subject, p.data = subject, data
	return p.err
}

func TestEntriesArePublishedWhenASubjectIsSet(t *testing.T) {
	var buf bytes.Buffer
	pub := &fakePub{}
	do(router(New(&buf, pub, "audit.nats-ui")), "DELETE", "/api/streams/ORDERS", "")
	if pub.subject != "audit.nats-ui" {
		t.Fatalf("published to %q", pub.subject)
	}
	if strings.TrimSpace(string(pub.data)) != strings.TrimSpace(buf.String()) {
		t.Fatalf("published %q, logged %q", pub.data, buf.String())
	}
}

func TestPublishFailureStillLogsTheEntry(t *testing.T) {
	var buf bytes.Buffer
	pub := &fakePub{err: errors.New("nats down")}
	do(router(New(&buf, pub, "audit.nats-ui")), "DELETE", "/api/streams/ORDERS", "")
	if len(lines(t, &buf)) != 1 {
		t.Fatalf("entry lost when publishing failed: %s", buf.String())
	}
}

func TestRecordWritesTheGivenEntry(t *testing.T) {
	var buf bytes.Buffer
	New(&buf, nil, "").Record(Entry{User: "eve", Route: "/api/auth/login", Method: "POST", Status: 401})
	got := lines(t, &buf)
	if len(got) != 1 || got[0].Log != "audit" || got[0].Time.IsZero() || got[0].User != "eve" {
		t.Fatalf("unexpected entry: %s", buf.String())
	}
}
