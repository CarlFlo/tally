package api

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/CarlFlo/tally/internal/metadata"
	"github.com/CarlFlo/tally/internal/providers"
	"github.com/CarlFlo/tally/internal/settings"
)

const artworkSettingsPath = "/api/settings/artwork"

func TestArtworkCredentialsArePrivateAndRevisioned(t *testing.T) {
	s, h, _ := testServer(t, "local")
	if _, err := s.DB.Exec("INSERT INTO profiles(id,display_name,avatar,created_at) VALUES('other','Other','mint',1)"); err != nil {
		t.Fatal(err)
	}
	admin := &http.Cookie{Name: "tally_profile", Value: "profile-admin"}
	member := &http.Cookie{Name: "tally_profile", Value: "other"}
	expect(t, request(t, h, "POST", artworkSettingsPath+"/test", nil, member), 403)
	for _, method := range []string{"GET", "PUT"} {
		expect(t, request(t, h, method, artworkSettingsPath, nil, member), 403)
	}
	put := func(revision int, keys settings.Artwork, clear map[string]bool, want int) {
		t.Helper()
		w := request(t, h, "PUT", artworkSettingsPath, map[string]any{"revision": revision, "data": keys, "clear_secrets": clear}, admin)
		expect(t, w, want)
		if strings.Contains(w.Body.String(), "private") {
			t.Fatal("write leaked a credential")
		}
	}
	keys := settings.Artwork{TMDB: "private-token", Fanart: "private-key"}
	put(1, keys, nil, 200)
	put(1, settings.Artwork{}, nil, 409)
	put(2, settings.Artwork{TMDB: "private\nheader"}, nil, 400)
	put(2, settings.Artwork{}, map[string]bool{"unknown": true}, 400)
	for _, path := range []string{artworkSettingsPath, "/api/bootstrap", "/api/settings"} {
		w := request(t, h, "GET", path, nil, admin)
		expect(t, w, 200)
		if strings.Contains(w.Body.String(), "private") {
			t.Fatalf("%s leaked a credential", path)
		}
		if path == artworkSettingsPath && (!strings.Contains(w.Body.String(), `"tmdb":true`) || !strings.Contains(w.Body.String(), `"fanart":true`)) {
			t.Fatal("missing configured flags")
		}
	}
	put(2, settings.Artwork{}, map[string]bool{"tmdb": true}, 200)
	var saved settings.Artwork
	if _, err := s.settingsStore().Load(t.Context(), "artwork", &saved); err != nil || saved.Fanart != keys.Fanart || saved.TMDB != "" {
		t.Fatal("clearing a credential should preserve the other provider")
	}
}

func TestArtworkCredentialChecksAreFreshAndPrivate(t *testing.T) {
	s, h, _ := testServer(t, "disabled")
	saved := settings.Artwork{TMDB: "saved-token", Fanart: "saved-key"}
	rev, err := s.settingsStore().Save(t.Context(), "artwork", saved, 1)
	if err != nil {
		t.Fatal(err)
	}
	calls := 0
	s.Metadata.Artwork.Control = artworkRequester(func(ctx context.Context, r providers.Request) (providers.Response, error) {
		calls++
		if _, ok := ctx.Deadline(); !ok || r.TTL != 0 || r.Coalesce || !r.NoRetry || r.MaxBytes == 0 || len(r.Header) != 1 {
			t.Fatal("credential check must be bounded and uncached")
		}
		switch r.URL {
		case "https://api.themoviedb.org/3/authentication":
			switch r.Header.Get("Authorization") {
			case "Bearer saved-token":
				return providers.Response{Status: 200, Body: []byte(`{"success":true}`)}, nil
			case "Bearer draft":
				return providers.Response{}, providers.HTTPError{Provider: "tmdb", Status: 401}
			case "Bearer timeout":
				return providers.Response{}, errors.New("private upstream error")
			}
		case "https://webservice.fanart.tv/v3.2/tv/81189?source=tvdb":
			if r.Header.Get("Api-Key") == "saved-key" {
				return providers.Response{Status: 200, Body: []byte(`{"thetvdb_id":"81189"}`)}, nil
			}
		}
		t.Fatal("incorrect credential routing")
		return providers.Response{}, nil
	})
	for _, tc := range []struct{ source, key, status string }{
		{"tmdb", "", "valid"}, {"tmdb", "draft", "rejected"}, {"tmdb", "timeout", "unavailable"}, {"fanart", "", "valid"},
	} {
		w := request(t, h, "POST", artworkSettingsPath+"/test", map[string]string{"provider": tc.source, "credential": tc.key})
		expect(t, w, 200)
		if strings.TrimSpace(w.Body.String()) != `{"status":"`+tc.status+`"}` {
			t.Fatalf("unexpected result %s", w.Body)
		}
	}
	expect(t, request(t, h, "POST", artworkSettingsPath+"/test", map[string]string{"provider": "unknown", "credential": "draft"}), 400)
	var after settings.Artwork
	if n, err := s.settingsStore().Load(t.Context(), "artwork", &after); err != nil || rev != n || saved != after || calls != 4 {
		t.Fatal("test changed credentials or reused results")
	}
}

