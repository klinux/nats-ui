package handler

import (
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/nats-io/nats.go/jetstream"

	"nats-ui-backend/internal/testutil"
)

func consumerUpdateRouter(t *testing.T) (*gin.Engine, jetstream.Stream) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	nc := testutil.StartNATS(t)
	ctx := testContext(t)
	stream, err := nc.JS().CreateStream(ctx, jetstream.StreamConfig{Name: "ORDERS", Subjects: []string{"orders.>"}})
	if err != nil {
		t.Fatal(err)
	}
	_, err = stream.CreateConsumer(ctx, jetstream.ConsumerConfig{
		Durable: "billing", AckPolicy: jetstream.AckExplicitPolicy,
		DeliverPolicy: jetstream.DeliverNewPolicy, MaxWaiting: 64,
	})
	if err != nil {
		t.Fatal(err)
	}
	r := gin.New()
	r.PUT("/streams/:name/consumers/:consumer", NewConsumersHandler(nc).Update)
	return r, stream
}

func consumerConfig(t *testing.T, stream jetstream.Stream, name string) jetstream.ConsumerConfig {
	t.Helper()
	c, err := stream.Consumer(testContext(t), name)
	if err != nil {
		t.Fatal(err)
	}
	return c.CachedInfo().Config
}

func TestUpdateConsumerAppliesTheEditableFields(t *testing.T) {
	r, stream := consumerUpdateRouter(t)
	w := putJSON(t, r, "/streams/ORDERS/consumers/billing", map[string]any{
		"description": "Invoices", "filterSubject": "orders.paid",
		"maxDeliver": 5, "maxAckPending": 50, "ackWait": 90,
	})
	if w.Code != http.StatusOK {
		t.Fatalf("status %d: %s", w.Code, w.Body.String())
	}
	cfg := consumerConfig(t, stream, "billing")
	if cfg.Description != "Invoices" || cfg.FilterSubject != "orders.paid" || cfg.MaxDeliver != 5 ||
		cfg.MaxAckPending != 50 || cfg.AckWait != 90*time.Second {
		t.Errorf("edit not applied: %+v", cfg)
	}
	// What JetStream cannot change is kept as it was.
	if cfg.AckPolicy != jetstream.AckExplicitPolicy || cfg.DeliverPolicy != jetstream.DeliverNewPolicy || cfg.MaxWaiting != 64 {
		t.Errorf("immutable settings changed: %+v", cfg)
	}
}

// Fields left out of the request stay as they are.
func TestUpdateConsumerOnlyTouchesWhatIsSent(t *testing.T) {
	r, stream := consumerUpdateRouter(t)
	if w := putJSON(t, r, "/streams/ORDERS/consumers/billing", map[string]any{"maxDeliver": 7}); w.Code != http.StatusOK {
		t.Fatalf("status %d: %s", w.Code, w.Body.String())
	}
	if w := putJSON(t, r, "/streams/ORDERS/consumers/billing", map[string]any{"description": "x"}); w.Code != http.StatusOK {
		t.Fatalf("status %d: %s", w.Code, w.Body.String())
	}
	if cfg := consumerConfig(t, stream, "billing"); cfg.MaxDeliver != 7 || cfg.Description != "x" {
		t.Errorf("got max deliver %d, description %q", cfg.MaxDeliver, cfg.Description)
	}
}

func TestUpdateConsumerRejectsBadValues(t *testing.T) {
	r, _ := consumerUpdateRouter(t)
	cases := map[string]map[string]any{
		"negative ack wait":   {"ackWait": -1},
		"filter with a space": {"filterSubject": "orders paid"},
		"max deliver zero":    {"maxDeliver": 0},
	}
	for name, body := range cases {
		t.Run(name, func(t *testing.T) {
			w := putJSON(t, r, "/streams/ORDERS/consumers/billing", body)
			if w.Code != http.StatusBadRequest {
				t.Fatalf("status %d, want 400 (%s)", w.Code, w.Body.String())
			}
			var resp struct{ Field string }
			if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
				t.Fatal(err)
			}
			if resp.Field == "" {
				t.Errorf("no field named in %s", w.Body.String())
			}
		})
	}
}

func TestUpdateConsumerUnknown(t *testing.T) {
	r, _ := consumerUpdateRouter(t)
	for _, path := range []string{"/streams/ORDERS/consumers/nope", "/streams/NOPE/consumers/billing"} {
		if w := putJSON(t, r, path, map[string]any{"description": "x"}); w.Code != http.StatusNotFound {
			t.Errorf("%s: status %d, want 404 (%s)", path, w.Code, w.Body.String())
		}
	}
}
