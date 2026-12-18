package providers

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"log/slog"
	"time"
)

func cacheKey(r Request) string {
	h := sha256.Sum256([]byte(r.Provider + "\x00" + r.URL))
	if r.artwork() {
		return "artwork:" + hex.EncodeToString(h[:])
	}
	return hex.EncodeToString(h[:])
}

func (r Request) artwork() bool {
	return r.Trigger == "image_cache" || r.Trigger == "artwork_match"
}

// Link only the exact match body the adapter validated. A concurrent clear or
// new match must not attach an old series' listing to a different show.
func (c *Coordinator) LinkArtwork(ctx context.Context, match, listing Request, body []byte) {
	_, err := c.cache.ExecContext(ctx, `INSERT OR REPLACE INTO artwork_links(match_key,listing_key)
		SELECT key, ? FROM responses WHERE key=? AND body=? AND expires>?`,
		cacheKey(listing), cacheKey(match), body, time.Now().Unix())
	if err != nil && ctx.Err() == nil {
		slog.Warn("link artwork listing", "error", err)
	}
}

// Read just the listing payload while both cached responses are still fresh.
func (c *Coordinator) CachedArtwork(ctx context.Context, match Request) []byte {
	var body []byte
	now := time.Now().Unix()
	err := c.cache.QueryRowContext(ctx, `SELECT l.body FROM artwork_links a
		JOIN responses m ON m.key=a.match_key JOIN responses l ON l.key=a.listing_key
		WHERE a.match_key=? AND m.expires>? AND l.expires>?`, cacheKey(match), now, now).Scan(&body)
	if err != nil {
		if !errors.Is(err, sql.ErrNoRows) && ctx.Err() == nil {
			slog.Warn("read linked artwork", "error", err)
		}
		return nil
	}
	match.Trigger = "image_cache"
	c.record(match, 0, "fresh cache", 0, 0)
	return body
}

// Count payload bytes, not SQLite pages shared with unrelated providers.
func (c *Coordinator) ArtworkUsage(ctx context.Context) (count, size int64, err error) {
	err = c.cache.QueryRowContext(ctx, "SELECT COUNT(*), COALESCE(SUM(length(body)),0) FROM responses WHERE key GLOB 'artwork:*'").Scan(&count, &size)
	return
}

func (c *Coordinator) ClearArtwork(ctx context.Context) error {
	_, err := c.cache.ExecContext(ctx, "DELETE FROM responses WHERE key GLOB 'artwork:*'")
	return err
}

func (c *Coordinator) Maintenance(ctx context.Context) error {
	if _, err := c.cache.ExecContext(ctx, "DELETE FROM responses WHERE expires<?", time.Now().Add(-7*24*time.Hour).Unix()); err != nil {
		return err
	}
	_, err := c.cache.ExecContext(ctx, "PRAGMA wal_checkpoint(PASSIVE)")
	return err
}