func TestArtworkProvidersRotateAndFallBackOnDemand(t *testing.T) {
	s, h, _ := testServer(t, "disabled")
	_, err := s.DB.Exec(`
		INSERT INTO shows(id,name) VALUES('one','First');
		INSERT INTO external_ids VALUES('tvmaze','show','7','one'),('thetvdb','show','81189','one');
		INSERT INTO profile_shows(profile_id,show_id,added_at) VALUES('profile-admin','one',1);`)
	if err != nil {
		t.Fatal(err)
	}
	keys := settings.Artwork{TMDB: "read-token", Fanart: "project-key"}
	if _, err := s.settingsStore().Save(t.Context(), "artwork", keys, 1); err != nil {
		t.Fatal(err)
	}
	const fanPoster = "https://assets.fanart.tv/fanart/tv/81189/tvposter/test.jpg"
	const tmdbPoster = "https://image.tmdb.org/t/p/w500/title.jpg"
	var offline string
	var calls []string
	wantEntity := artworkEntity("First")
	s.Metadata.Artwork.Control = artworkRequester(func(ctx context.Context, req providers.Request) (providers.Response, error) {
		calls = append(calls, req.Provider)
		wantTrigger := "image_cache"
		if strings.Contains(req.URL, "/find/") {
			wantTrigger = "artwork_match"
		}
		if _, ok := ctx.Deadline(); !ok || req.TTL < 24*time.Hour || req.Trigger != wantTrigger || !req.NoRetry || req.MaxBytes == 0 {
			t.Error("unbounded artwork request")
		}
		if req.Entity != wantEntity {
			t.Errorf("artwork request entity = %q, want %q", req.Entity, wantEntity)
		}
		if req.Provider == "tmdb" {
			if req.Header.Get("Authorization") != "Bearer read-token" || req.Header.Get("Api-Key") != "" {
				t.Error("wrong TMDB authentication")
			}
		} else if req.Provider != "fanart" || req.Header.Get("Api-Key") != "project-key" || req.Header.Get("Authorization") != "" {
			t.Error("wrong Fanart authentication")
		}
		if offline == req.Provider || offline == "both" {
			return providers.Response{}, errors.New("offline")
		}
		var data string
		switch req.URL {
		case "https://api.themoviedb.org/3/find/81189?external_source=tvdb_id", "https://api.themoviedb.org/3/find/tt0903747?external_source=imdb_id":
			data = `{"movie_results":[{"id":99}],"tv_results":[{"id":1396,"poster_path":"/title.jpg"}]}`
		case "https://api.themoviedb.org/3/tv/1396/images":
			data = `{"backdrops":[{"file_path":"/title.jpg","width":3840,"height":2160,"iso_639_1":"en"},{"file_path":"/landscape.jpg","width":3840,"height":2160,"iso_639_1":null}]}`
		case "https://webservice.fanart.tv/v3.2/tv/81189?source=tvdb":
			data = `{"thetvdb_id":"81189","showbackground":[{"url":"https://assets.fanart.tv/fanart/tv/81189/showbackground/second.jpg","width":"1920","height":"1080"}],"tvposter":[{"url":"` + fanPoster + `","width":1000,"height":1426}]}`
		default:
			t.Error("unexpected provider URL")
		}
		return providers.Response{Body: []byte(data)}, nil
	})
	mazeCalls := 0
	s.Metadata.Provider = &metadata.TVMaze{Control: artworkRequester(func(context.Context, providers.Request) (providers.Response, error) {
		mazeCalls++
		return providers.Response{Body: []byte(`[{"type":"background","resolutions":{"original":{"url":"https://static.tvmaze.com/uploads/images/last.jpg","width":1920,"height":1080}}}]`)}, nil
	})}
	for _, tc := range []struct{ offline, start, want string }{
		{"", "0", "landscape.jpg"}, {"", "1", "second.jpg"}, {"tmdb", "0", "second.jpg"}, {"fanart", "0", "landscape.jpg"}, {"both", "0", "last.jpg"},
	} {
		offline = tc.offline
		calls = nil
		w := request(t, h, "GET", backdropPath+"?start="+tc.start, nil)
		expect(t, w, 200)
		var result backdropResult
		if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil || result.Artwork == nil || !strings.HasSuffix(result.Artwork.URL, tc.want) {
			t.Fatalf("offline %q, want %s, got %s", offline, tc.want, w.Body)
		}
		if offline == "" {
			wantCalls, fallback := "tmdb,tmdb", "fanart"
			if tc.start == "1" {
				wantCalls, fallback = "fanart", "tmdb"
			}
			if strings.Join(calls, ",") != wantCalls || result.Fallback != fallback {
				t.Fatalf("unexpected lookups %v or fallback %q", calls, result.Fallback)
			}
			calls = nil
			w = request(t, h, "GET", backdropPath+"?start="+tc.start+"&fallback="+fallback, nil)
			expect(t, w, 200)
			var retry backdropResult
			if err := json.Unmarshal(w.Body.Bytes(), &retry); err != nil || retry.Artwork == nil || retry.Fallback != "" ||
				retry.Next != result.Next || imageProvider(result.Artwork.URL) == imageProvider(retry.Artwork.URL) ||
				s.artworkTitle("profile-admin", "image "+retry.Artwork.URL, retry.Artwork.Context) != "First" {
				t.Fatalf("incorrect alternate: %s", w.Body)
			}
			for _, provider := range calls {
				if provider != fallback {
					t.Fatalf("retried failed provider: %v", calls)
				}
			}
		}
		if s.artworkTitle("profile-admin", "image "+result.Artwork.URL, result.Artwork.Context) != "First" {
			t.Fatal("backdrop lost its show title")
		}
	}
	if mazeCalls != 1 {
		t.Fatalf("TVmaze called %d times", mazeCalls)
	}
	// Prime the private file cache so no test connects to a real CDN.
	dir := filepath.Join(s.Config.DataDir, "cache", "images")
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	for _, url := range []string{fanPoster, tmdbPoster} {
		if err := os.WriteFile(filepath.Join(dir, fmt.Sprintf("%x", sha256.Sum256([]byte(url)))), []byte(url), 0600); err != nil {
			t.Fatal(err)
		}
	}
	discoveryToken := s.artworkContext("profile-admin", artworkPosterTarget(metadata.ShowIDs{IMDB: "tt0903747"}), "Discovered Show")
	for _, tc := range []struct{ offline, query, want, entity string }{
		{"", "show=one", tmdbPoster, artworkEntity("First")},
		{"tmdb", "show=one", fanPoster, artworkEntity("First")},
		{"", "imdb=tt0903747&artwork_context=" + discoveryToken, tmdbPoster, artworkEntity("Discovered Show")},
		{"", "imdb=tt0903747&artwork_context=forged", tmdbPoster, "tt0903747"},
	} {
		offline = tc.offline
		wantEntity = tc.entity
		w := request(t, h, "GET", "/api/images/poster?"+tc.query, nil)
		expect(t, w, 200)
		if w.Body.String() != tc.want {
			t.Fatalf("wrong poster: %s", w.Body)
		}
	}
	expect(t, request(t, h, "GET", "/api/images/poster?show=other&tvdb=81189", nil), 404)
	expect(t, request(t, h, "GET", "/api/images/poster?tvdb=../other", nil), 404)
}

func TestArtworkCDNRestrictions(t *testing.T) {
	for _, raw := range []string{
		"https://image.tmdb.org/t/p/original/../a.jpg",
		"https://image.tmdb.org/t/p/original/a.jpg?key=leak",
		"https://image.tmdb.org.evil.example/t/p/original/a.jpg",
		"http://assets.fanart.tv/fanart/tv/1/tvposter/x.jpg",
		"https://assets.fanart.tv/fanart/tv/1/tvposter/x.svg",
		"https://user@assets.fanart.tv/fanart/tv/1/tvposter/a.jpg",
		"https://assets.fanart.tv/fanart/tv/1/showbackground/%2e%2e/test.jpg",
	} {
		if imageProvider(raw) != "" {
			t.Errorf("accepted %q", raw)
		}
	}
}
