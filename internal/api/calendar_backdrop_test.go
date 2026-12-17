package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/CarlFlo/tally/internal/metadata"
	"github.com/CarlFlo/tally/internal/providers"
)

type artworkRequester func(context.Context, providers.Request) (providers.Response, error)

func (fn artworkRequester) Do(ctx context.Context, req providers.Request) (providers.Response, error) {
	return fn(ctx, req)
}

const backdropPath = "/api/calendar/backdrop"

func TestCalendarBackdropDefaultsOnAndProfileScoped(t *testing.T) {
	s, h, _ := testServer(t, "local")
	_, err := s.DB.Exec(`
		INSERT INTO profiles(id,display_name,avatar,created_at) VALUES('other','Other','mint',1);
		INSERT INTO shows(id,name) VALUES('one','First'),('two','Other');
		INSERT INTO external_ids VALUES('tvmaze','show','7','one'),('tvmaze','show','8','two');
		INSERT INTO profile_shows(profile_id,show_id,added_at) VALUES('profile-admin','one',1),('other','two',1);`)
	if err != nil {
		t.Fatal(err)
	}
	calls := 0
	s.Metadata.Provider = &metadata.TVMaze{Control: artworkRequester(func(ctx context.Context, req providers.Request) (providers.Response, error) {
		calls++
		if req.URL != "https://api.tvmaze.com/shows/7/images" || req.Provider != "tvmaze" ||
			req.Entity != "7" || req.Trigger != "image_cache" || req.TTL < 24*time.Hour {
			t.Fatalf("unexpected artwork request: %+v", req)
		}
		if _, ok := ctx.Deadline(); !ok {
			t.Fatal("artwork request needs a deadline")
		}
		return providers.Response{Body: []byte(`[
			{"type":"poster","resolutions":{"original":{"url":"https://static.tvmaze.com/uploads/images/poster.jpg","width":3840,"height":2160}}},
			{"type":"background","resolutions":{"medium":{"url":"https://static.tvmaze.com/uploads/images/small.jpg","width":3840,"height":2160}}},
			{"type":"background","resolutions":{"original":{"url":"https://static.tvmaze.com/uploads/images/hd.jpg","width":1920,"height":1080}}},
			{"type":"background","resolutions":{"original":{"url":"https://static.tvmaze.com/uploads/images/best.jpg","width":2560,"height":1440}}}
		]`)}, nil
	})}
	admin := &http.Cookie{Name: "tally_profile", Value: "profile-admin"}
	other := &http.Cookie{Name: "tally_profile", Value: "other"}
	get := func(cookie *http.Cookie) *backdropImage {
		t.Helper()
		w := request(t, h, "GET", backdropPath, nil, cookie)
		expect(t, w, http.StatusOK)
		var art backdropResult
		if err := json.Unmarshal(w.Body.Bytes(), &art); err != nil {
			t.Fatal(err)
		}
		return art.Artwork
	}
	set := func(value any, status int) {
		t.Helper()
		expect(t, request(t, h, "PATCH", "/api/preferences", map[string]any{"calendar_backdrop": value}, admin), status)
	}
	expect(t, request(t, h, "GET", backdropPath, nil), http.StatusUnauthorized)
	set("true", http.StatusBadRequest)
	expect(t, request(t, h, "GET", backdropPath+"?start=-1", nil, admin), http.StatusBadRequest)
	if art := get(admin); art == nil || !strings.HasSuffix(art.URL, "/best.jpg") || art.Width != 2560 || calls != 1 {
		t.Fatalf("unexpected default background: %+v (%d lookups)", art, calls)
	} else if s.artworkTitle("profile-admin", "image "+art.URL, art.Context) != "First" {
		t.Fatal("TVmaze backdrop is missing its show title")
	}
	set(false, http.StatusOK)
	if get(admin) != nil || calls != 1 {
		t.Fatal("disabled calendar attempted to load artwork")
	}
	expect(t, request(t, h, "PATCH", "/api/preferences", map[string]any{"calendar_backdrop": false}, other), http.StatusOK)
	set(true, http.StatusOK)
	if get(other) != nil || calls != 1 {
		t.Fatal("preference leaked across profiles")
	}
	w := request(t, h, "GET", backdropPath+"?start=1", nil, admin)
	expect(t, w, http.StatusOK)
	var result backdropResult
	if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil || result.Next != 2 || result.Artwork == nil || !strings.HasSuffix(result.Artwork.URL, "/hd.jpg") {
		t.Fatalf("single-show library did not rotate: %s", w.Body)
	}
	if _, err := s.DB.Exec("DELETE FROM profile_shows WHERE profile_id='profile-admin'"); err != nil {
		t.Fatal(err)
	}
	if get(admin) != nil || calls != 2 {
		t.Fatal("unfollowed show supplied artwork")
	}
	set(false, http.StatusOK)
}

