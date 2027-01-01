package config

import "strings"

// HasOAuth2Provider reports whether any OAuth2 provider is configured well
// enough to be loaded. It mirrors the conditions in handler.loadProviders.
func (c *Config) HasOAuth2Provider() bool {
	return c.GoogleClientID != "" ||
		c.GitHubClientID != "" ||
		(c.KeycloakClientID != "" && c.KeycloakURL != "") ||
		(c.OIDCClientID != "" && c.OIDCIssuerURL != "")
}

// IsAllowedOAuth2User reports whether an OAuth2 login may proceed.
//
// ALLOWED_OAUTH2_USERS is a comma-separated list of exact addresses and
// "@domain" entries; "*" allows everyone. Matching is case-insensitive, and a
// domain entry matches that domain only, never a subdomain or a look-alike.
func (c *Config) IsAllowedOAuth2User(email string) bool {
	if strings.TrimSpace(c.AllowedOAuth2Users) == "*" {
		return true
	}

	email = strings.ToLower(strings.TrimSpace(email))
	at := strings.LastIndex(email, "@")
	if at <= 0 || at == len(email)-1 {
		return false
	}
	domain := email[at:] // includes the "@"

	for _, entry := range strings.Split(c.AllowedOAuth2Users, ",") {
		entry = strings.ToLower(strings.TrimSpace(entry))
		switch {
		case entry == "" || entry == "@":
			continue
		case strings.HasPrefix(entry, "@"):
			if domain == entry {
				return true
			}
		case entry == email:
			return true
		}
	}
	return false
}
