package providers

import (
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestLinkedArtworkRequiresFreshUnchangedMatchAndListing(t *testing.T) {
	c := control(t)
	ctx := t.Context()
	match := Request{Method: "GET", Provider: "tmdb", Trigger: "artwork_match", URL: "https://example.invalid/find", TTL: time.Hour}
	listing := Request{Method: "GET", Provider: "tmdb", Trigger: "image_cache", URL: "https://example.invalid/images", TTL: time.Hour}
	save := func(req Request, body string) {
		c.cacheSuccess(ctx, req, Response{Status: 200, Body: []byte(body)}, cachedResponse{})
	}
	prime := func() {
		t.Helper()
		save(match, "series")
		save(listing, "images")
		c.LinkArtwork(ctx, match, listing, []byte("series"))
		if string(c.CachedArtwork(ctx, match)) != "images" {
			t.Fatal("fresh listing unavailable")
		}
	}
	for _, expired := range []Request{match, listing} {
		prime()
		if _, err := c.cache.Exec("UPDATE responses SET expires=0 WHERE key=?", cacheKey(expired)); err != nil {
			t.Fatal(err)
		}
		if c.CachedArtwork(ctx, match) != nil {
			t.Fatalf("reused expired %s", expired.Trigger)
		}
	}
	prime()
	save(match, "replacement")
	c.LinkArtwork(ctx, match, listing, []byte("series"))
	if c.CachedArtwork(ctx, match) != nil {
		t.Fatal("stale match linked to the replacement")
	}
	prime()
	if err := c.ClearArtwork(ctx); err != nil {
		t.Fatal(err)
	}
	save(match, "series")
	save(listing, "images")
	if c.CachedArtwork(ctx, match) != nil {
		t.Fatal("artwork link survived clearing")
	}
}

func TestClearArtworkPreservesOtherResponses(t *testing.T) {
	c := control(t)
	changes := 0
	c.OnArtworkChange = func() { changes++ }
	ctx := t.Context()
	art := Request{Method: "GET", Provider: "tvmaze", Trigger: "image_cache", URL: "https://example.invalid/images", TTL: time.Hour}
	show := Request{Method: "GET", Provider: "tvmaze", Trigger: "user_search", URL: "https://example.invalid/show", TTL: time.Hour}
	for _, req := range []Request{art, show} {
		c.cacheSuccess(ctx, req, Response{Status: 200, Body: []byte("hello")}, cachedResponse{})
	}
	if changes != 1 {
		t.Fatal("only artwork writes should notify subscribers")
	}
	if count, size, err := c.ArtworkUsage(ctx); err != nil || count != 1 || size != 5 {
		t.Fatalf("usage %d %d %v", count, size, err)
	}
	if err := c.ClearArtwork(ctx); err != nil {
		t.Fatal(err)
	}
	if c.loadCache(ctx, art).body != nil || string(c.loadCache(ctx, show).body) != "hello" {
		t.Fatal("incorrect cache scope")
	}
}

func TestCacheCoalescingConditionalRequests(t *testing.T) {
	c := control(t)
	release := make(chan struct{})
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		<-release
		if r.Header.Get("If-None-Match") == "v1" {
			w.WriteHeader(304)
			return
		}
		w.Header().Set("ETag", "v1")
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"ok":true}`))
	}))
	defer server.Close()
	unblock := sync.OnceFunc(func() { close(release) })
	req := Request{Provider: "test", URL: server.URL, TTL: time.Hour}
	check := func() {
		t.Helper()
		r, err := c.Do(t.Context(), req)
		if err != nil || string(r.Body) != `{"ok":true}` {
			t.Errorf("body=%q err=%v", r.Body, err)
		}
	}
	var wg sync.WaitGroup
	defer wg.Wait()
	defer unblock()
	for range 8 {
		wg.Go(check)
	}
	waitForSharedCallers(t, c, 8)
	unblock()
	wg.Wait()
	if calls.Load() != 1 {
		t.Fatalf("coalescing made %d calls", calls.Load())
	}
	check()
	if calls.Load() != 1 {
		t.Fatal("fresh cache missed")
	}
	req.Force = true
	check()
	if calls.Load() != 2 {
		t.Fatalf("expected one revalidation, got %d total calls", calls.Load())
	}
	var requests, successes, confirmed, fresh, local int
	err := c.db.QueryRow(`SELECT SUM(requests), SUM(successes), SUM(conditional_hits), SUM(cache_hits), SUM(avoided-conditional_hits)
		FROM provider_request_aggregates WHERE provider='test'`).Scan(&requests, &successes, &confirmed, &fresh, &local)
	if err != nil || requests != 2 || successes != 2 || confirmed != 1 || fresh != 1 || local != 8 {
		t.Fatalf("requests=%d successes=%d confirmed=%d fresh=%d local=%d err=%v", requests, successes, confirmed, fresh, local, err)
	}
}
