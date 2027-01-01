package handler

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
)

// exchangeCode exchanges an authorization code for an access token.
func exchangeCode(p *OAuth2Provider, code, redirectURI string) (string, error) {
	data := url.Values{
		"client_id":     {p.ClientID},
		"client_secret": {p.ClientSecret},
		"code":          {code},
		"redirect_uri":  {redirectURI},
		"grant_type":    {"authorization_code"},
	}

	req, err := http.NewRequest("POST", p.TokenURL, strings.NewReader(data.Encode()))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")

	resp, err := oauth2HTTPClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, maxProviderResponse))
	if err != nil {
		return "", fmt.Errorf("read token response: %w", err)
	}

	var result map[string]any
	if err := json.Unmarshal(body, &result); err != nil {
		return "", fmt.Errorf("parse token response: %w", err)
	}

	token, ok := result["access_token"].(string)
	if !ok {
		return "", fmt.Errorf("no access_token in token response (HTTP %d)", resp.StatusCode)
	}
	return token, nil
}

// getUserEmail returns the user's verified email address.
//
// Only a verified address may reach the ALLOWED_OAUTH2_USERS check: anyone can
// type someone else's address into their own account, so an unverified one
// proves nothing about who is logging in.
func getUserEmail(p *OAuth2Provider, accessToken string) (string, error) {
	// GitHub's profile email is not promised to be verified; the emails API
	// says so explicitly, so it is the only source used.
	if p.Name == "github" {
		var emails []githubEmail
		if err := getJSON(p.EmailsURL, accessToken, &emails); err != nil {
			return "", fmt.Errorf("github emails: %w", err)
		}
		return pickGitHubEmail(emails)
	}

	var info map[string]any
	if err := getJSON(p.UserInfoURL, accessToken, &info); err != nil {
		return "", fmt.Errorf("userinfo: %w", err)
	}
	return verifiedEmail(p, info)
}

// getJSON fetches url with a bearer token and decodes the JSON body into v.
func getJSON(url, accessToken string, v any) error {
	req, err := http.NewRequest(http.MethodGet, url, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)
	req.Header.Set("Accept", "application/json")

	resp, err := oauth2HTTPClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxProviderResponse))
	if err != nil {
		return fmt.Errorf("read response: %w", err)
	}
	if err := json.Unmarshal(body, v); err != nil {
		return fmt.Errorf("parse response: %w", err)
	}
	return nil
}
