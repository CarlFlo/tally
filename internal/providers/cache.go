package providers

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"time"
)

func cacheKey(r Request) string {
	h := sha256.Sum256([]byte(r.Provider + "\x00" + r.URL))
	if r.Trigger == "image_cache" {
		return "artwork:" + hex.EncodeToString(h[:])
	}
	return hex.EncodeToString(h[:])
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
