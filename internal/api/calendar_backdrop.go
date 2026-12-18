package api

import (
	"cmp"
	"context"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/CarlFlo/tally/internal/auth"
	"github.com/CarlFlo/tally/internal/metadata"
	"github.com/CarlFlo/tally/internal/settings"
)

// Start after the last batch, wrapping around even for small libraries.
// The client only supplies an offset. Membership always comes from follows.
const backdropShows = `
	WITH follows AS (
		SELECT f.show_id, ROW_NUMBER() OVER (ORDER BY f.show_id) - 1 AS pos,
		       COUNT(*) OVER () AS total
		FROM profile_shows f
		WHERE f.profile_id=?
	), batch AS (
		SELECT show_id, total, (pos + total - (? % total)) % total AS priority
		FROM follows ORDER BY priority LIMIT 3
	)
	SELECT s.name, x.external_id, t.external_id AS tvdb, i.external_id AS imdb, total
	FROM batch b
	JOIN shows s ON s.id=b.show_id
	LEFT JOIN external_ids x ON x.internal_id=b.show_id AND x.provider='tvmaze' AND x.kind='show'
	LEFT JOIN external_ids t ON t.internal_id=b.show_id AND t.provider='thetvdb' AND t.kind='show'
	LEFT JOIN external_ids i ON i.internal_id=b.show_id AND i.provider='imdb' AND i.kind='show'
	ORDER BY priority`

type backdropImage struct {
	*metadata.Artwork
	Context string `json:"context,omitempty"`
}

type backdropResult struct {
	Artwork  *backdropImage `json:"artwork"`
	Fallback string         `json:"fallback,omitempty"`
	Next     int64          `json:"next"`
}

func (s *Server) calendarBackdrop(w http.ResponseWriter, r *http.Request, session auth.Session) error {
	prefs, err := s.readPreferences(r, session.Profile)
	if err != nil {
		return err
	}
	var result backdropResult
	var title string
	var primary *metadata.Artwork
	provider, supported := s.Metadata.Provider.(interface {
		GetBackgrounds(context.Context, string) ([]metadata.Artwork, error)
	})
	if prefs["calendar_backdrop"] == true {
		var keys settings.Artwork
		if _, err := s.settingsStore().Load(r.Context(), "artwork", &keys); err != nil {
			return err
		}
		if raw := r.URL.Query().Get("start"); raw != "" {
			start, err := strconv.ParseUint(raw, 10, 32)
			if err != nil {
				return bad("invalid backdrop offset")
			}
			result.Next = int64(start)
		}
		fallback := r.URL.Query().Get("fallback")
		if fallback != "" && fallback != "tmdb" && fallback != "fanart" {
			return bad("invalid backdrop source")
		}
		rows, err := s.DB.Rows(r.Context(), backdropShows, session.Profile, result.Next)
		if err != nil {
			return err
		}
		// Keep the total budget independent of how many providers are configured.
		ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
		defer cancel()
		for _, row := range rows {
			// Advance past missing artwork too, so three misses cannot
			// permanently hide the rest of the library.
			total := row["total"].(int64)
			round, position := result.Next/total, result.Next%total
			result.Next++
			title, _ = row["name"].(string)
			tvdb, _ := row["tvdb"].(string)
			imdb, _ := row["imdb"].(string)
			if keys.Configured() || fallback != "" {
				ids := metadata.ShowIDs{TVDB: tvdb, IMDB: imdb}
				primary, result.Fallback = s.providerBackdrop(ctx, ids, keys, artworkEntity(title), round, position, fallback)
				if primary != nil || fallback != "" || ctx.Err() != nil {
					break
				}
			}
			id, _ := row["external_id"].(string)
			if n, err := strconv.Atoi(id); !supported || err != nil || n <= 0 {
				continue
			}
			call, stop := context.WithTimeout(ctx, 2*time.Second)
			images, err := provider.GetBackgrounds(call, id)
			stop()
			if err != nil {
				break
			}
			if primary = selectBackdrop(images, round); primary != nil {
				break
			}
		}
	}
	if primary != nil {
		result.Artwork = &backdropImage{primary, s.artworkContext(session.Profile, "image "+primary.URL, title)}
	}
	jsonResponse(w, http.StatusOK, result)
	return nil
}

// Stagger sources by show and flip each show's preference on the next pass.
// This also rotates providers for libraries with an even number of shows.
// Check the second catalogue only on a miss or a failed image.
func (s *Server) providerBackdrop(ctx context.Context, ids metadata.ShowIDs, keys settings.Artwork, entity string, round, position int64, fallback string) (*metadata.Artwork, string) {
	client := s.Metadata.Artwork
	first, second := "tmdb", ""
	if keys.TMDB == "" {
		first = "fanart"
	} else if keys.Fanart != "" {
		second = "fanart"
		if (position+round)%2 == 1 {
			first, second = second, first
		}
		round /= 2
	}
	if fallback != "" {
		first, second = fallback, ""
	}
	for first != "" {
		call, stop := context.WithTimeout(ctx, 2*time.Second)
		var listing metadata.ShowArtwork
		if first == "tmdb" {
			listing = client.TMDB(call, ids, keys.TMDB, entity, false)
		} else {
			listing = client.Fanart(call, ids, keys.Fanart, entity)
		}
		stop()
		if image := selectBackdrop(listing.Backgrounds, round); image != nil {
			return image, second
		}
		first, second = second, ""
	}
	return nil, ""
}

// Prefer larger originals on the first pass, then cycle through the other
// suitable backgrounds, including for a profile following just one show.
func selectBackdrop(images []metadata.Artwork, round int64) *metadata.Artwork {
	var suitable []metadata.Artwork
	for _, img := range images {
		w, h := img.Width, img.Height
		if !validImageSize(w, h) || w < 1920 || h < 1080 || 2*w < 3*h || w > 2*h || imageProvider(img.URL) == "" {
			continue
		}
		suitable = append(suitable, img)
	}
	if len(suitable) == 0 {
		return nil
	}
	slices.SortStableFunc(suitable, func(a, b metadata.Artwork) int {
		return cmp.Compare(b.Width*b.Height, a.Width*a.Height)
	})
	return &suitable[round%int64(len(suitable))]
}
