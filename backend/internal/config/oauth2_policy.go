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

// Roles a session can carry.
const (
	// RoleAdmin may do everything the UI offers.
	RoleAdmin = "admin"
	// RoleViewer may look at everything and change nothing.
	RoleViewer = "viewer"
)

// IsAllowedOAuth2User reports whether an OAuth2 login may proceed, in any role.
func (c *Config) IsAllowedOAuth2User(email string) bool {
	_, ok := c.OAuth2Role(email)
	return ok
}

// OAuth2Role picks the role of an OAuth2 user. ALLOWED_OAUTH2_USERS grants
// admin and wins over VIEWER_OAUTH2_USERS, so a whole domain can be read-only
// while a few of its people administer. Someone in neither list is refused.
func (c *Config) OAuth2Role(email string) (string, bool) {
	switch {
	case matchesUserList(c.AllowedOAuth2Users, email):
		return RoleAdmin, true
	case matchesUserList(c.ViewerOAuth2Users, email):
		return RoleViewer, true
	default:
		return "", false
	}
}

// matchesUserList reports whether email is in a comma-separated list of exact
// addresses and "@domain" entries; "*" matches everyone. Matching is
// case-insensitive, and a domain entry matches that domain only, never a
// subdomain or a look-alike.
func matchesUserList(list, email string) bool {
	if strings.TrimSpace(list) == "*" {
		return true
	}

	email = strings.ToLower(strings.TrimSpace(email))
	at := strings.LastIndex(email, "@")
	if at <= 0 || at == len(email)-1 {
		return false
	}
	domain := email[at:] // includes the "@"

	for _, entry := range strings.Split(list, ",") {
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
