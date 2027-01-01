package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/nats-io/nats.go"

	"nats-ui-backend/internal/testutil"
)

// requestRouter serves the request-reply route and returns the connection, so
// a test can attach responders.
func requestRouter(t *testing.T) (*gin.Engine, *nats.Conn) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	nc := testutil.StartNATS(t)
	r := gin.New()
	r.POST("/messages/request", NewMessagesHandler(nc).RequestReply)
	return r, nc.Conn()
}

func postRequest(t *testing.T, r *gin.Engine, ctx context.Context, body map[string]any) *httptest.ResponseRecorder {
	t.Helper()
	raw, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodPost, "/messages/request", bytes.NewReader(raw)).WithContext(ctx)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	return w
}

// subscribe attaches a handler and makes sure the server knows about it
// before the test sends a request.
func subscribe(t *testing.T, conn *nats.Conn, subject string, h nats.MsgHandler) {
	t.Helper()
	sub, err := conn.Subscribe(subject, h)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := sub.Unsubscribe(); err != nil && err != nats.ErrConnectionClosed {
			t.Errorf("unsubscribe: %v", err)
		}
	})
	if err := conn.Flush(); err != nil {
		t.Fatal(err)
	}
}

func TestRequestReplyRejectsTimeoutsOutOfRange(t *testing.T) {
	r, _ := requestRouter(t)
	for _, timeout := range []int{-1, maxRequestTimeoutMs + 1, 3_600_000} {
		w := postRequest(t, r, context.Background(), map[string]any{"subject": "svc", "data": "x", "timeout": timeout})
		if w.Code != http.StatusBadRequest {
			t.Errorf("timeout %d: status %d, want 400 (%s)", timeout, w.Code, w.Body.String())
		}
	}
}

func TestRequestReplyReturnsTheReply(t *testing.T) {
	r, conn := requestRouter(t)
	subscribe(t, conn, "svc.echo", func(m *nats.Msg) {
		if err := m.Respond([]byte(`{"ok":true}`)); err != nil {
			t.Errorf("respond: %v", err)
		}
	})

	w := postRequest(t, r, context.Background(), map[string]any{"subject": "svc.echo", "data": "ping", "timeout": 2000})
	if w.Code != http.StatusOK {
		t.Fatalf("status %d, want 200 (%s)", w.Code, w.Body.String())
	}
	var body struct{ Data map[string]bool }
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil || !body.Data["ok"] {
		t.Fatalf("reply body %s (%v)", w.Body.String(), err)
	}
}

func TestRequestReplyReportsNoResponders(t *testing.T) {
	r, _ := requestRouter(t)
	w := postRequest(t, r, context.Background(), map[string]any{"subject": "nobody.home", "data": "x", "timeout": 5000})
	if w.Code != http.StatusServiceUnavailable {
		t.Fatalf("status %d, want 503 (%s)", w.Code, w.Body.String())
	}
}

func TestRequestReplyTimesOut(t *testing.T) {
	r, conn := requestRouter(t)
	subscribe(t, conn, "svc.silent", func(*nats.Msg) {})

	w := postRequest(t, r, context.Background(), map[string]any{"subject": "svc.silent", "data": "x", "timeout": 100})
	if w.Code != http.StatusGatewayTimeout {
		t.Fatalf("status %d, want 504 (%s)", w.Code, w.Body.String())
	}
}

func TestRequestReplyStopsWaitingWhenTheClientLeaves(t *testing.T) {
	r, conn := requestRouter(t)
	subscribe(t, conn, "svc.silent", func(*nats.Msg) {})

	ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
	defer cancel()
	start := time.Now()
	postRequest(t, r, ctx, map[string]any{"subject": "svc.silent", "data": "x", "timeout": maxRequestTimeoutMs})
	if elapsed := time.Since(start); elapsed > 5*time.Second {
		t.Fatalf("kept waiting %v after the client went away", elapsed)
	}
}

func TestRequestReplyRejectsWildcardSubjects(t *testing.T) {
	r, _ := requestRouter(t)
	for _, subject := range []string{"svc.*", "svc.>", "svc with space"} {
		w := postRequest(t, r, context.Background(), map[string]any{"subject": subject, "data": "x"})
		if w.Code != http.StatusBadRequest {
			t.Errorf("subject %q: status %d, want 400", subject, w.Code)
		}
	}
}
