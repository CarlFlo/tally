package api

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/CarlFlo/tally/internal/providers"
	"github.com/CarlFlo/tally/internal/settings"
)

// Keep real coordinator caching and statistics while routing all calls locally.
type localArtwork struct {
	*providers.Coordinator
	base string
}

func (a localArtwork) local(r providers.Request) providers.Request {
	r.URL = a.base + "/" + strings.TrimPrefix(r.URL, "https://")
	return r
}

func (a localArtwork) Do(ctx context.Context, r providers.Request) (providers.Response, error) {
	return a.Coordinator.Do(ctx, a.local(r))
}

func (a localArtwork) CachedArtwork(ctx context.Context, match providers.Request) []byte {
	return a.Coordinator.CachedArtwork(ctx, a.local(match))
}

func (a localArtwork) LinkArtwork(ctx context.Context, match, listing providers.Request, body []byte) {
	a.Coordinator.LinkArtwork(ctx, a.local(match), a.local(listing), body)
}

func TestCalendarRotatesProvidersAndReusesResolvedListings(t *testing.T) {
	s, h, _ := testServer(t, "disabled")
	_, err := s.DB.Exec(`
		INSERT INTO shows(id,name) VALUES('a','Alpha'),('b','Beta');
		INSERT INTO external_ids VALUES('thetvdb','show','11','a'),('thetvdb','show','22','b');
		INSERT INTO profile_shows(profile_id,show_id,added_at) VALUES('profile-admin','a',1),('profile-admin','b',1);`)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.settingsStore().Save(t.Context(), "artwork", settings.Artwork{TMDB: "test", Fanart: "test"}, 1); err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id := "11"
		if strings.Contains(r.URL.Path, "/22") {
			id = "22"
		}
		switch {
		case strings.Contains(r.URL.Path, "/find/"):
			fmt.Fprintf(w, `{"tv_results":[{"id":%s}]}`, id)
		case strings.HasSuffix(r.URL.Path, "/images"):
			fmt.Fprintf(w, `{"backdrops":[{"file_path":"/tmdb%s.jpg","width":1920,"height":1080}]}`, id)
		default:
			fmt.Fprintf(w, `{"thetvdb_id":"%[1]s","showbackground":[{"url":"https://assets.fanart.tv/fanart/tv/%[1]s/showbackground/fan%[1]s.jpg","width":1920,"height":1080}]}`, id)
		}
	}))
	defer server.Close()
	s.Metadata.Artwork.Control = localArtwork{s.Control, server.URL}
	var next int64
	for i, want := range []string{"tmdb11", "fan22", "fan11", "tmdb22", "tmdb11"} {
		resp := request(t, h, "GET", fmt.Sprintf("%s?start=%d", backdropPath, next), nil)
		expect(t, resp, http.StatusOK)
		var result backdropResult
		if err := json.Unmarshal(resp.Body.Bytes(), &result); err != nil || result.Artwork == nil || !strings.HasSuffix(result.Artwork.URL, want+".jpg") {
			t.Fatalf("visit %d: want %s, got %s", i, want, resp.Body)
		}
		next = result.Next
	}
	rows, err := s.DB.Rows(t.Context(), recentProviderRequests(""), 20)
	if err != nil || len(rows) != 7 || rows[0]["reason"] != "fresh cache" ||
		rows[0]["trigger"] != "image_cache" || rows[0]["show_name"] != "Alpha" ||
		rows[6]["trigger"] != "artwork_match" || rows[6]["show_name"] != "Alpha" {
		t.Fatalf("expected six cold operations and one cached listing: %v %v", rows, err)
	}
}
