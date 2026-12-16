package api

import (
	"encoding/json"
	"net/http/httptest"
	"testing"

	"github.com/CarlFlo/tally/internal/auth"
	"github.com/CarlFlo/tally/internal/metadata"
)

func TestSearchResultsPreserveOrderAndProfileFollows(t *testing.T) {
	s, _, _ := testServer(t, "disabled")
	_, err := s.DB.Exec(`
		INSERT INTO profiles(id,display_name,avatar,created_at) VALUES('other','Other','mint',1);
		INSERT INTO shows(id,name) VALUES('one','First'),('two','Second');
		INSERT INTO external_ids VALUES('tvmaze','show','1','one'),('tvmaze','show','2','two');
		INSERT INTO profile_shows(profile_id,show_id,added_at) VALUES('profile-admin','one',1),('other','two',1);`)
	if err != nil {
		t.Fatal(err)
	}
	for _, ids := range [][]int{nil, {2, 1, 3, 1}} {
		results := make([]metadata.SearchResult, len(ids))
		for i, id := range ids {
			results[i].Show.ID = id
		}
		rec := httptest.NewRecorder()
		if err := s.writeSearchResults(rec, httptest.NewRequest("GET", "/", nil), auth.Session{Profile: "profile-admin"}, results); err != nil {
			t.Fatal(err)
		}
		var rows []struct {
			Show     metadata.Show
			Followed bool
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &rows); err != nil || rows == nil || len(rows) != len(ids) {
			t.Fatalf("unexpected search response: %s (%v)", rec.Body, err)
		}
		for i, row := range rows {
			if row.Show.ID != ids[i] || row.Followed != (ids[i] == 1) {
				t.Fatalf("unexpected result at %d: %+v", i, row)
			}
		}
	}
}

func BenchmarkSearchResults(b *testing.B) {
	s, _, _ := testServer(b, "disabled")
	_, err := s.DB.Exec(`
		WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<1000)
		INSERT INTO shows(id,name) SELECT i,'Show '||i FROM n;
		INSERT INTO external_ids SELECT 'tvmaze','show',id,id FROM shows;
		INSERT INTO profile_shows(profile_id,show_id,added_at) SELECT 'profile-admin',id,1 FROM shows;`)
	if err != nil {
		b.Fatal(err)
	}
	results := make([]metadata.SearchResult, 10)
	for i := range results {
		results[i].Show.ID = 995 + i
	}
	r := httptest.NewRequest("GET", "/api/shows/search?q=example", nil)
	for b.Loop() {
		if err := s.writeSearchResults(httptest.NewRecorder(), r, auth.Session{Profile: "profile-admin"}, results); err != nil {
			b.Fatal(err)
		}
	}
}