func TestCalendarBackdropRejectsUnsuitableImages(t *testing.T) {
	const url = "https://static.tvmaze.com/uploads/images/original_untouched/1/1.jpg"
	for _, art := range []metadata.Artwork{
		{URL: url, Width: 1280, Height: 720},
		{URL: url, Width: 1920, Height: 1000},
		{URL: url, Width: 2000, Height: 3000},
		{URL: url, Width: 2000, Height: 2000},
		{URL: url, Width: 4000, Height: 1080},
		{URL: url, Width: 7680, Height: 4320},
		{URL: "https://example.com/uploads/images/other.jpg", Width: 1920, Height: 1080},
		{URL: url + "?extra=1", Width: 1920, Height: 1080},
	} {
		if selectBackdrop([]metadata.Artwork{art}, 0) != nil {
			t.Errorf("accepted unsuitable image: %+v", art)
		}
	}
}

func TestCalendarBackdropBoundsMissingAndFailingLookups(t *testing.T) {
	s, h, _ := testServer(t, "disabled")
	_, err := s.DB.Exec(`
		INSERT INTO profile_preferences VALUES('profile-admin','{"calendar_backdrop":true}');
		INSERT INTO shows(id,name) VALUES('1','One'),('2','Two'),('3','Three'),('4','Four');
		INSERT INTO external_ids SELECT 'tvmaze','show',id,id FROM shows;
		INSERT INTO profile_shows(profile_id,show_id,added_at) SELECT 'profile-admin',id,1 FROM shows;`)
	if err != nil {
		t.Fatal(err)
	}
	for _, fail := range []bool{false, true} {
		calls := 0
		s.Metadata.Provider = &metadata.TVMaze{Control: artworkRequester(func(context.Context, providers.Request) (providers.Response, error) {
			calls++
			if fail {
				return providers.Response{}, errors.New("unavailable")
			}
			return providers.Response{Body: []byte("[]")}, nil
		})}
		w := request(t, h, "GET", backdropPath, nil)
		expect(t, w, http.StatusOK)
		var result backdropResult
		if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil || result.Artwork != nil || result.Next != int64(calls) || (fail && calls != 1) || (!fail && calls != 3) {
			t.Fatalf("failure=%t, calls=%d, response=%s", fail, calls, w.Body)
		}
	}
}

func TestCalendarBackdropRotatesPastMissingArtwork(t *testing.T) {
	s, h, _ := testServer(t, "disabled")
	_, err := s.DB.Exec(`
		INSERT INTO shows(id,name) VALUES('1','One'),('2','Two'),('3','Three'),('4','Four'),('5','Five');
		INSERT INTO external_ids SELECT 'tvmaze','show',id,id FROM shows;
		INSERT INTO profile_shows(profile_id,show_id,added_at) SELECT 'profile-admin',id,1 FROM shows;`)
	if err != nil {
		t.Fatal(err)
	}
	s.Metadata.Provider = &metadata.TVMaze{Control: artworkRequester(func(_ context.Context, req providers.Request) (providers.Response, error) {
		if req.Entity != "4" && req.Entity != "5" {
			return providers.Response{Body: []byte("[]")}, nil
		}
		return providers.Response{Body: fmt.Appendf(nil, `[{"type":"background","resolutions":{"original":{"url":"https://static.tvmaze.com/uploads/images/%s.jpg","width":1920,"height":1080}}}]`, req.Entity)}, nil
	})}
	var start int64
	for _, want := range []string{"", "4", "5", "", "4"} {
		w := request(t, h, "GET", fmt.Sprintf("%s?start=%d", backdropPath, start), nil)
		expect(t, w, http.StatusOK)
		var result backdropResult
		if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
			t.Fatal(err)
		}
		if want == "" && result.Artwork != nil || want != "" && (result.Artwork == nil || !strings.HasSuffix(result.Artwork.URL, "/"+want+".jpg")) {
			t.Fatalf("offset %d: wanted show %q, got %s", start, want, w.Body)
		}
		start = result.Next
	}
}
