package config

import (
	"strings"
	"testing"
)

func TestOAuth2Role(t *testing.T) {
	cfg := Config{AllowedOAuth2Users: "alice@example.com", ViewerOAuth2Users: "@example.com, bob@other.org"}
	tests := []struct {
		email    string
		wantRole string
		wantOK   bool
	}{
		{"alice@example.com", RoleAdmin, true},  // admin list wins over the viewer domain
		{"ALICE@Example.com", RoleAdmin, true},  // case-insensitive
		{"carol@example.com", RoleViewer, true}, // viewer by domain
		{"bob@other.org", RoleViewer, true},     // viewer by address
		{"eve@evil.example.com", "", false},     // a subdomain is not the domain
		{"mallory@elsewhere.net", "", false},    // in neither list
	}
	for _, tt := range tests {
		role, ok := cfg.OAuth2Role(tt.email)
		if role != tt.wantRole || ok != tt.wantOK {
			t.Errorf("OAuth2Role(%q) = %q, %v; want %q, %v", tt.email, role, ok, tt.wantRole, tt.wantOK)
		}
	}
}

func TestOAuth2RoleWithoutViewerListKeepsTodaysBehaviour(t *testing.T) {
	cfg := Config{AllowedOAuth2Users: "*"}
	if role, ok := cfg.OAuth2Role("anyone@anywhere.io"); role != RoleAdmin || !ok {
		t.Fatalf("got %q, %v; want admin, true", role, ok)
	}
}

func TestValidateRejectsOpenViewerListInProduction(t *testing.T) {
	cfg := Config{
		JWTSecret: "a-real-secret", AdminPass: "a-real-password",
		GoogleClientID: "id", AllowedOAuth2Users: "alice@example.com", ViewerOAuth2Users: "*",
	}
	err := cfg.Validate(true)
	if err == nil || !strings.Contains(err.Error(), "VIEWER_OAUTH2_USERS=*") {
		t.Fatalf("Validate = %v, want a refusal naming VIEWER_OAUTH2_USERS=*", err)
	}
}
