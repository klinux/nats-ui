package handler

import (
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"nats-ui-backend/internal/audit"
	"nats-ui-backend/internal/config"
	"nats-ui-backend/internal/middleware"
)

var oauth2HTTPClient = &http.Client{Timeout: 10 * time.Second}

type OAuth2Provider struct {
	Name         string `json:"name"`
	ClientID     string `json:"clientId"`
	ClientSecret string `json:"-"`
	AuthURL      string `json:"authUrl"`
	TokenURL     string `json:"tokenUrl"`
	UserInfoURL  string `json:"userInfoUrl"`
	Scopes       string `json:"scopes"`
	EmailField   string `json:"-"` // field name in userinfo response

	// VerifiedField names the userinfo claim that vouches for the email.
	VerifiedField string `json:"-"`
	// EmailsURL is GitHub's verified-address list; GitHub only.
	EmailsURL string `json:"-"`
	// TrustUnverifiedEmail accepts a userinfo document with no VerifiedField
	// claim at all (OIDC_TRUST_UNVERIFIED_EMAIL).
	TrustUnverifiedEmail bool `json:"-"`
}

type OAuth2Handler struct {
	cfg       *config.Config
	auth      *middleware.AuthMiddleware
	providers map[string]*OAuth2Provider
	states    *stateStore
}

func NewOAuth2Handler(cfg *config.Config, auth *middleware.AuthMiddleware) *OAuth2Handler {
	h := &OAuth2Handler{
		cfg:       cfg,
		auth:      auth,
		providers: make(map[string]*OAuth2Provider),
		states:    newStateStore(oauth2StateTTL, oauth2StateCapacity),
	}
	h.loadProviders()
	return h
}

func (h *OAuth2Handler) loadProviders() {
	if id := h.cfg.GoogleClientID; id != "" {
		h.providers["google"] = &OAuth2Provider{
			Name:         "google",
			ClientID:     id,
			ClientSecret: h.cfg.GoogleClientSecret,
			AuthURL:      "https://accounts.google.com/o/oauth2/v2/auth",
			TokenURL:     "https://oauth2.googleapis.com/token",
			UserInfoURL:  "https://www.googleapis.com/oauth2/v2/userinfo",
			Scopes:       "openid email profile",
			EmailField:   "email",
			// The v2 userinfo endpoint names the claim differently from OIDC.
			VerifiedField: "verified_email",
		}
	}
	if id := h.cfg.GitHubClientID; id != "" {
		h.providers["github"] = &OAuth2Provider{
			Name:         "github",
			ClientID:     id,
			ClientSecret: h.cfg.GitHubClientSecret,
			AuthURL:      "https://github.com/login/oauth/authorize",
			TokenURL:     "https://github.com/login/oauth/access_token",
			UserInfoURL:  "https://api.github.com/user",
			Scopes:       "read:user user:email",
			EmailField:   "email",
			EmailsURL:    "https://api.github.com/user/emails",
		}
	}
	if id := h.cfg.KeycloakClientID; id != "" && h.cfg.KeycloakURL != "" {
		base := strings.TrimRight(h.cfg.KeycloakURL, "/") +
			"/realms/" + h.cfg.KeycloakRealm + "/protocol/openid-connect"
		h.providers["keycloak"] = &OAuth2Provider{
			Name:          "keycloak",
			ClientID:      id,
			ClientSecret:  h.cfg.KeycloakClientSecret,
			AuthURL:       base + "/auth",
			TokenURL:      base + "/token",
			UserInfoURL:   base + "/userinfo",
			Scopes:        "openid email profile",
			EmailField:    "email",
			VerifiedField: "email_verified",
		}
	}
	if id := h.cfg.OIDCClientID; id != "" && h.cfg.OIDCIssuerURL != "" {
		p := &OAuth2Provider{
			Name:         h.cfg.OIDCName,
			ClientID:     id,
			ClientSecret: h.cfg.OIDCClientSecret,
			Scopes:       h.cfg.OIDCScopes,
			EmailField:   "email",

			VerifiedField:        "email_verified",
			TrustUnverifiedEmail: h.cfg.OIDCTrustUnverifiedEmail,
		}
		if err := discoverOIDC(h.cfg.OIDCIssuerURL, p); err != nil {
			log.Printf("warning: OIDC discovery failed for %s: %v", h.cfg.OIDCIssuerURL, err)
		} else {
			h.providers["oidc"] = p
		}
	}
}

