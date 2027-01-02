package metrics

import (
	"strconv"
	"time"
)

// App holds the instruments NATS UI exposes. Its methods are safe for
// concurrent use and cheap enough to call on every request.
type App struct {
	reg      *Registry
	requests *CounterVec
	latency  *HistogramVec
	streams  *Gauge
	failures *CounterVec
	lockouts *CounterVec
}

// New registers every instrument on a fresh registry.
func New() *App {
	reg := NewRegistry()
	app := &App{
		reg: reg,
		requests: reg.NewCounterVec("nats_ui_http_requests_total",
			"HTTP requests served, by method, route template and status code.", "method", "route", "code"),
		latency: reg.NewHistogramVec("nats_ui_http_request_duration_seconds",
			"Time to serve an HTTP request, by method and route template. Live streams count for as long as they stay open.",
			DefaultLatencyBuckets, "method", "route"),
		streams: reg.NewGauge("nats_ui_sse_streams_open", "Live (SSE) streams currently open."),
		failures: reg.NewCounterVec("nats_ui_login_failures_total",
			"Password logins refused for a wrong username or password."),
		lockouts: reg.NewCounterVec("nats_ui_login_lockouts_total",
			"Password logins refused because the address or username was locked out."),
	}
	// Unlabelled counters read 0 from the first scrape, so rate() has a start.
	app.failures.Add(0)
	app.lockouts.Add(0)
	return app
}

// Registry is what the /metrics handler renders.
func (a *App) Registry() *Registry { return a.reg }

// ObserveRequest records one served request. route must be a route template
// (such as /api/streams/:name), never a raw path, to keep series bounded.
func (a *App) ObserveRequest(method, route string, status int, d time.Duration) {
	a.requests.Inc(method, route, strconv.Itoa(status))
	a.latency.Observe(d, method, route)
}

func (a *App) StreamOpened() { a.streams.Inc() }
func (a *App) StreamClosed() { a.streams.Dec() }

func (a *App) LoginFailed()    { a.failures.Inc() }
func (a *App) LoginLockedOut() { a.lockouts.Inc() }

// WatchNATS exposes the NATS connection state, read at each scrape.
func (a *App) WatchNATS(connected func() bool) {
	a.reg.NewGaugeFunc("nats_ui_nats_connected", "1 when the backend is connected to NATS, 0 otherwise.", func() float64 {
		if connected() {
			return 1
		}
		return 0
	})
}
