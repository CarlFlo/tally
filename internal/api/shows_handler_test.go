package api

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/CarlFlo/tally/internal/auth"
)

func TestLibraryShowsProgressIsScopedAndIncludesEmptyShows(t *testing.T) {
	s, h, _ := testServer(t, "disabled")
	_, err := s.DB.Exec(`
		INSERT INTO profiles(id,display_name,avatar,created_at) VALUES('other','Other','mint',1);
		INSERT INTO shows(id,name) VALUES('empty','Empty'),('shared','a series'),('private','Private');
		INSERT INTO profile_shows(profile_id,show_id,added_at,favorite) VALUES
			('profile-admin','shared',1,1),('profile-admin','empty',2,0),('other','shared',3,0),('other','private',4,0);
		INSERT INTO episodes(id,show_id,season,number,name,airdate,airstamp) VALUES
			('special','shared',1,0,'Special','2000-01-01',''),
			('past','shared',1,1,'Past','2000-01-02','2000-01-02T10:00:00Z'),
			('today','shared',1,2,'Today',date('now'),''),
			('future','shared',1,3,'Future','2099-01-01','2099-01-01T10:00:00Z'),
			('unknown','shared',1,4,'Unknown','','');
		INSERT INTO profile_episode_state(profile_id,episode_id,watched,updated_at) VALUES
			('profile-admin','past',1,1),('profile-admin','future',1,1),('other','special',1,1);`)
	if err != nil {
		t.Fatal(err)
	}
	resp := request(t, h, "GET", "/api/shows", nil)
	expect(t, resp, http.StatusOK)
	var rows []struct {
		ID        string
		Favorite  int
		Episodes  int     `json:"episode_count"`
		Watched   int     `json:"watched_count"`
		Aired     int     `json:"aired_count"`
		Unwatched int     `json:"aired_unwatched"`
		Next      *string `json:"next_episode"`
	}
	if err := json.Unmarshal(resp.Body.Bytes(), &rows); err != nil {
		t.Fatal(err)
	}
	var today string
	if err := s.DB.QueryRow("SELECT date('now')").Scan(&today); err != nil {
		t.Fatal(err)
	}
	if len(rows) != 2 || rows[0].ID != "shared" || rows[1].ID != "empty" {
		t.Fatalf("unexpected library or order: %+v", rows)
	}
	if row := rows[0]; row.Favorite != 1 || row.Episodes != 5 || row.Watched != 2 || row.Aired != 2 || row.Unwatched != 1 || row.Next == nil || *row.Next != today {
		t.Fatalf("shared show progress: %+v", row)
	}
	if row := rows[1]; row.Episodes != 0 || row.Watched != 0 || row.Aired != 0 || row.Unwatched != 0 || row.Next != nil {
		t.Fatalf("empty show progress: %+v", row)
	}
}

func TestShowPresenceIsProfileScoped(t *testing.T) {
	s, h, _ := testServer(t, "local")
	_, err := s.DB.Exec(`
		INSERT INTO profiles(id,display_name,avatar,created_at) VALUES('other','Other','mint',1);
		INSERT INTO shows(id,name) VALUES('empty','No episodes yet');
		INSERT INTO profile_shows(profile_id,show_id,added_at) VALUES('profile-admin','empty',1);`)
	if err != nil {
		t.Fatal(err)
	}
	const path = "/api/shows/presence"
	expect(t, request(t, h, "GET", path, nil), http.StatusUnauthorized)
	for id, want := range map[string]bool{"profile-admin": true, "other": false} {
		resp := request(t, h, "GET", path, nil, &http.Cookie{Name: "tally_profile", Value: id})
		expect(t, resp, http.StatusOK)
		var data map[string]bool
		if err := json.Unmarshal(resp.Body.Bytes(), &data); err != nil {
			t.Fatal(err)
		}
		if got, ok := data["has_shows"]; !ok || got != want {
			t.Fatalf("profile %s got %v, want %v", id, data, want)
		}
	}
}

func benchmarkLibrary(b *testing.B) *Server {
	s, _, _ := testServer(b, "disabled")
	_, err := s.DB.Exec(`
		WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<100)
		INSERT INTO shows(id,name) SELECT i,'Show '||i FROM n;
		INSERT INTO profile_shows(profile_id,show_id,added_at)
			SELECT 'profile-admin',id,1 FROM shows;
		WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<100)
		INSERT INTO episodes(id,show_id,season,number,name,airdate,airstamp)
			SELECT id||'-'||i,id,1,i,'Episode','2000-01-01','2000-01-01T10:00:00Z' FROM shows,n;
		INSERT INTO profile_episode_state(profile_id,episode_id,watched,updated_at)
			SELECT 'profile-admin',id,1,1 FROM episodes WHERE number<=50;`)
	if err != nil {
		b.Fatal(err)
	}
	return s
}

func BenchmarkShowPresence(b *testing.B) {
	s := benchmarkLibrary(b)
	r := httptest.NewRequest("GET", "/api/shows/presence", nil)
	for b.Loop() {
		if err := s.showPresence(httptest.NewRecorder(), r, auth.Session{Profile: "profile-admin"}); err != nil {
			b.Fatal(err)
		}
	}
}

func BenchmarkLibraryShows(b *testing.B) {
	s := benchmarkLibrary(b)
	r := httptest.NewRequest("GET", "/api/shows", nil)
	for b.Loop() {
		if err := s.shows(httptest.NewRecorder(), r, auth.Session{Profile: "profile-admin"}); err != nil {
			b.Fatal(err)
		}
	}
}
