package config

import (
	"strings"
	"testing"
)

func TestIsAllowedOAuth2UserNormalisesAndMatchesDomains(t *testing.T) {
	tests := []struct {
		name    string
		allowed string
		email   string
		want    bool
	}{
		{"case-insensitive address", "Admin@Example.com", "admin@example.COM", true},
		{"domain entry matches", "@example.com", "alice@example.com", true},
		{"domain entry is case-insensitive", "@Example.com", "bob@EXAMPLE.com", true},
		{"domain entry rejects other domain", "@example.com", "alice@evil.com", false},
		{"domain entry rejects subdomain", "@example.com", "alice@sub.example.com", false},
		{"domain entry rejects suffix trick", "@example.com", "alice@notexample.com", false},
		{"domain entry rejects appended domain", "@example.com", "alice@example.com.evil.io", false},
		{"mixed list", "root@corp.io, @example.com", "root@corp.io", true},
		{"surrounding spaces in email", "alice@example.com", " alice@example.com ", true},
		{"empty email never matches a domain", "@example.com", "", false},
		{"bare @ entry is ignored", "@", "alice@example.com", false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			cfg := &Config{AllowedOAuth2Users: tt.allowed}
			if got := cfg.IsAllowedOAuth2User(tt.email); got != tt.want {
				t.Errorf("IsAllowedOAuth2User(%q) with %q = %v, want %v", tt.email, tt.allowed, got, tt.want)
			}
		})
	}
}

// secureBase is a config that passes every other production check.
func secureBase() Config {
	return Config{JWTSecret: "a-real-secret", AdminPass: "a-real-password", AllowedOAuth2Users: "*"}
}

func TestValidateRejectsOpenOAuth2AllowlistInProduction(t *testing.T) {
	providers := map[string]func(*Config){
		"google":   func(c *Config) { c.GoogleClientID = "id" },
		"github":   func(c *Config) { c.GitHubClientID = "id" },
		"keycloak": func(c *Config) { c.KeycloakClientID, c.KeycloakURL = "id", "https://kc" },
		"oidc":     func(c *Config) { c.OIDCClientID, c.OIDCIssuerURL = "id", "https://idp" },
	}
	for name, enable := range providers {
		t.Run(name, func(t *testing.T) {
			cfg := secureBase()
			enable(&cfg)
			err := cfg.Validate(true)
			if err == nil {
				t.Fatal("Validate accepted ALLOWED_OAUTH2_USERS=* with an OAuth2 provider enabled")
			}
			for _, want := range []string{"ALLOWED_OAUTH2_USERS", "ALLOW_INSECURE_DEFAULTS"} {
				if !strings.Contains(err.Error(), want) {
					t.Errorf("error %q does not mention %s", err, want)
				}
			}
		})
	}
}

func TestValidateAcceptsOAuth2WithExplicitAllowlist(t *testing.T) {
	cfg := secureBase()
	cfg.GoogleClientID = "id"
	cfg.AllowedOAuth2Users = "@example.com"
	if err := cfg.Validate(true); err != nil {
		t.Errorf("Validate rejected an explicit allowlist: %v", err)
	}
}

func TestValidateIgnoresWildcardWithoutProviders(t *testing.T) {
	// Half-configured providers do not load, so they must not trip the check.
	cfg := secureBase()
	cfg.KeycloakClientID = "id" // no KEYCLOAK_URL
	if err := cfg.Validate(true); err != nil {
		t.Errorf("Validate rejected * with no usable OAuth2 provider: %v", err)
	}
}

func TestValidateOpenAllowlistEscapeHatchAndDev(t *testing.T) {
	cfg := secureBase()
	cfg.GoogleClientID = "id"
	if err := cfg.Validate(false); err != nil {
		t.Errorf("Validate rejected * outside production: %v", err)
	}
	cfg.AllowInsecureDefaults = true
	if err := cfg.Validate(true); err != nil {
		t.Errorf("Validate ignored ALLOW_INSECURE_DEFAULTS: %v", err)
	}
}
