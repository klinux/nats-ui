package handler

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestVerifiedEmailFromUserInfo(t *testing.T) {
	oidc := &OAuth2Provider{Name: "oidc", EmailField: "email", VerifiedField: "email_verified"}
	google := &OAuth2Provider{Name: "google", EmailField: "email", VerifiedField: "verified_email"}
	trusting := &OAuth2Provider{Name: "oidc", EmailField: "email", VerifiedField: "email_verified", TrustUnverifiedEmail: true}

	tests := []struct {
		name    string
		p       *OAuth2Provider
		info    map[string]any
		want    string
		wantErr bool
	}{
		{"verified bool", oidc, map[string]any{"email": "a@x.io", "email_verified": true}, "a@x.io", false},
		{"verified string", oidc, map[string]any{"email": "a@x.io", "email_verified": "true"}, "a@x.io", false},
		{"google field name", google, map[string]any{"email": "a@x.io", "verified_email": true}, "a@x.io", false},
		{"unverified is rejected", oidc, map[string]any{"email": "a@x.io", "email_verified": false}, "", true},
		{"unverified string is rejected", oidc, map[string]any{"email": "a@x.io", "email_verified": "false"}, "", true},
		{"missing claim is rejected", oidc, map[string]any{"email": "a@x.io"}, "", true},
		{"wrong claim type is rejected", oidc, map[string]any{"email": "a@x.io", "email_verified": 1}, "", true},
		{"missing email", oidc, map[string]any{"email_verified": true}, "", true},
		{"empty email", oidc, map[string]any{"email": "", "email_verified": true}, "", true},
		{"trust flag accepts missing claim", trusting, map[string]any{"email": "a@x.io"}, "a@x.io", false},
		{"trust flag still rejects explicit false", trusting, map[string]any{"email": "a@x.io", "email_verified": false}, "", true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := verifiedEmail(tt.p, tt.info)
			if (err != nil) != tt.wantErr {
				t.Fatalf("err = %v, wantErr %v", err, tt.wantErr)
			}
			if got != tt.want {
				t.Errorf("email = %q, want %q", got, tt.want)
			}
		})
	}
}

func TestPickGitHubEmail(t *testing.T) {
	tests := []struct {
		name    string
		emails  []githubEmail
		want    string
		wantErr bool
	}{
		{"primary verified", []githubEmail{{"b@x.io", false, true}, {"a@x.io", true, true}}, "a@x.io", false},
		{"falls back to another verified", []githubEmail{{"victim@corp.io", true, false}, {"me@x.io", false, true}}, "me@x.io", false},
		// The bypass: an attacker adds someone else's address without verifying it.
		{"never returns an unverified address", []githubEmail{{"victim@corp.io", true, false}}, "", true},
		{"none", nil, "", true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := pickGitHubEmail(tt.emails)
			if (err != nil) != tt.wantErr {
				t.Fatalf("err = %v, wantErr %v", err, tt.wantErr)
			}
			if got != tt.want {
				t.Errorf("email = %q, want %q", got, tt.want)
			}
		})
	}
}

// TestGitHubIgnoresProfileEmail covers the profile field: /user returns a
// public email GitHub does not promise is verified, so the verified list from
// /user/emails is the only source that counts.
func TestGitHubIgnoresProfileEmail(t *testing.T) {
	mux := http.NewServeMux()
	mux.HandleFunc("/user", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(t, w, map[string]any{"email": "victim@corp.io"})
	})
	mux.HandleFunc("/user/emails", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(t, w, []map[string]any{
			{"email": "victim@corp.io", "primary": true, "verified": false},
			{"email": "me@x.io", "primary": false, "verified": true},
		})
	})
	srv := httptest.NewServer(mux)
	defer srv.Close()

	p := &OAuth2Provider{Name: "github", UserInfoURL: srv.URL + "/user", EmailsURL: srv.URL + "/user/emails"}
	got, err := getUserEmail(p, "token")
	if err != nil {
		t.Fatalf("getUserEmail: %v", err)
	}
	if got != "me@x.io" {
		t.Errorf("email = %q, want the verified address me@x.io", got)
	}
}

func TestUserInfoRejectsUnverifiedOverHTTP(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(t, w, map[string]any{"email": "victim@corp.io", "email_verified": false})
	}))
	defer srv.Close()

	p := &OAuth2Provider{Name: "keycloak", UserInfoURL: srv.URL, EmailField: "email", VerifiedField: "email_verified"}
	if email, err := getUserEmail(p, "token"); err == nil {
		t.Errorf("accepted unverified email %q", email)
	}
}

func writeJSON(t *testing.T, w http.ResponseWriter, v any) {
	t.Helper()
	w.Header().Set("Content-Type", "application/json")
	if err := json.NewEncoder(w).Encode(v); err != nil {
		t.Errorf("encode: %v", err)
	}
}
