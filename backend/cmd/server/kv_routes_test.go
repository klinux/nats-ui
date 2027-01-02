package main

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/nats-io/nats.go/jetstream"
)

func TestKeyHistoryRouteIsProtectedAndValidated(t *testing.T) {
	srv, auth, nc := testServer(t)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	kv, err := nc.JS().CreateKeyValue(ctx, jetstream.KeyValueConfig{Bucket: "config", History: 5})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := kv.PutString(ctx, "flag", "on"); err != nil {
		t.Fatal(err)
	}
	session, err := auth.GenerateToken("admin")
	if err != nil {
		t.Fatal(err)
	}

	status := func(path string, withSession bool) int {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, srv.URL+path, nil)
		if err != nil {
			t.Fatal(err)
		}
		if withSession {
			req.Header.Set("Authorization", "Bearer "+session)
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		return resp.StatusCode
	}

	if got := status("/api/kv/config/keys/flag/history", false); got != http.StatusUnauthorized {
		t.Errorf("without a session: %d, want 401", got)
	}
	if got := status("/api/kv/config/keys/flag/history", true); got != http.StatusOK {
		t.Errorf("with a session: %d, want 200", got)
	}
	if got := status("/api/kv/bad%20bucket/keys/flag/history", true); got != http.StatusBadRequest {
		t.Errorf("invalid bucket: %d, want 400", got)
	}
}
