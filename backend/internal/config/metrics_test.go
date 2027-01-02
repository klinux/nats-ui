package config

import (
	"strings"
	"testing"
)

func TestMetricsExposure(t *testing.T) {
	tests := []struct {
		name             string
		addr, token      string
		ownListener, api bool
	}{
		{"disabled", "", "", false, false},
		{"own listener", ":9090", "", true, false},
		{"own listener with token", ":9090", "a-long-enough-token", true, false},
		{"on the API, behind a token", "", "a-long-enough-token", false, true},
	}
	for _, tt := range tests {
		cfg := Config{MetricsAddr: tt.addr, MetricsToken: tt.token}
		if got := cfg.MetricsOnOwnListener(); got != tt.ownListener {
			t.Errorf("%s: MetricsOnOwnListener = %v, want %v", tt.name, got, tt.ownListener)
		}
		if got := cfg.MetricsOnAPI(); got != tt.api {
			t.Errorf("%s: MetricsOnAPI = %v, want %v", tt.name, got, tt.api)
		}
	}
}

func TestValidateRejectsUnsafeMetricsSettings(t *testing.T) {
	base := Config{JWTSecret: "a-real-secret", AdminPass: "a-real-password", Port: "8080"}
	tests := map[string]struct {
		addr, token, want string
	}{
		"short token":          {"", "short", "METRICS_TOKEN"},
		"same port as the API": {":8080", "", "METRICS_ADDR"},
		"unparsable address":   {"9090", "", "METRICS_ADDR"},
	}
	for name, tt := range tests {
		cfg := base
		cfg.MetricsAddr, cfg.MetricsToken = tt.addr, tt.token
		// A hard rule: it applies in development too.
		err := cfg.Validate(false)
		if err == nil || !strings.Contains(err.Error(), tt.want) {
			t.Errorf("%s: Validate = %v, want an error naming %s", name, err, tt.want)
		}
	}

	ok := base
	ok.MetricsAddr, ok.MetricsToken = "127.0.0.1:9090", "a-long-enough-token"
	if err := ok.Validate(true); err != nil {
		t.Errorf("valid metrics settings refused: %v", err)
	}
}
