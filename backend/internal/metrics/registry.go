// Package metrics is a minimal Prometheus text-format exporter: counters,
// gauges and histograms with labels, and nothing else.
//
// It exists instead of prometheus/client_golang because the backend needs a
// handful of instruments, and the official client would add several modules
// (common, procfs, protobuf and their own dependencies) to a binary that
// otherwise leans on the standard library. The exposition format is plain
// text and stable: https://prometheus.io/docs/instrumenting/exposition_formats/
package metrics

import (
	"fmt"
	"io"
	"math"
	"sort"
	"strconv"
	"strings"
	"sync"
)

// family is one metric name with its HELP and TYPE lines.
type family interface {
	name() string
	write(w io.Writer) error
}

// Registry holds the metrics to expose, in registration order.
type Registry struct {
	mu       sync.Mutex
	families []family
	names    map[string]bool
}

func NewRegistry() *Registry {
	return &Registry{names: make(map[string]bool)}
}

func (r *Registry) register(f family) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.names[f.name()] {
		// A programming error, caught at startup rather than as a garbled scrape.
		panic(fmt.Sprintf("metrics: %q registered twice", f.name()))
	}
	r.names[f.name()] = true
	r.families = append(r.families, f)
}

// Write renders every metric in the Prometheus text format.
func (r *Registry) Write(w io.Writer) error {
	r.mu.Lock()
	families := append([]family(nil), r.families...)
	r.mu.Unlock()

	for _, f := range families {
		if err := f.write(w); err != nil {
			return err
		}
	}
	return nil
}

// header writes the HELP and TYPE lines of a family.
func header(w io.Writer, name, help, kind string) error {
	_, err := fmt.Fprintf(w, "# HELP %s %s\n# TYPE %s %s\n", name, escapeHelp(help), name, kind)
	return err
}

// vec holds the labelled values of a counter or gauge.
type vec struct {
	metric, help, kind string
	labels             []string

	mu     sync.Mutex
	values map[string]float64
	keys   map[string][]string
}

func newVec(name, help, kind string, labels []string) *vec {
	return &vec{
		metric: name, help: help, kind: kind, labels: labels,
		values: make(map[string]float64),
		keys:   make(map[string][]string),
	}
}

func (v *vec) name() string { return v.metric }

func (v *vec) add(delta float64, values []string) {
	key := seriesKey(v.metric, v.labels, values)
	v.mu.Lock()
	defer v.mu.Unlock()
	if _, ok := v.keys[key]; !ok {
		v.keys[key] = append([]string(nil), values...)
	}
	v.values[key] += delta
}

func (v *vec) write(w io.Writer) error {
	if err := header(w, v.metric, v.help, v.kind); err != nil {
		return err
	}
	v.mu.Lock()
	defer v.mu.Unlock()
	for _, key := range sortedKeys(v.keys) {
		if _, err := fmt.Fprintf(w, "%s%s %s\n", v.metric, labelSet(v.labels, v.keys[key]), formatFloat(v.values[key])); err != nil {
			return err
		}
	}
	return nil
}

// CounterVec counts events, split by label values.
type CounterVec struct{ v *vec }

func (r *Registry) NewCounterVec(name, help string, labels ...string) *CounterVec {
	c := &CounterVec{v: newVec(name, help, "counter", labels)}
	r.register(c.v)
	return c
}

// Inc adds one for the given label values, in the order the labels were declared.
func (c *CounterVec) Inc(values ...string) { c.v.add(1, values) }

// Add adds delta, which must not be negative: a counter only goes up.
func (c *CounterVec) Add(delta float64, values ...string) {
	if delta < 0 {
		panic("metrics: counters cannot decrease")
	}
	c.v.add(delta, values)
}

// Gauge is a single value that goes up and down.
type Gauge struct{ v *vec }

func (r *Registry) NewGauge(name, help string) *Gauge {
	g := &Gauge{v: newVec(name, help, "gauge", nil)}
	g.v.add(0, nil) // exposed as 0 before the first change
	r.register(g.v)
	return g
}

func (g *Gauge) Inc() { g.v.add(1, nil) }
func (g *Gauge) Dec() { g.v.add(-1, nil) }

// gaugeFunc reads its value when scraped.
type gaugeFunc struct {
	metric, help string
	read         func() float64
}

func (g *gaugeFunc) name() string { return g.metric }

func (g *gaugeFunc) write(w io.Writer) error {
	if err := header(w, g.metric, g.help, "gauge"); err != nil {
		return err
	}
	_, err := fmt.Fprintf(w, "%s %s\n", g.metric, formatFloat(g.read()))
	return err
}

// NewGaugeFunc exposes a value computed at scrape time, such as a connection state.
func (r *Registry) NewGaugeFunc(name, help string, read func() float64) {
	r.register(&gaugeFunc{metric: name, help: help, read: read})
}

// seriesKey identifies a label set, refusing a wrong number of values.
func seriesKey(metric string, labels, values []string) string {
	if len(values) != len(labels) {
		panic(fmt.Sprintf("metrics: %s takes %d label values, got %d", metric, len(labels), len(values)))
	}
	return strings.Join(values, "\xff")
}

func sortedKeys[V any](m map[string]V) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}

// labelSet renders {a="x",b="y"}, or nothing when there are no labels.
func labelSet(labels, values []string, extra ...string) string {
	if len(labels) == 0 && len(extra) == 0 {
		return ""
	}
	var b strings.Builder
	b.WriteByte('{')
	for i, l := range labels {
		if i > 0 {
			b.WriteByte(',')
		}
		fmt.Fprintf(&b, "%s=\"%s\"", l, escapeLabel(values[i]))
	}
	for i := 0; i+1 < len(extra); i += 2 {
		if b.Len() > 1 {
			b.WriteByte(',')
		}
		fmt.Fprintf(&b, "%s=\"%s\"", extra[i], escapeLabel(extra[i+1]))
	}
	b.WriteByte('}')
	return b.String()
}

var (
	labelEscaper = strings.NewReplacer(`\`, `\\`, `"`, `\"`, "\n", `\n`)
	helpEscaper  = strings.NewReplacer(`\`, `\\`, "\n", `\n`)
)

func escapeLabel(s string) string { return labelEscaper.Replace(s) }
func escapeHelp(s string) string  { return helpEscaper.Replace(s) }

func formatFloat(f float64) string {
	switch {
	case math.IsInf(f, 1):
		return "+Inf"
	case math.IsInf(f, -1):
		return "-Inf"
	case math.IsNaN(f):
		return "NaN"
	}
	return strconv.FormatFloat(f, 'g', -1, 64)
}
