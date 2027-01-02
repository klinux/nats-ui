package config

import (
	"fmt"
	"net"
	"strings"
)

// minMetricsTokenLen keeps a metrics token out of guessing range. On the API
// port it is the only thing between the internet and the metrics.
const minMetricsTokenLen = 16

// MetricsOnOwnListener reports whether /metrics is served on METRICS_ADDR,
// apart from the API (optionally behind METRICS_TOKEN as well).
func (c *Config) MetricsOnOwnListener() bool {
	return strings.TrimSpace(c.MetricsAddr) != ""
}

// MetricsOnAPI reports whether /metrics is served on the API port. That only
// happens with a token: the API port is public, so it never serves metrics
// to anyone who asks.
func (c *Config) MetricsOnAPI() bool {
	return !c.MetricsOnOwnListener() && c.MetricsToken != ""
}

// validateMetrics refuses settings that would expose metrics carelessly or
// fail later at bind time.
func (c *Config) validateMetrics() error {
	if c.MetricsToken != "" && len(c.MetricsToken) < minMetricsTokenLen {
		return fmt.Errorf("METRICS_TOKEN must be at least %d characters", minMetricsTokenLen)
	}
	if !c.MetricsOnOwnListener() {
		return nil
	}
	_, port, err := net.SplitHostPort(strings.TrimSpace(c.MetricsAddr))
	if err != nil {
		return fmt.Errorf("METRICS_ADDR %q is not a host:port address (use e.g. \":9090\"): %w", c.MetricsAddr, err)
	}
	if port == c.Port {
		return fmt.Errorf("METRICS_ADDR must use a different port than PORT (%s)", c.Port)
	}
	return nil
}
