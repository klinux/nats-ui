package middleware

import (
	"fmt"
	"sync"
	"testing"
	"time"
)

// fakeClock lets tests move time instead of sleeping through a window.
type fakeClock struct{ t time.Time }

func (c *fakeClock) now() time.Time          { return c.t }
func (c *fakeClock) advance(d time.Duration) { c.t = c.t.Add(d) }

func testGuard(clock *fakeClock) *LoginGuard {
	g := NewLoginGuard(LoginGuardConfig{PerIP: 3, PerUser: 5, Window: 15 * time.Minute, Capacity: 100})
	g.now = clock.now
	return g
}

func failN(g *LoginGuard, n int, ip, user string) {
	for i := 0; i < n; i++ {
		g.Fail(ip, user)
	}
}

func TestLoginGuardBlocksAnIPAfterItsLimit(t *testing.T) {
	clock := &fakeClock{t: time.Unix(1_000_000, 0)}
	g := testGuard(clock)

	failN(g, 2, "1.1.1.1", "admin")
	if _, blocked := g.Blocked("1.1.1.1", "admin"); blocked {
		t.Fatal("blocked before reaching the limit")
	}
	g.Fail("1.1.1.1", "admin")

	retry, blocked := g.Blocked("1.1.1.1", "admin")
	if !blocked {
		t.Fatal("not blocked after the limit")
	}
	if retry <= 0 || retry > 15*time.Minute {
		t.Errorf("retry after = %v, want within the window", retry)
	}
	// Changing the username must not escape an IP block.
	if _, blocked := g.Blocked("1.1.1.1", "someone-else"); !blocked {
		t.Error("IP block bypassed by trying another username")
	}
}

func TestLoginGuardWindowExpires(t *testing.T) {
	clock := &fakeClock{t: time.Unix(1_000_000, 0)}
	g := testGuard(clock)

	failN(g, 3, "1.1.1.1", "admin")
	clock.advance(15*time.Minute + time.Second)

	if _, blocked := g.Blocked("1.1.1.1", "admin"); blocked {
		t.Error("still blocked after the window")
	}
}

func TestLoginGuardRetryAfterCountsDown(t *testing.T) {
	clock := &fakeClock{t: time.Unix(1_000_000, 0)}
	g := testGuard(clock)

	failN(g, 3, "1.1.1.1", "admin")
	clock.advance(10 * time.Minute)
	retry, _ := g.Blocked("1.1.1.1", "admin")
	if retry != 5*time.Minute {
		t.Errorf("retry after = %v, want 5m", retry)
	}
}

// A distributed attack spreads attempts over many IPs; the per-user limit is
// what stops it.
func TestLoginGuardBlocksAUserAcrossIPs(t *testing.T) {
	clock := &fakeClock{t: time.Unix(1_000_000, 0)}
	g := testGuard(clock)

	for i := 0; i < 5; i++ {
		g.Fail(fmt.Sprintf("10.0.0.%d", i), "admin")
	}
	if _, blocked := g.Blocked("10.0.0.99", "admin"); !blocked {
		t.Error("fresh IP could keep guessing a user past the per-user limit")
	}
	if _, blocked := g.Blocked("10.0.0.99", "other"); blocked {
		t.Error("another user was blocked by admin's failures")
	}
}

func TestLoginGuardNormalisesUsernames(t *testing.T) {
	clock := &fakeClock{t: time.Unix(1_000_000, 0)}
	g := testGuard(clock)

	for i, u := range []string{"admin", "Admin", " ADMIN ", "aDmIn", "admin"} {
		g.Fail(fmt.Sprintf("10.0.0.%d", i), u)
	}
	if _, blocked := g.Blocked("10.0.0.99", "admin"); !blocked {
		t.Error("case and spacing variants escaped the per-user limit")
	}
}

func TestLoginGuardSuccessClearsTheIP(t *testing.T) {
	clock := &fakeClock{t: time.Unix(1_000_000, 0)}
	g := testGuard(clock)

	failN(g, 2, "1.1.1.1", "admin")
	g.Succeed("1.1.1.1", "admin")
	failN(g, 2, "1.1.1.1", "admin")

	if _, blocked := g.Blocked("1.1.1.1", "admin"); blocked {
		t.Error("failures before a successful login still counted")
	}
}

func TestLoginGuardStaysBounded(t *testing.T) {
	clock := &fakeClock{t: time.Unix(1_000_000, 0)}
	g := testGuard(clock)

	for i := 0; i < 1000; i++ {
		g.Fail(fmt.Sprintf("10.%d.%d.%d", i/65536, (i/256)%256, i%256), fmt.Sprintf("user%d", i))
	}
	if n := g.size(); n > 100 {
		t.Errorf("guard holds %d entries, want at most its capacity of 100", n)
	}
}

func TestLoginGuardConcurrentUse(t *testing.T) {
	g := NewLoginGuard(LoginGuardConfig{PerIP: 1000, PerUser: 1000, Window: time.Minute, Capacity: 50})
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			for j := 0; j < 200; j++ {
				ip := fmt.Sprintf("10.0.%d.%d", i, j%20)
				g.Fail(ip, "admin")
				g.Blocked(ip, "admin")
				if j%7 == 0 {
					g.Succeed(ip, "admin")
				}
			}
		}(i)
	}
	wg.Wait()
}
