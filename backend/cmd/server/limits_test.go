package main

import (
	"bytes"
	"context"
	"net/http"
	"strings"
	"testing"
	"time"

	"nats-ui-backend/internal/config"
)

// A user at the per-user stream cap is refused another live stream until one
// closes.
func TestSSEStreamsAreCappedPerUser(t *testing.T) {
	srv, auth, _ := testServerWith(t, func(cfg *config.Config) { cfg.SSEMaxStreamsPerUser = "1" })
	url := srv.URL + "/api/messages/subscribe?subject=limits.test&ticket="

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	first := get(t, ctx, url+mintTicket(t, srv, auth))
	if first.StatusCode != http.StatusOK {
		t.Fatalf("first stream: status %d, want 200", first.StatusCode)
	}

	secondCtx, secondCancel := context.WithTimeout(context.Background(), 5*time.Second)
	second := get(t, secondCtx, url+mintTicket(t, srv, auth))
	status := second.StatusCode
	secondCancel()
	second.Body.Close()
	if status != http.StatusTooManyRequests {
		t.Fatalf("second stream: status %d, want 429", status)
	}

	cancel()
	first.Body.Close()

	// The slot is freed once the server notices the first stream is gone.
	deadline := time.Now().Add(5 * time.Second)
	for {
		ctx, stop := context.WithTimeout(context.Background(), 2*time.Second)
		resp := get(t, ctx, url+mintTicket(t, srv, auth))
		status := resp.StatusCode
		resp.Body.Close()
		stop()
		if status == http.StatusOK {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("stream still refused after the first closed: status %d", status)
		}
		time.Sleep(50 * time.Millisecond)
	}
}

func TestAPIRefusesOversizedJSONBodies(t *testing.T) {
	srv, auth, _ := testServer(t)
	session, err := auth.GenerateToken("admin")
	if err != nil {
		t.Fatal(err)
	}

	big := `{"subject":"x","data":"` + strings.Repeat("a", 9<<20) + `"}`
	req, err := http.NewRequest(http.MethodPost, srv.URL+"/api/messages/publish", bytes.NewReader([]byte(big)))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Authorization", "Bearer "+session)
	req.Header.Set("Content-Type", "application/json")

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusRequestEntityTooLarge {
		t.Fatalf("status %d, want 413", resp.StatusCode)
	}
}