// discoverOIDC fetches the OpenID Connect discovery document and populates provider URLs.
func discoverOIDC(issuerURL string, p *OAuth2Provider) error {
	discoveryURL := strings.TrimRight(issuerURL, "/") + "/.well-known/openid-configuration"
	resp, err := oauth2HTTPClient.Get(discoveryURL)
	if err != nil {
		return fmt.Errorf("fetch discovery: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("discovery returned status %d", resp.StatusCode)
	}

	var doc struct {
		AuthorizationEndpoint string `json:"authorization_endpoint"`
		TokenEndpoint         string `json:"token_endpoint"`
		UserinfoEndpoint      string `json:"userinfo_endpoint"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&doc); err != nil {
		return fmt.Errorf("decode discovery: %w", err)
	}

	if doc.AuthorizationEndpoint == "" || doc.TokenEndpoint == "" {
		return fmt.Errorf("discovery document missing required endpoints")
	}

	p.AuthURL = doc.AuthorizationEndpoint
	p.TokenURL = doc.TokenEndpoint
	p.UserInfoURL = doc.UserinfoEndpoint
	return nil
}

// ListProviders returns enabled OAuth2 providers (without secrets).
func (h *OAuth2Handler) ListProviders(c *gin.Context) {
	var providers []map[string]string
	for name, p := range h.providers {
		providers = append(providers, map[string]string{
			"name":     name,
			"clientId": p.ClientID,
		})
	}
	if providers == nil {
		providers = []map[string]string{}
	}
	c.JSON(http.StatusOK, providers)
}

// Authorize redirects to the OAuth2 provider.
func (h *OAuth2Handler) Authorize(c *gin.Context) {
	provider := c.Param("provider")
	p, ok := h.providers[provider]
	if !ok {
		c.JSON(http.StatusNotFound, gin.H{"error": "unknown provider"})
		return
	}

	state, err := h.states.issue()
	if err != nil {
		log.Printf("oauth2: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to start authorization"})
		return
	}

	redirectURI := h.cfg.BaseURL + "/api/auth/oauth2/" + provider + "/callback"

	authURL := fmt.Sprintf("%s?client_id=%s&redirect_uri=%s&response_type=code&scope=%s&state=%s",
		p.AuthURL,
		url.QueryEscape(p.ClientID),
		url.QueryEscape(redirectURI),
		url.QueryEscape(p.Scopes),
		url.QueryEscape(state),
	)

	c.Redirect(http.StatusTemporaryRedirect, authURL)
}

// Callback handles the OAuth2 callback.
func (h *OAuth2Handler) Callback(c *gin.Context) {
	// A sign-in is a GET, so it is marked for the audit log by hand.
	audit.Mark(c)
	provider := c.Param("provider")
	p, ok := h.providers[provider]
	if !ok {
		c.JSON(http.StatusNotFound, gin.H{"error": "unknown provider"})
		return
	}

	if !h.states.consume(c.Query("state")) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid or expired state"})
		return
	}

	code := c.Query("code")
	if code == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "missing code"})
		return
	}

	redirectURI := h.cfg.BaseURL + "/api/auth/oauth2/" + provider + "/callback"

	// Exchange code for token
	accessToken, err := exchangeCode(p, code, redirectURI)
	if err != nil {
		log.Printf("oauth2: %s token exchange failed: %v", provider, err)
		c.JSON(http.StatusBadGateway, gin.H{"error": "token exchange failed"})
		return
	}

	// Get user info
	email, err := getUserEmail(p, accessToken)
	if err != nil {
		log.Printf("oauth2: %s user lookup failed: %v", provider, err)
		if errors.Is(err, errNoVerifiedEmail) {
			c.JSON(http.StatusForbidden, gin.H{"error": "your account has no verified email address"})
			return
		}
		c.JSON(http.StatusBadGateway, gin.H{"error": "failed to get user info"})
		return
	}

	audit.SetUser(c, email)

	// Check if user is allowed
	role, allowed := h.cfg.OAuth2Role(email)
	if !allowed {
		log.Printf("oauth2: %s login refused for %q: not in ALLOWED_OAUTH2_USERS or VIEWER_OAUTH2_USERS", provider, email)
		c.JSON(http.StatusForbidden, gin.H{"error": "user not authorized"})
		return
	}

	// Generate JWT
	token, err := h.auth.GenerateSessionToken(email, role)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to generate token"})
		return
	}

	// Hand the token to the frontend in the URL fragment, not the query
	// string: fragments are never sent to a server, so the JWT stays out of
	// proxy access logs and Referer headers.
	c.Redirect(http.StatusTemporaryRedirect, "/#token="+url.QueryEscape(token))
}
