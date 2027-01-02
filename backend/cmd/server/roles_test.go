package main

import (
	"encoding/json"
	"net/http"
	"regexp"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

// publicRoutes need no session, so roles do not apply to them.
var publicRoutes = map[string]bool{
	"/api/auth/login": true,
}

// viewerWrites are the non-read routes a viewer may still call.
var viewerWrites = map[string]bool{
	"/api/auth/stream-ticket": true,
}

var pathParam = regexp.MustCompile(`:[a-z]+`)

// Every route that is not a read refuses a viewer, including routes added
// after this test was written: it walks the whole route table.
func TestViewerIsRefusedEveryWrite(t *testing.T) {
	srv, auth, _ := testServer(t)
	viewer, err := auth.GenerateSessionToken("carol@example.com", "viewer")
	if err != nil {
		t.Fatal(err)
	}

	checked := 0
	for _, route := range srv.Config.Handler.(*gin.Engine).Routes() {
		if route.Method == http.MethodGet || publicRoutes[route.Path] || !strings.HasPrefix(route.Path, "/api/") {
			continue
		}
		req, err := http.NewRequest(route.Method, srv.URL+pathParam.ReplaceAllString(route.Path, "x"), strings.NewReader("{}"))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Authorization", "Bearer "+viewer)
		req.Header.Set("Content-Type", "application/json")
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()

		refused := resp.StatusCode == http.StatusForbidden
		if viewerWrites[route.Path] == refused {
			t.Errorf("%s %s: viewer got %d", route.Method, route.Path, resp.StatusCode)
		}
		checked++
	}
	if checked < 20 {
		t.Fatalf("only %d write routes checked; is the route table wired?", checked)
	}
}

func TestMeReportsTheRole(t *testing.T) {
	srv, auth, _ := testServer(t)
	viewer, err := auth.GenerateSessionToken("carol@example.com", "viewer")
	if err != nil {
		t.Fatal(err)
	}
	req, err := http.NewRequest(http.MethodGet, srv.URL+"/api/auth/me", nil)
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Authorization", "Bearer "+viewer)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	var me struct{ Username, Role string }
	if err := json.NewDecoder(resp.Body).Decode(&me); err != nil {
		t.Fatal(err)
	}
	if me.Username != "carol@example.com" || me.Role != "viewer" {
		t.Fatalf("me = %+v, want carol@example.com as viewer", me)
	}
}
