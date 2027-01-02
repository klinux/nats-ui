// Package audit records who changed what: one JSON line per mutating request
// (and per login attempt), written to stdout and optionally published to a
// NATS subject. Request bodies and headers are never recorded.
package audit

import (
	"encoding/json"
	"io"
	"log"
	"sync"
	"time"
)

// Entry is one audit record. Its JSON form is the documented log format.
type Entry struct {
	// Log is always "audit", so collectors can tell these lines from the
	// access log written to the same stream.
	Log      string            `json:"log"`
	Time     time.Time         `json:"time"`
	User     string            `json:"user,omitempty"`
	Role     string            `json:"role,omitempty"`
	IP       string            `json:"ip"`
	Method   string            `json:"method"`
	Route    string            `json:"route"`
	Resource map[string]string `json:"resource,omitempty"`
	Status   int               `json:"status"`
}

// Publisher is the part of *nats.Conn the logger needs.
type Publisher interface {
	Publish(subject string, data []byte) error
}

// Logger writes entries as JSON lines and, when a subject is set, publishes
// each one to NATS as well. It is safe for concurrent use.
type Logger struct {
	mu      sync.Mutex
	w       io.Writer
	pub     Publisher
	subject string
}

// New returns a logger writing to w. pub and subject are optional; with an
// empty subject nothing is published.
func New(w io.Writer, pub Publisher, subject string) *Logger {
	return &Logger{w: w, pub: pub, subject: subject}
}

// Record writes e, filling in Log and, if unset, Time.
func (l *Logger) Record(e Entry) {
	e.Log = "audit"
	if e.Time.IsZero() {
		e.Time = time.Now().UTC()
	}
	line, err := json.Marshal(e)
	if err != nil {
		log.Printf("audit: encoding entry for %s %s failed: %v", e.Method, e.Route, err)
		return
	}
	line = append(line, '\n')

	l.mu.Lock()
	_, err = l.w.Write(line)
	l.mu.Unlock()
	if err != nil {
		log.Printf("audit: writing entry for %s %s failed: %v", e.Method, e.Route, err)
	}

	// Core NATS publish only buffers the message, so this does not block the
	// request on the network. A failure must not lose the stdout line above.
	if l.pub != nil && l.subject != "" {
		if err := l.pub.Publish(l.subject, line); err != nil {
			log.Printf("audit: publishing to %s failed: %v", l.subject, err)
		}
	}
}
