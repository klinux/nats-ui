package metrics

import (
	"bytes"
	"strings"
	"testing"
	"time"
)

func render(t *testing.T, r *Registry) string {
	t.Helper()
	var buf bytes.Buffer
	if err := r.Write(&buf); err != nil {
		t.Fatalf("Write: %v", err)
	}
	return buf.String()
}

func TestCounterVecRendersEachLabelSetOnce(t *testing.T) {
	r := NewRegistry()
	c := r.NewCounterVec("app_requests_total", "Requests served.", "route", "code")
	c.Inc("/api/streams", "200")
	c.Inc("/api/streams", "200")
	c.Add(3, "/api/kv", "404")

	out := render(t, r)
	for _, want := range []string{
		"# HELP app_requests_total Requests served.\n",
		"# TYPE app_requests_total counter\n",
		`app_requests_total{route="/api/kv",code="404"} 3` + "\n",
		`app_requests_total{route="/api/streams",code="200"} 2` + "\n",
	} {
		if !strings.Contains(out, want) {
			t.Errorf("missing %q in:\n%s", want, out)
		}
	}
	// Series are sorted, so scrapes are stable and diffable.
	if strings.Index(out, `route="/api/kv"`) > strings.Index(out, `route="/api/streams"`) {
		t.Errorf("series not sorted:\n%s", out)
	}
}

func TestLabelValuesAreEscaped(t *testing.T) {
	r := NewRegistry()
	c := r.NewCounterVec("app_total", "Help with a \\ backslash\nand newline.", "v")
	c.Inc("a\"b\\c\nd")

	out := render(t, r)
	if !strings.Contains(out, `app_total{v="a\"b\\c\nd"} 1`) {
		t.Errorf("label not escaped:\n%s", out)
	}
	if !strings.Contains(out, `# HELP app_total Help with a \\ backslash\nand newline.`) {
		t.Errorf("help not escaped:\n%s", out)
	}
}

func TestGaugeGoesUpAndDown(t *testing.T) {
	r := NewRegistry()
	g := r.NewGauge("app_open", "Open things.")
	g.Inc()
	g.Inc()
	g.Dec()

	out := render(t, r)
	if !strings.Contains(out, "# TYPE app_open gauge\napp_open 1\n") {
		t.Errorf("gauge:\n%s", out)
	}
}

func TestGaugeFuncIsReadAtScrapeTime(t *testing.T) {
	r := NewRegistry()
	up := 0.0
	r.NewGaugeFunc("app_up", "Whether it is up.", func() float64 { return up })

	if !strings.Contains(render(t, r), "app_up 0\n") {
		t.Fatal("want 0 before the change")
	}
	up = 1
	if !strings.Contains(render(t, r), "app_up 1\n") {
		t.Fatal("want 1 after the change")
	}
}

func TestHistogramIsCumulative(t *testing.T) {
	r := NewRegistry()
	h := r.NewHistogramVec("app_seconds", "Latency.", []float64{0.1, 1}, "route")
	h.Observe(50*time.Millisecond, "/a")
	h.Observe(500*time.Millisecond, "/a")
	h.Observe(5*time.Second, "/a")

	out := render(t, r)
	for _, want := range []string{
		"# TYPE app_seconds histogram\n",
		`app_seconds_bucket{route="/a",le="0.1"} 1` + "\n",
		`app_seconds_bucket{route="/a",le="1"} 2` + "\n",
		`app_seconds_bucket{route="/a",le="+Inf"} 3` + "\n",
		`app_seconds_sum{route="/a"} 5.55` + "\n",
		`app_seconds_count{route="/a"} 3` + "\n",
	} {
		if !strings.Contains(out, want) {
			t.Errorf("missing %q in:\n%s", want, out)
		}
	}
}

func TestWrongLabelCountPanicsAtTheCallSite(t *testing.T) {
	r := NewRegistry()
	c := r.NewCounterVec("app_total", "x", "a", "b")
	defer func() {
		if recover() == nil {
			t.Fatal("want a panic for a missing label value")
		}
	}()
	c.Inc("only-one")
}

func TestDuplicateNamesAreRefused(t *testing.T) {
	r := NewRegistry()
	r.NewGauge("app_x", "x")
	defer func() {
		if recover() == nil {
			t.Fatal("want a panic for a duplicate metric name")
		}
	}()
	r.NewGauge("app_x", "x")
}
