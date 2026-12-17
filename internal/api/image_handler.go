package api

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"image"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/CarlFlo/tally/internal/auth"
	"github.com/CarlFlo/tally/internal/metadata"
	"github.com/CarlFlo/tally/internal/providers"
	"github.com/CarlFlo/tally/internal/settings"
)

func serveCachedImage(w http.ResponseWriter, r *http.Request, path string) bool {
	file, err := os.Open(path)
	if err != nil {
		return false
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() {
		return false
	}
	var header [512]byte
	n, _ := file.Read(header[:])
	if _, err = file.Seek(0, io.SeekStart); err != nil {
		return false
	}
	w.Header().Set("Content-Type", http.DetectContentType(header[:n]))
	w.Header().Set("Cache-Control", "private,max-age=604800")
	http.ServeContent(w, r, filepath.Base(path), info.ModTime(), file)
	return true
}

var errInvalidProviderImage = errors.New("provider returned an invalid image")

func validateImageFile(path string) error {
	file, err := os.Open(path)
	if err != nil {
		return err
	}
	defer file.Close()
	cfg, format, err := image.DecodeConfig(file)
	if err != nil || (format != "png" && format != "jpeg" && format != "webp") || !validImageSize(cfg.Width, cfg.Height) {
		return errInvalidProviderImage
	}
	return nil
}

func validImageSize(width, height int) bool {
	return width > 0 && width <= 5000 && height > 0 && height <= 5000 && width*height <= 20_000_000
}

func imageProvider(raw string) string {
	if metadata.TMDBImage(raw) {
		return "tmdb-images"
	}
	if metadata.FanartImage(raw) {
		return "fanart-images"
	}
	u, err := url.Parse(raw)
	if err == nil && u.Scheme == "https" && u.Host == "static.tvmaze.com" && u.User == nil &&
		u.RawQuery == "" && u.Fragment == "" && strings.HasPrefix(u.Path, "/uploads/images/") &&
		!strings.Contains(u.Path, "..") {
		return "tvmaze-images"
	}
	return ""
}

func (s *Server) image(w http.ResponseWriter, r *http.Request, session auth.Session) error {
	q := r.URL.Query()
	raw := q.Get("url")
	title := s.artworkTitle(session.Profile, "image "+raw, q.Get("artwork_context"))
	if show := q.Get("show"); title == "" && show != "" {
		// Library poster fallbacks carry a show ID. Attribute the download
		// only if the stored poster matches and this profile follows the show.
		_ = s.DB.QueryRowContext(r.Context(), `
			SELECT s.name FROM shows s JOIN profile_shows f ON f.show_id=s.id
			WHERE f.profile_id=? AND s.id=? AND s.image=?`, session.Profile, show, raw).Scan(&title)
	}
	return s.providerImage(w, r, raw, artworkEntity(title))
}

// Resolve posters lazily, so listing a library never fans out to artwork APIs.
// Discovery can supply an exact external ID before the user follows the show.
func (s *Server) poster(w http.ResponseWriter, r *http.Request, session auth.Session) error {
	q := r.URL.Query()
	ids := metadata.ShowIDs{TVDB: q.Get("tvdb"), IMDB: q.Get("imdb")}
	title := s.artworkTitle(session.Profile, artworkPosterTarget(ids), q.Get("artwork_context"))
	if show := q.Get("show"); show != "" {
		if err := s.requireFollow(r.Context(), session.Profile, show); err != nil {
			return err
		}
		err := s.DB.QueryRowContext(r.Context(), `
			SELECT s.name, COALESCE(MAX(CASE x.provider WHEN 'thetvdb' THEN x.external_id END), ''),
			       COALESCE(MAX(CASE x.provider WHEN 'imdb' THEN x.external_id END), '')
			FROM shows s LEFT JOIN external_ids x ON x.kind='show' AND x.internal_id=s.id
			WHERE s.id=? GROUP BY s.id`, show).Scan(&title, &ids.TVDB, &ids.IMDB)
		if err != nil {
			return err
		}
	}
	entity := artworkEntity(title)
	var keys settings.Artwork
	if _, err := s.settingsStore().Load(r.Context(), "artwork", &keys); err != nil {
		return err
	}
	client := s.Metadata.Artwork
	ctx, cancel := context.WithTimeout(r.Context(), 6*time.Second)
	defer cancel()
	first, stop := context.WithTimeout(ctx, 3*time.Second)
	tmdb := client.TMDB(first, ids, keys.TMDB, entity, true)
	stop()
	if tmdb.Poster != "" {
		if err := s.providerImage(w, r, tmdb.Poster, entity); err == nil {
			return nil
		}
	}
	if poster := client.Fanart(ctx, ids, keys.Fanart, entity).Poster; poster != "" {
		return s.providerImage(w, r, poster, entity)
	}
	return apiError{http.StatusNotFound, "poster unavailable"}
}

func (s *Server) providerImage(w http.ResponseWriter, r *http.Request, raw, entity string) error {
	provider := imageProvider(raw)
	if provider == "" {
		return bad("image source is not allowed")
	}
	hash := sha256.Sum256([]byte(raw))
	dir := filepath.Join(s.Config.DataDir, "cache", "images")
	name := hex.EncodeToString(hash[:])
	kind := "poster"
	if strings.Contains(raw, "/original/") || strings.Contains(raw, "/original_untouched/") ||
		strings.Contains(raw, "/showbackground/") || strings.Contains(raw, "/show4kbackground/") {
		kind = "backdrop"
	}
	path := filepath.Join(dir, kind+"-"+name)
	if serveCachedImage(w, r, path) || serveCachedImage(w, r, filepath.Join(dir, name)) {
		return nil
	}
	limit := int64(4 << 20)
	if provider != "tvmaze-images" {
		limit = 12 << 20 // Original 4K artwork is streamed to disk.
	}
	download, err := s.Control.DownloadToTempFile(r.Context(), providers.Request{
		Provider: provider,
		URL:      raw,
		Trigger:  "image_cache",
		Entity:   entity,
		MaxBytes: limit,
	}, dir)
	if err != nil {
		return remote(err)
	}
	defer os.Remove(download.Path)
	if err = validateImageFile(download.Path); err != nil {
		if errors.Is(err, errInvalidProviderImage) {
			return bad(err.Error())
		}
		return err
	}
	if err = os.Rename(download.Path, path); err != nil {
		// Another concurrent request may have populated the same cache entry.
		if serveCachedImage(w, r, path) {
			return nil
		}
		return err
	}
	s.Events.Publish("", "artwork-cache")
	if !serveCachedImage(w, r, path) {
		return errors.New("cached image could not be opened")
	}
	return nil
}
