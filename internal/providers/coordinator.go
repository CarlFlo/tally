// Package providers owns outbound HTTP, shared caching, throttling and telemetry.
package providers

import (
	"context"
	"database/sql"
	"net/http"
	"path/filepath"
	"sync"
	"time"

	"github.com/CarlFlo/tally/internal/database"
)

type Coordinator struct {
	db                   *database.Store
	cache                *sql.DB
	client               *http.Client
	concurrency, retries int
	mu                   sync.Mutex
	states               map[string]*state
	flightMu             sync.Mutex
	flights              map[string]*sharedRequest
	flightActive         int
	ctx                  context.Context
	cancel               context.CancelFunc
	Alert                func(string, string, string)
	OnArtworkChange      func()
	OnStatisticsChange   func()
	lifecycle            sync.Mutex
	active               sync.WaitGroup
	closing              bool
}

func New(ctx context.Context, db *database.Store, dir string, concurrency, retries int) (*Coordinator, error) {
	cache, err := sql.Open("sqlite", filepath.ToSlash(filepath.Join(dir, "cache.db")))
	if err != nil {
		return nil, err
	}
	cache.SetMaxOpenConns(1)
	if _, err = cache.Exec(`
		PRAGMA journal_mode=WAL;
		PRAGMA busy_timeout=5000;
		PRAGMA wal_autocheckpoint=1000;
		CREATE TABLE IF NOT EXISTS responses (key TEXT PRIMARY KEY,body BLOB NOT NULL,etag TEXT NOT NULL,modified TEXT NOT NULL,content_type TEXT NOT NULL,expires INTEGER NOT NULL);
		CREATE TABLE IF NOT EXISTS artwork_links (match_key TEXT PRIMARY KEY, listing_key TEXT NOT NULL);
		CREATE TRIGGER IF NOT EXISTS forget_artwork_match AFTER DELETE ON responses
		WHEN OLD.key GLOB 'artwork:*'
		BEGIN DELETE FROM artwork_links WHERE match_key=OLD.key; END;
		CREATE TRIGGER IF NOT EXISTS replace_artwork_match AFTER UPDATE OF body ON responses
		WHEN OLD.key GLOB 'artwork:*'
		BEGIN DELETE FROM artwork_links WHERE match_key=OLD.key; END;
	`); err != nil {
		cache.Close()
		return nil, err
	}
	ctx, cancel := context.WithCancel(ctx)
	return &Coordinator{db: db, cache: cache, concurrency: concurrency, retries: retries, states: map[string]*state{}, ctx: ctx, cancel: cancel, client: &http.Client{Timeout: 20 * time.Second, CheckRedirect: func(req *http.Request, via []*http.Request) error { return http.ErrUseLastResponse }}}, nil
}

func (c *Coordinator) Close() error {
	c.lifecycle.Lock()
	c.closing = true
	c.cancel()
	c.lifecycle.Unlock()
	c.active.Wait()
	_, checkpointErr := c.cache.Exec("PRAGMA wal_checkpoint(TRUNCATE)")
	closeErr := c.cache.Close()
	if checkpointErr != nil {
		return checkpointErr
	}
	return closeErr
}

func (c *Coordinator) begin() bool {
	c.lifecycle.Lock()
	defer c.lifecycle.Unlock()
	if c.closing {
		return false
	}
	c.active.Add(1)
	return true
}
