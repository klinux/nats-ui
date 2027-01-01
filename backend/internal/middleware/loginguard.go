package middleware

import (
	"strings"
	"sync"
	"time"
)

// LoginGuardConfig sets how many failed logins are tolerated per window.
type LoginGuardConfig struct {
	// PerIP caps failures from one client address, whatever usernames it tries.
	PerIP int
	// PerUser caps failures against one username from anywhere, which is what
	// stops a guessing attack spread across many addresses. It is set well
	// above PerIP so a single noisy client cannot lock the account out.
	PerUser int
	// Window is how long failures are remembered, and how long a block lasts
	// counted from the first failure in it.
	Window time.Duration
	// Capacity bounds the number of tracked addresses and usernames. Logins
	// are unauthenticated, so without a ceiling anyone could grow the map.
	Capacity int
}

// DefaultLoginGuardConfig allows 10 failures per address and 50 per username
// every 15 minutes: generous for a person mistyping, hopeless for guessing.
var DefaultLoginGuardConfig = LoginGuardConfig{
	PerIP:    10,
	PerUser:  50,
	Window:   15 * time.Minute,
	Capacity: 10_000,
}

// maxUserKeyLen bounds the username part of a key; the request body is
// attacker-controlled.
const maxUserKeyLen = 256

type failureWindow struct {
	count int
	start time.Time
}

// LoginGuard counts failed password logins and refuses further attempts once
// an address or a username has failed too often. It sits in front of bcrypt,
// so a blocked attempt costs the server nothing.
//
// The general rate limiter alone allowed about 72,000 password guesses an hour
// from a single address.
type LoginGuard struct {
	cfg LoginGuardConfig
	now func() time.Time

	mu      sync.Mutex
	windows map[string]*failureWindow
}

func NewLoginGuard(cfg LoginGuardConfig) *LoginGuard {
	return &LoginGuard{
		cfg:     cfg,
		now:     time.Now,
		windows: make(map[string]*failureWindow),
	}
}

func ipKey(ip string) string { return "ip:" + ip }

// userKey folds case and surrounding space, so "Admin" and " admin " share one
// budget instead of multiplying it.
func userKey(user string) string {
	u := strings.ToLower(strings.TrimSpace(user))
	if len(u) > maxUserKeyLen {
		u = u[:maxUserKeyLen]
	}
	return "user:" + u
}

// Blocked reports whether a login from ip for user must be refused, and for
// how long.
func (g *LoginGuard) Blocked(ip, user string) (time.Duration, bool) {
	g.mu.Lock()
	defer g.mu.Unlock()

	now := g.now()
	retry := max(
		g.remainingLocked(ipKey(ip), g.cfg.PerIP, now),
		g.remainingLocked(userKey(user), g.cfg.PerUser, now),
	)
	return retry, retry > 0
}

// Fail records a failed login.
func (g *LoginGuard) Fail(ip, user string) {
	g.mu.Lock()
	defer g.mu.Unlock()

	now := g.now()
	g.recordLocked(ipKey(ip), now)
	g.recordLocked(userKey(user), now)
}

// Succeed clears the address's failures. The username's count is kept on
// purpose: a real login must not hand a distributed attacker a fresh budget.
func (g *LoginGuard) Succeed(ip, _ string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	delete(g.windows, ipKey(ip))
}

// remainingLocked returns how long key stays blocked, or 0.
func (g *LoginGuard) remainingLocked(key string, limit int, now time.Time) time.Duration {
	w, ok := g.windows[key]
	if !ok || w.count < limit {
		return 0
	}
	end := w.start.Add(g.cfg.Window)
	if !now.Before(end) {
		return 0
	}
	return end.Sub(now)
}

func (g *LoginGuard) recordLocked(key string, now time.Time) {
	w, ok := g.windows[key]
	if ok && now.Before(w.start.Add(g.cfg.Window)) {
		w.count++
		return
	}
	if !ok {
		g.makeRoomLocked(now)
	}
	g.windows[key] = &failureWindow{count: 1, start: now}
}

// makeRoomLocked evicts expired windows, then the oldest, when full.
func (g *LoginGuard) makeRoomLocked(now time.Time) {
	if len(g.windows) < g.cfg.Capacity {
		return
	}
	var oldestKey string
	var oldest time.Time
	for k, w := range g.windows {
		if !now.Before(w.start.Add(g.cfg.Window)) {
			delete(g.windows, k)
			continue
		}
		if oldestKey == "" || w.start.Before(oldest) {
			oldestKey, oldest = k, w.start
		}
	}
	if len(g.windows) >= g.cfg.Capacity && oldestKey != "" {
		delete(g.windows, oldestKey)
	}
}

func (g *LoginGuard) size() int {
	g.mu.Lock()
	defer g.mu.Unlock()
	return len(g.windows)
}
