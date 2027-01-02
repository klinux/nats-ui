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

// updateRouter serves PUT /streams/:name against a server with one stream
// carrying settings the edit form never shows.
func updateRouter(t *testing.T) (*gin.Engine, jetstream.JetStream) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	nc := testutil.StartNATS(t)
	ctx := testContext(t)
	_, err := nc.JS().CreateStream(ctx, jetstream.StreamConfig{
		Name:       "ORDERS",
		Subjects:   []string{"orders.>"},
		Duplicates: 10 * time.Minute,
		MaxMsgSize: 2048,
		Discard:    jetstream.DiscardNew,
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := nc.JS().CreateStream(ctx, jetstream.StreamConfig{Name: "EVENTS", Subjects: []string{"events.>"}}); err != nil {
		t.Fatal(err)
	}
	r := gin.New()
	r.PUT("/streams/:name", NewStreamsHandler(nc).Update)
	return r, nc.JS()
}

func putJSON(t *testing.T, r *gin.Engine, path string, body map[string]any) *httptest.ResponseRecorder {
	t.Helper()
	raw, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodPut, path, bytes.NewReader(raw)))
	return w
}

// What the edit form sends: every field it shows, prefilled.
func editForm(overrides map[string]any) map[string]any {
	body := map[string]any{
		"subjects": []string{"orders.>"}, "description": "", "retention": "limits",
		"storage": "file", "maxMsgs": 0, "maxBytes": 0, "maxAge": 0, "replicas": 1,
	}
	for k, v := range overrides {
		body[k] = v
	}
	return body
}

func TestUpdateStreamAppliesTheEditedFields(t *testing.T) {
	r, js := updateRouter(t)
	w := putJSON(t, r, "/streams/ORDERS", editForm(map[string]any{
		"subjects": []string{"orders.>", "returns.>"}, "description": "All orders",
		"maxAge": 3600, "retention": "interest", "sources": []map[string]any{{"name": "EVENTS"}},
	}))
	if w.Code != http.StatusOK {
		t.Fatalf("status %d: %s", w.Code, w.Body.String())
	}
	cfg := streamConfig(t, js, "ORDERS")
	if len(cfg.Subjects) != 2 || cfg.Description != "All orders" || cfg.MaxAge != time.Hour ||
		cfg.Retention != jetstream.InterestPolicy || len(cfg.Sources) != 1 {
		t.Errorf("edit not applied: %+v", cfg)
	}
}

// The form shows a handful of fields; saving it must not reset the rest.
func TestUpdateStreamKeepsSettingsTheFormDoesNotShow(t *testing.T) {
	r, js := updateRouter(t)
	if w := putJSON(t, r, "/streams/ORDERS", editForm(map[string]any{"maxAge": 3600})); w.Code != http.StatusOK {
		t.Fatalf("status %d: %s", w.Code, w.Body.String())
	}
	cfg := streamConfig(t, js, "ORDERS")
	if cfg.Duplicates != 10*time.Minute || cfg.MaxMsgSize != 2048 || cfg.Discard != jetstream.DiscardNew {
		t.Errorf("unshown settings were reset: duplicates %v, max msg size %d, discard %v",
			cfg.Duplicates, cfg.MaxMsgSize, cfg.Discard)
	}
}

// JetStream refuses these with code 500; they are the request's fault, and
// the UI needs to know which field to flag.
func TestUpdateStreamRefusalsNameTheField(t *testing.T) {
	r, _ := updateRouter(t)
	cases := map[string]struct {
		body  map[string]any
		field string
	}{
		"storage":   {editForm(map[string]any{"storage": "memory"}), "storage"},
		"workqueue": {editForm(map[string]any{"retention": "workqueue"}), "retention"},
		"mirror":    {editForm(map[string]any{"subjects": []string{}, "mirror": map[string]any{"name": "EVENTS"}}), "mirror"},
		"replicas":  {editForm(map[string]any{"replicas": 3}), "replicas"},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			w := putJSON(t, r, "/streams/ORDERS", tc.body)
			if w.Code != http.StatusBadRequest {
				t.Fatalf("status %d, want 400 (%s)", w.Code, w.Body.String())
			}
			var body struct{ Error, Field string }
			if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
				t.Fatal(err)
			}
			if body.Field != tc.field || body.Error == "" {
				t.Errorf("got field %q error %q, want field %q", body.Field, body.Error, tc.field)
			}
		})
	}
}

func TestUpdateStreamUnknown(t *testing.T) {
	r, _ := updateRouter(t)
	if w := putJSON(t, r, "/streams/NOPE", editForm(nil)); w.Code != http.StatusNotFound {
		t.Fatalf("status %d, want 404 (%s)", w.Code, w.Body.String())
	}
}

func testContext(t *testing.T) context.Context {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	t.Cleanup(cancel)
	return ctx
}

// JetStream encodes "unlimited" as -1, and a stream made with the CLI's
// defaults has -1 max msgs and max bytes. Editing one must keep them so.
func TestUpdateStreamKeepsUnlimitedLimits(t *testing.T) {
	r, js := updateRouter(t)
	w := putJSON(t, r, "/streams/ORDERS", editForm(map[string]any{"maxMsgs": -1, "maxBytes": -1, "description": "x"}))
	if w.Code != http.StatusOK {
		t.Fatalf("status %d: %s", w.Code, w.Body.String())
	}
	if cfg := streamConfig(t, js, "ORDERS"); cfg.MaxMsgs != -1 || cfg.MaxBytes != -1 {
		t.Errorf("limits = %d msgs, %d bytes; want -1, -1", cfg.MaxMsgs, cfg.MaxBytes)
	}
}

func TestStreamLimitsBelowUnlimitedAreRejected(t *testing.T) {
	r, _ := updateRouter(t)
	for field, body := range map[string]map[string]any{
		"maxMsgs":  editForm(map[string]any{"maxMsgs": -2}),
		"maxBytes": editForm(map[string]any{"maxBytes": -5}),
		"maxAge":   editForm(map[string]any{"maxAge": -1}),
	} {
		w := putJSON(t, r, "/streams/ORDERS", body)
		var resp map[string]string
		if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
			t.Fatalf("%s: decoding %q: %v", field, w.Body.String(), err)
		}
		if w.Code != http.StatusBadRequest || resp["field"] != field {
			t.Errorf("%s: status %d, field %q; want 400, %q (%s)", field, w.Code, resp["field"], field, resp["error"])
		}
	}
}
