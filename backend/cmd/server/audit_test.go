package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	"nats-ui-backend/internal/audit"
	"nats-ui-backend/internal/config"
)

// syncBuffer lets the test read what server goroutines wrote.
type syncBuffer struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (b *syncBuffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buf.Write(p)
}

// take returns and clears the entries written so far.
func (b *syncBuffer) take(t *testing.T) []audit.Entry {
	t.Helper()
	b.mu.Lock()
	defer b.mu.Unlock()
	if strings.Contains(b.buf.String(), "do-not-log") {
		t.Fatal("a request body reached the audit log")
	}
	var out []audit.Entry
	for _, l := range strings.Split(strings.TrimSpace(b.buf.String()), "\n") {
		if l == "" {
			continue
		}
		var e audit.Entry
		if err := json.Unmarshal([]byte(l), &e); err != nil {
			t.Fatalf("audit line is not JSON: %q: %v", l, err)
		}
		out = append(out, e)
	}
	b.buf.Reset()
	return out
}

// settle waits until at least one entry is written, or a short deadline.
func (b *syncBuffer) settle() {
	for i := 0; i < 50; i++ {
		b.mu.Lock()
		n := b.buf.Len()
		b.mu.Unlock()
		if n > 0 {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
}

var routeParam = regexp.MustCompile(`:[a-z]+`)

func TestEveryWriteIsAuditedOnceWithUserAndRoute(t *testing.T) {
	var out syncBuffer
	srv, auth, _ := testServerAudited(t, func(*config.Config) {}, audit.New(&out, nil, ""))
	token, err := auth.GenerateToken("alice")
	if err != nil {
		t.Fatal(err)
	}

	checked := 0
	for _, rt := range srv.Config.Handler.(*gin.Engine).Routes() {
		if rt.Method == http.MethodGet || !strings.HasPrefix(rt.Path, "/api/") ||
			rt.Path == "/api/auth/login" || rt.Path == "/api/auth/stream-ticket" {
			continue
		}
		path := routeParam.ReplaceAllString(rt.Path, "x")
		req, err := http.NewRequest(rt.Method, srv.URL+path, strings.NewReader(`{"secret":"do-not-log"}`))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Authorization", "Bearer "+token)
		req.Header.Set("Content-Type", "application/json")
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		if err := resp.Body.Close(); err != nil {
			t.Fatal(err)
		}
		out.settle()
		got := out.take(t)
		if len(got) != 1 {
			t.Errorf("%s %s: want one audit entry, got %d", rt.Method, rt.Path, len(got))
			continue
		}
		e := got[0]
		if e.User != "alice" || e.Role != config.RoleAdmin || e.Route != rt.Path || e.Method != rt.Method || e.Status != resp.StatusCode {
			t.Errorf("%s %s: unexpected entry %+v (status %d)", rt.Method, rt.Path, e, resp.StatusCode)
		}
		if strings.Contains(rt.Path, ":") && len(e.Resource) == 0 {
			t.Errorf("%s %s: no resource recorded", rt.Method, rt.Path)
		}
		checked++
	}
	if checked < 20 {
		t.Fatalf("only %d write routes checked; the route walk is broken", checked)
	}
}

func TestRefusedViewerWriteIsAudited(t *testing.T) {
	var out syncBuffer
	srv, auth, _ := testServerAudited(t, func(*config.Config) {}, audit.New(&out, nil, ""))
	token, err := auth.GenerateSessionToken("viewer@example.com", config.RoleViewer)
	if err != nil {
		t.Fatal(err)
	}
	req, err := http.NewRequest(http.MethodDelete, srv.URL+"/api/streams/ORDERS", nil)
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Authorization", "Bearer "+token)
	resp, err := srv.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	out.settle()
	got := out.take(t)
	if resp.StatusCode != http.StatusForbidden || len(got) != 1 || got[0].Status != resp.StatusCode ||
		got[0].User != "viewer@example.com" || got[0].Role != config.RoleViewer ||
		got[0].Resource["stream"] != "ORDERS" {
		t.Fatalf("viewer write returned %d with entries %+v", resp.StatusCode, got)
	}
}

func TestFailedLoginIsAuditedWithTheAttemptedUser(t *testing.T) {
	var out syncBuffer
	srv, _, _ := testServerAudited(t, func(*config.Config) {}, audit.New(&out, nil, ""))
	resp, err := http.Post(srv.URL+"/api/auth/login", "application/json",
		strings.NewReader(`{"username":"mallory","password":"wrong-password"}`))
	if err != nil {
		t.Fatal(err)
	}
	if err := resp.Body.Close(); err != nil {
		t.Fatal(err)
	}
	out.settle()
	got := out.take(t)
	if len(got) != 1 || got[0].User != "mallory" || got[0].Status != http.StatusUnauthorized ||
		got[0].Route != "/api/auth/login" {
		t.Fatalf("unexpected entries: %+v", got)
	}
}

func TestReadsAreNotAudited(t *testing.T) {
	var out syncBuffer
	srv, auth, _ := testServerAudited(t, func(*config.Config) {}, audit.New(&out, nil, ""))
	token, err := auth.GenerateToken("alice")
	if err != nil {
		t.Fatal(err)
	}
	for _, p := range []string{"/api/streams", "/api/kv", "/api/auth/me"} {
		req, err := http.NewRequest(http.MethodGet, srv.URL+p, nil)
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Authorization", "Bearer "+token)
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		if err := resp.Body.Close(); err != nil {
			t.Fatal(err)
		}
	}
	if got := out.take(t); len(got) != 0 {
		t.Fatalf("reads were audited: %+v", got)
	}
}

func TestAuditSubjectMustBeALiteralSubject(t *testing.T) {
	for _, s := range []string{"audit.>", "audit.*", "has space", "a..b"} {
		if _, err := newAuditLogger(&config.Config{AuditSubject: s}, nil); err == nil {
			t.Errorf("AUDIT_SUBJECT %q was accepted", s)
		}
	}
	if _, err := newAuditLogger(&config.Config{AuditSubject: "audit.nats-ui"}, nil); err != nil {
		t.Errorf("valid subject refused: %v", err)
	}
	if _, err := newAuditLogger(&config.Config{}, nil); err != nil {
		t.Errorf("empty subject refused: %v", err)
	}
}
