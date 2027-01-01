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
		{"other", errTest, http.StatusInternalServerError},
	}
	for _, tc := range cases {
		if got := jetStreamStatus(tc.err); got != tc.want {
			t.Errorf("%s: got %d, want %d", tc.name, got, tc.want)
		}
	}
}
