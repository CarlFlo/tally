package jobs

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/CarlFlo/tally/internal/config"
	"github.com/CarlFlo/tally/internal/database"
	"github.com/CarlFlo/tally/internal/metadata"
	"github.com/CarlFlo/tally/internal/providers"
)

type automationLookup struct {
	control *providers.Coordinator
	url     string
}

func (a automationLookup) Run(ctx context.Context) (int, error) {
	for range 2 {
		if _, err := a.control.Do(ctx, providers.Request{Provider: "jackett", URL: a.url, TTL: time.Minute}); err != nil {
			return 0, err
		}
	}
	return 1, nil
}

func TestJobProviderCallsAndCacheHits(t *testing.T) {
	ctx := t.Context()
	dir := t.TempDir()
	db, err := database.Open(ctx, dir)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	control, err := providers.New(ctx, db, dir, 1, 0)
	if err != nil {
		t.Fatal(err)
	}
	defer control.Close()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/shows/7":
			_, _ = w.Write([]byte(`{"id":7,"name":"Example"}`))
		case "/shows/7/episodes", "/shows/7/seasons":
			_, _ = w.Write([]byte("[]"))
		case "/search":
			_, _ = w.Write([]byte("ok"))
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()
	tv := &metadata.Service{DB: db, Provider: &metadata.TVMaze{Control: control, BaseURL: server.URL}}
	service := New(ctx, db, config.Config{BatchSize: 50}, tv, control, nil)
	defer service.Stop(context.Background())
	service.TorrentAutomation = automationLookup{control, server.URL + "/search"}
	if err = service.initializeSchedules(); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(`INSERT INTO profiles(id,display_name,avatar,created_at) VALUES('profile','Fixture','violet',1);
		INSERT INTO shows(id,name) VALUES('show','Example');
		INSERT INTO external_ids VALUES('tvmaze','show','7','show');
		INSERT INTO profile_shows(profile_id,show_id,added_at) VALUES('profile','show',1)`); err != nil {
		t.Fatal(err)
	}
	run := func(kind, trigger string, wantCalls, wantHits int) {
		t.Helper()
		id, err := service.TriggerAndWait(ctx, kind, trigger, "")
		if err != nil {
			t.Fatal(err)
		}
		var calls, hits int
		if err := db.QueryRow("SELECT api_calls,cache_hits FROM job_runs WHERE id=?", id).Scan(&calls, &hits); err != nil || calls != wantCalls || hits != wantHits {
			t.Fatalf("%s calls=%d hits=%d err=%v", kind, calls, hits, err)
		}
	}
	run("metadata", "scheduled_refresh", 3, 0)
	run("torrent_automation", "manual_refresh", 1, 1)
	run("metadata", "scheduled_refresh", 0, 0) // The followed show is no longer due.
}
