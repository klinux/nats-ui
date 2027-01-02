package main

import (
	"errors"
	"log"
	"net/http"
	"strings"

	"nats-ui-backend/internal/config"
	"nats-ui-backend/internal/metrics"
)

// newMetricsServer serves /metrics, and nothing else, on METRICS_ADDR.
func newMetricsServer(cfg *config.Config, m *metrics.App) *http.Server {
	mux := http.NewServeMux()
	mux.Handle("GET /metrics", metrics.Handler(m.Registry(), cfg.MetricsToken))
	return &http.Server{
		Addr:              strings.TrimSpace(cfg.MetricsAddr),
		Handler:           mux,
		ReadHeaderTimeout: readHeaderTimeout,
		IdleTimeout:       idleTimeout,
	}
}

// serveMetrics runs the metrics listener. Losing it must not take the UI down,
// so a failure is logged rather than fatal.
func serveMetrics(srv *http.Server) {
	log.Printf("metrics listening on %s", srv.Addr)
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Printf("metrics listener stopped: %v", err)
	}
}
