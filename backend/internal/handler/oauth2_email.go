package handler

import (
	"errors"
	"fmt"
	"strings"
)

// maxProviderResponse caps how much of a provider response is read. Token and
// userinfo documents are a few KiB; this only bounds a misbehaving endpoint.
const maxProviderResponse = 1 << 20 // 1 MiB

var errNoVerifiedEmail = errors.New("no verified email address")

// githubEmail is one entry of GitHub's GET /user/emails.
type githubEmail struct {
	Email    string `json:"email"`
	Primary  bool   `json:"primary"`
	Verified bool   `json:"verified"`
}

// pickGitHubEmail prefers the primary address and never returns an unverified
// one — returning the first entry regardless let anyone claim an address they
// had merely typed into their GitHub account.
func pickGitHubEmail(emails []githubEmail) (string, error) {
	fallback := ""
	for _, e := range emails {
		if !e.Verified || e.Email == "" {
			continue
		}
		if e.Primary {
			return e.Email, nil
		}
		if fallback == "" {
			fallback = e.Email
		}
	}
	if fallback == "" {
		return "", errNoVerifiedEmail
	}
	return fallback, nil
}

// verifiedEmail extracts the email from a userinfo document, refusing it unless
// the provider vouches that it is verified. A missing claim counts as
// unverified unless the provider is configured to trust it.
func verifiedEmail(p *OAuth2Provider, info map[string]any) (string, error) {
	email, _ := info[p.EmailField].(string)
	if email == "" {
		return "", errors.New("no email in userinfo response")
	}

	raw, present := info[p.VerifiedField]
	if !present {
		if p.TrustUnverifiedEmail {
			return email, nil
		}
		return "", fmt.Errorf("%w: userinfo has no %s claim", errNoVerifiedEmail, p.VerifiedField)
	}

	verified, ok := parseBoolClaim(raw)
	if !ok {
		return "", fmt.Errorf("%w: unreadable %s claim", errNoVerifiedEmail, p.VerifiedField)
	}
	if !verified {
		return "", errNoVerifiedEmail
	}
	return email, nil
}

// parseBoolClaim reads a boolean claim; some providers send it as a string.
func parseBoolClaim(v any) (value, ok bool) {
	switch b := v.(type) {
	case bool:
		return b, true
	case string:
		switch strings.ToLower(b) {
		case "true":
			return true, true
		case "false":
			return false, true
		}
	}
	return false, false
}
