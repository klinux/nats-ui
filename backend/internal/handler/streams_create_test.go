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
	"github.com/nats-io/nats.go/jetstream"

	"nats-ui-backend/internal/testutil"
)

// streamsRouter wires the create route against a NATS server that already has
// two streams to mirror or source from.
func streamsRouter(t *testing.T) (*gin.Engine, jetstream.JetStream) {
	t.Helper()
	gin.SetMode(gin.TestMode)

	nc := testutil.StartNATS(t)
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	for name, subject := range map[string]string{"ORDERS": "orders.>", "EVENTS": "events.>"} {
		if _, err := nc.JS().CreateStream(ctx, jetstream.StreamConfig{Name: name, Subjects: []string{subject}}); err != nil {
			t.Fatalf("create %s: %v", name, err)
		}
	}

	r := gin.New()
	r.POST("/streams", NewStreamsHandler(nc).Create)
	return r, nc.JS()
}

func postStream(t *testing.T, r *gin.Engine, body map[string]any) *httptest.ResponseRecorder {
	t.Helper()
	raw, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/streams", bytes.NewReader(raw)))
	return w
}

func streamConfig(t *testing.T, js jetstream.JetStream, name string) jetstream.StreamConfig {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	s, err := js.Stream(ctx, name)
	if err != nil {
		t.Fatalf("stream %s: %v", name, err)
	}
	return s.CachedInfo().Config
}

func TestCreateStreamAppliesRetentionAndStorage(t *testing.T) {
	r, js := streamsRouter(t)

	w := postStream(t, r, map[string]any{"name": "WORK", "subjects": []string{"work.>"}, "retention": "interest", "storage": "memory"})
	if w.Code != http.StatusCreated {
		t.Fatalf("create = %d: %s", w.Code, w.Body)
	}
	cfg := streamConfig(t, js, "WORK")
	if cfg.Retention != jetstream.InterestPolicy || cfg.Storage != jetstream.MemoryStorage {
		t.Errorf("retention=%v storage=%v, want interest/memory", cfg.Retention, cfg.Storage)
	}
}

// The create dialog offered a mirror, but the backend dropped the field, so a
// "mirror" was silently created as an ordinary stream.
func TestCreateStreamMirror(t *testing.T) {
	r, js := streamsRouter(t)

	w := postStream(t, r, map[string]any{"name": "ORDERS_BACKUP", "mirror": map[string]any{"name": "ORDERS"}})
	if w.Code != http.StatusCreated {
		t.Fatalf("create mirror = %d: %s", w.Code, w.Body)
	}
	cfg := streamConfig(t, js, "ORDERS_BACKUP")
	if cfg.Mirror == nil || cfg.Mirror.Name != "ORDERS" {
		t.Fatalf("mirror = %+v, want ORDERS", cfg.Mirror)
	}
	if len(cfg.Subjects) != 0 {
		t.Errorf("mirror has subjects %v; a mirror cannot", cfg.Subjects)
	}
}

func TestCreateStreamSources(t *testing.T) {
	r, js := streamsRouter(t)

	w := postStream(t, r, map[string]any{
		"name":    "ALL",
		"sources": []map[string]any{{"name": "ORDERS"}, {"name": "EVENTS"}},
	})
	if w.Code != http.StatusCreated {
		t.Fatalf("create with sources = %d: %s", w.Code, w.Body)
	}
	cfg := streamConfig(t, js, "ALL")
	if len(cfg.Sources) != 2 || cfg.Sources[0].Name != "ORDERS" || cfg.Sources[1].Name != "EVENTS" {
		t.Errorf("sources = %+v, want ORDERS and EVENTS", cfg.Sources)
	}
}

func TestCreateStreamRejectsInvalidShapes(t *testing.T) {
	r, _ := streamsRouter(t)

	tests := []struct {
		name string
		body map[string]any
	}{
		{"neither subjects nor upstream", map[string]any{"name": "EMPTY"}},
		{"only blank subjects", map[string]any{"name": "EMPTY", "subjects": []string{" ", ""}}},
		{"mirror with subjects", map[string]any{"name": "M", "subjects": []string{"m.>"}, "mirror": map[string]any{"name": "ORDERS"}}},
		{"mirror with sources", map[string]any{"name": "M", "mirror": map[string]any{"name": "ORDERS"}, "sources": []map[string]any{{"name": "EVENTS"}}}},
		{"mirror without a name", map[string]any{"name": "M", "mirror": map[string]any{"name": ""}}},
		{"invalid upstream name", map[string]any{"name": "M", "mirror": map[string]any{"name": "ORDERS > X"}}},
		{"duplicate source", map[string]any{"name": "S", "sources": []map[string]any{{"name": "ORDERS"}, {"name": "ORDERS"}}}},
		{"stream sourcing itself", map[string]any{"name": "ORDERS2", "sources": []map[string]any{{"name": "ORDERS2"}}}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			w := postStream(t, r, tt.body)
			if w.Code != http.StatusBadRequest {
				t.Errorf("status = %d, want 400 (body %s)", w.Code, w.Body)
			}
		})
	}
}

// JetStream refuses dots, spaces and wildcards in stream names; the API must
// say so with a 400 rather than surface the client library's error as a 500.
func TestCreateStreamRejectsNamesJetStreamRefuses(t *testing.T) {
	r, _ := streamsRouter(t)
	cases := map[string]map[string]any{
		"dotted name":   {"name": "orders.v2", "subjects": []string{"v2.>"}},
		"dotted mirror": {"name": "COPY", "mirror": map[string]any{"name": "orders.v2"}},
		"dotted source": {"name": "AGG", "sources": []map[string]any{{"name": "orders.v2"}}},
	}
	for name, body := range cases {
		t.Run(name, func(t *testing.T) {
			w := postStream(t, r, body)
			if w.Code != http.StatusBadRequest {
				t.Fatalf("status %d, want 400 (%s)", w.Code, w.Body.String())
			}
		})
	}
}

func TestCreateStreamReportsConflictsAsClientErrors(t *testing.T) {
	r, _ := streamsRouter(t)
	// ORDERS already exists with other subjects.
	w := postStream(t, r, map[string]any{"name": "ORDERS", "subjects": []string{"other.>"}})
	if w.Code < 400 || w.Code >= 500 {
		t.Fatalf("status %d, want a 4xx (%s)", w.Code, w.Body.String())
	}
}
