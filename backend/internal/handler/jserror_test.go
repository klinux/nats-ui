package handler

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/nats-io/nats.go/jetstream"
)

func TestJetStreamStatus(t *testing.T) {
	cases := []struct {
		name string
		err  error
		want int
	}{
		{"api 400", &jetstream.APIError{Code: 400, Description: "bad"}, http.StatusBadRequest},
		{"api 404 wrapped", fmt.Errorf("get: %w", &jetstream.APIError{Code: 404}), http.StatusNotFound},
		{"api 503", &jetstream.APIError{Code: 503}, http.StatusInternalServerError},
		{"invalid name", jetstream.ErrInvalidStreamName, http.StatusBadRequest},
		{"update refused as 500", &jetstream.APIError{Code: 500, ErrorCode: 10052}, http.StatusBadRequest},
		{"consumer refused as 500", &jetstream.APIError{Code: 500, ErrorCode: 10012}, http.StatusBadRequest},
		{"other 500", &jetstream.APIError{Code: 500, ErrorCode: 10077}, http.StatusInternalServerError},
		{"stream not found", jetstream.ErrStreamNotFound, http.StatusNotFound},
		{"consumer not found", jetstream.ErrConsumerNotFound, http.StatusNotFound},
		{"other", errTest, http.StatusInternalServerError},
	}
	for _, tc := range cases {
		if got := jetStreamStatus(tc.err); got != tc.want {
			t.Errorf("%s: got %d, want %d", tc.name, got, tc.want)
		}
	}
}

func TestRefusedField(t *testing.T) {
	refusal := func(desc string) error { return &jetstream.APIError{Code: 500, ErrorCode: 10052, Description: desc} }
	cases := []struct {
		err  error
		want string
	}{
		{refusal("stream configuration update can not change storage type"), "storage"},
		{refusal("can not change retention policy to/from workqueue"), "retention"},
		{refusal("nothing we know about"), ""},
		{errTest, ""},
	}
	for _, tc := range cases {
		if got := refusedField(tc.err, streamFieldHints); got != tc.want {
			t.Errorf("refusedField(%v) = %q, want %q", tc.err, got, tc.want)
		}
	}
}
