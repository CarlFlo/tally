package api

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestArtworkCacheScopeAndClear(t *testing.T) {
	s, h, _ := testServer(t, "local")
	const path = "/api/settings/artwork/cache"
	admin := &http.Cookie{Name: "tally_profile", Value: "profile-admin"}
	member := &http.Cookie{Name: "tally_profile", Value: "other"}
	if _, err := s.DB.Exec("INSERT INTO profiles(id,display_name,avatar,created_at) VALUES('other','Other','mint',1)"); err != nil {
		t.Fatal(err)
	}
	read := func(method string) artworkUsage {
		t.Helper()
		w := request(t, h, method, path, nil, admin)
		expect(t, w, 200)
		var usage artworkUsage
		if err := json.Unmarshal(w.Body.Bytes(), &usage); err != nil {
			t.Fatal(err)
		}
		return usage
	}
	if read("GET") != (artworkUsage{}) {
		t.Fatal("expected empty cache")
	}
	dir := filepath.Join(s.Config.DataDir, "cache", "images")
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	hash := strings.Repeat("a", 64)
	for name, body := range map[string]string{hash: "old", "poster-" + hash: "poster", "backdrop-" + hash: "scene", "active.tmp": "pending", "poster-invalid": "unknown"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0600); err != nil {
			t.Fatal(err)
		}
	}
	for _, method := range []string{"GET", "DELETE"} {
		expect(t, request(t, h, method, path, nil, member), 403)
		expect(t, request(t, h, method, path, nil), 401)
	}
	want := artworkUsage{Legacy: cacheUsage{1, 3}, Posters: cacheUsage{1, 6}, Backdrops: cacheUsage{1, 5}}
	if got := read("GET"); got != want {
		t.Fatalf("got %+v", got)
	}
	if read("DELETE") != (artworkUsage{}) || read("GET") != (artworkUsage{}) {
		t.Fatal("cache not cleared")
	}
	for _, name := range []string{"active.tmp", "poster-invalid"} {
		if _, err := os.Stat(filepath.Join(dir, name)); err != nil {
			t.Fatal(err)
		}
	}
}
