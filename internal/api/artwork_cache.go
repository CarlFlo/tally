package api

import (
	"context"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/CarlFlo/tally/internal/auth"
)

type cacheUsage struct {
	Count int64 `json:"count"`
	Bytes int64 `json:"bytes"`
}

type artworkUsage struct {
	Posters   cacheUsage `json:"posters"`
	Backdrops cacheUsage `json:"backdrops"`
	Legacy    cacheUsage `json:"legacy"`
	Listings  cacheUsage `json:"listings"`
}

func (s *Server) artworkCache(w http.ResponseWriter, r *http.Request, _ auth.Session) error {
	w.Header().Set("Cache-Control", "no-store")
	ctx := r.Context()
	if r.Method == http.MethodDelete {
		defer s.Events.Publish("", "artwork-cache")
		if err := s.imageFiles(ctx, nil); err != nil {
			return err
		}
		if err := s.Control.ClearArtwork(ctx); err != nil {
			return err
		}
	}
	// Recount after clearing. Active downloads can populate new entries.
	var usage artworkUsage
	if err := s.imageFiles(ctx, &usage); err != nil {
		return err
	}
	var err error
	usage.Listings.Count, usage.Listings.Bytes, err = s.Control.ArtworkUsage(ctx)
	if err != nil {
		return err
	}
	jsonResponse(w, http.StatusOK, usage)
	return nil
}

var cachedImageName = regexp.MustCompile(`^(poster-|backdrop-)?[0-9a-f]{64}$`)

// A nil destination clears completed files only. Read directory entries in
// batches, without buffering image contents or sorting the whole directory.
func (s *Server) imageFiles(ctx context.Context, usage *artworkUsage) error {
	root, err := os.OpenRoot(s.Config.DataDir)
	if err != nil {
		return err
	}
	defer root.Close()
	dir := filepath.Join("cache", "images")
	for _, path := range []string{"cache", dir} {
		info, err := root.Lstat(path)
		if errors.Is(err, os.ErrNotExist) {
			return nil
		}
		if err != nil {
			return err
		}
		if !info.IsDir() {
			return errors.New("invalid artwork cache directory")
		}
	}
	files, err := root.Open(dir)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	defer files.Close()
	for {
		entries, err := files.ReadDir(128)
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return err
		}
		for _, entry := range entries {
			if err := ctx.Err(); err != nil {
				return err
			}
			name := entry.Name()
			if !entry.Type().IsRegular() || !cachedImageName.MatchString(name) {
				continue
			}
			info, err := entry.Info()
			if errors.Is(err, os.ErrNotExist) {
				continue
			}
			if err != nil {
				return err
			}
			if !info.Mode().IsRegular() {
				continue
			}
			if usage == nil {
				if err := root.Remove(filepath.Join(dir, name)); err != nil && !errors.Is(err, os.ErrNotExist) {
					return err
				}
				continue
			}
			target := &usage.Legacy
			if strings.HasPrefix(name, "poster-") {
				target = &usage.Posters
			}
			if strings.HasPrefix(name, "backdrop-") {
				target = &usage.Backdrops
			}
			target.Count++
			target.Bytes += info.Size()
		}
	}
}
