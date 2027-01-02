package handler

import (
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

type historyEntry struct {
	Value     string    `json:"value"`
	Revision  uint64    `json:"revision"`
	Operation string    `json:"operation"`
	Created   time.Time `json:"created"`
}

func kvHistoryRouter(t *testing.T) (*gin.Engine, jetstream.KeyValue) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	nc := testutil.StartNATS(t)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	kv, err := nc.JS().CreateKeyValue(ctx, jetstream.KeyValueConfig{Bucket: "config", History: 10})
	if err != nil {
		t.Fatalf("create bucket: %v", err)
	}
	r := gin.New()
	r.GET("/kv/:bucket/keys/:key/history", NewKVHandler(nc).KeyHistory)
	return r, kv
}

func getHistory(r *gin.Engine, path string) *httptest.ResponseRecorder {
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, path, nil))
	return w
}

func TestKeyHistoryListsRevisionsNewestFirst(t *testing.T) {
	r, kv := kvHistoryRouter(t)
	ctx := context.Background()
	for _, v := range []string{"v1", "v2", "v3"} {
		if _, err := kv.PutString(ctx, "flag", v); err != nil {
			t.Fatal(err)
		}
	}
	if err := kv.Delete(ctx, "flag"); err != nil {
		t.Fatal(err)
	}
	if _, err := kv.PutString(ctx, "flag", "v4"); err != nil {
		t.Fatal(err)
	}

	w := getHistory(r, "/kv/config/keys/flag/history")
	if w.Code != http.StatusOK {
		t.Fatalf("status %d, want 200 (%s)", w.Code, w.Body.String())
	}
	var got []historyEntry
	if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}

	wantOps := []string{"PUT", "DEL", "PUT", "PUT", "PUT"}
	wantVals := []string{"v4", "", "v3", "v2", "v1"}
	if len(got) != len(wantOps) {
		t.Fatalf("got %d entries, want %d: %+v", len(got), len(wantOps), got)
	}
	for i, e := range got {
		if e.Operation != wantOps[i] || e.Value != wantVals[i] {
			t.Errorf("entry %d = %s %q, want %s %q", i, e.Operation, e.Value, wantOps[i], wantVals[i])
		}
		if i > 0 && e.Revision >= got[i-1].Revision {
			t.Errorf("entry %d revision %d not older than %d", i, e.Revision, got[i-1].Revision)
		}
		if e.Created.IsZero() {
			t.Errorf("entry %d has no created time", i)
		}
	}
}

func TestKeyHistoryMissingKeyIs404(t *testing.T) {
	r, _ := kvHistoryRouter(t)
	if w := getHistory(r, "/kv/config/keys/nope/history"); w.Code != http.StatusNotFound {
		t.Fatalf("missing key: status %d, want 404 (%s)", w.Code, w.Body.String())
	}
	if w := getHistory(r, "/kv/absent/keys/flag/history"); w.Code != http.StatusNotFound {
		t.Fatalf("missing bucket: status %d, want 404 (%s)", w.Code, w.Body.String())
	}
}

func TestKeyHistoryRejectsInvalidKeys(t *testing.T) {
	r, _ := kvHistoryRouter(t)
	if w := getHistory(r, "/kv/config/keys/bad*key/history"); w.Code != http.StatusBadRequest {
		t.Fatalf("status %d, want 400 (%s)", w.Code, w.Body.String())
	}
}
