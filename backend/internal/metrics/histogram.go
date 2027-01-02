package metrics

import (
	"fmt"
	"io"
	"math"
	"sort"
	"sync"
	"time"
)

// DefaultLatencyBuckets covers an API call from a few milliseconds to a slow
// request-reply or benchmark, in seconds.
var DefaultLatencyBuckets = []float64{0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30}

type histogramSeries struct {
	labels []string
	counts []uint64 // per bucket, not cumulative
	count  uint64
	sum    float64
}

// HistogramVec records durations into fixed buckets, split by label values.
type HistogramVec struct {
	metric, help string
	labels       []string
	buckets      []float64

	mu     sync.Mutex
	series map[string]*histogramSeries
}

// NewHistogramVec registers a histogram with the given upper bucket bounds,
// in seconds. +Inf is implied.
func (r *Registry) NewHistogramVec(name, help string, buckets []float64, labels ...string) *HistogramVec {
	sorted := append([]float64(nil), buckets...)
	sort.Float64s(sorted)
	h := &HistogramVec{
		metric: name, help: help, labels: labels, buckets: sorted,
		series: make(map[string]*histogramSeries),
	}
	r.register(h)
	return h
}

func (h *HistogramVec) name() string { return h.metric }

// Observe records one duration for the given label values.
func (h *HistogramVec) Observe(d time.Duration, values ...string) {
	key := seriesKey(h.metric, h.labels, values)
	seconds := d.Seconds()

	h.mu.Lock()
	defer h.mu.Unlock()
	s, ok := h.series[key]
	if !ok {
		s = &histogramSeries{labels: append([]string(nil), values...), counts: make([]uint64, len(h.buckets))}
		h.series[key] = s
	}
	// The first bucket whose bound holds the value; none means only +Inf.
	if i := sort.SearchFloat64s(h.buckets, seconds); i < len(h.buckets) {
		s.counts[i]++
	}
	s.count++
	s.sum += seconds
}

func (h *HistogramVec) write(w io.Writer) error {
	if err := header(w, h.metric, h.help, "histogram"); err != nil {
		return err
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	for _, key := range sortedKeys(h.series) {
		s := h.series[key]
		var cumulative uint64
		for i, bound := range h.buckets {
			cumulative += s.counts[i]
			if err := h.line(w, "_bucket", s.labels, cumulative, "le", formatFloat(bound)); err != nil {
				return err
			}
		}
		if err := h.line(w, "_bucket", s.labels, s.count, "le", formatFloat(math.Inf(1))); err != nil {
			return err
		}
		if _, err := fmt.Fprintf(w, "%s_sum%s %s\n", h.metric, labelSet(h.labels, s.labels), formatFloat(round(s.sum))); err != nil {
			return err
		}
		if err := h.line(w, "_count", s.labels, s.count); err != nil {
			return err
		}
	}
	return nil
}

func (h *HistogramVec) line(w io.Writer, suffix string, values []string, n uint64, extra ...string) error {
	_, err := fmt.Fprintf(w, "%s%s%s %d\n", h.metric, suffix, labelSet(h.labels, values, extra...), n)
	return err
}

// round trims float noise from a sum of durations (0.05+0.5+5 is not 5.55 in
// binary) to microseconds, finer than any request the backend serves.
func round(seconds float64) float64 {
	return math.Round(seconds*1e6) / 1e6
}
