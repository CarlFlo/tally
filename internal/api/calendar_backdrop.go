package api

import (
	"cmp"
	"context"
	"net/http"
	"slices"
	"strconv"
	"sync"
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
	Artwork   *backdropImage `json:"artwork"`
	Alternate *backdropImage `json:"alternate,omitempty"`
	Next      int64          `json:"next"`
}

func (s *Server) calendarBackdrop(w http.ResponseWriter, r *http.Request, session auth.Session) error {
	prefs, err := s.readPreferences(r, session.Profile)
	if err != nil {
		return err
	}
	var result backdropResult
	var title string
	var primary, alternate *metadata.Artwork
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
			round := result.Next / row["total"].(int64)
			result.Next++
			title, _ = row["name"].(string)
			tvdb, _ := row["tvdb"].(string)
			imdb, _ := row["imdb"].(string)
			if keys.Configured() {
				ids := metadata.ShowIDs{TVDB: tvdb, IMDB: imdb}
				primary, alternate = s.providerBackdrop(ctx, ids, keys, artworkEntity(title), round)
				if primary != nil || ctx.Err() != nil {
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
	if alternate != nil {
		result.Alternate = &backdropImage{alternate, s.artworkContext(session.Profile, "image "+alternate.URL, title)}
	}
	jsonResponse(w, http.StatusOK, result)
	return nil
}

// Query both catalogues within the same deadline. A provider outage must not
// discard the other provider's results or prevent a TVmaze fallback.
func (s *Server) providerBackdrop(ctx context.Context, ids metadata.ShowIDs, keys settings.Artwork, entity string, round int64) (*metadata.Artwork, *metadata.Artwork) {
	ctx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	client := s.Metadata.Artwork
	var fanart []metadata.Artwork
	var pending sync.WaitGroup
	if keys.Fanart != "" {
		pending.Go(func() { fanart = client.Fanart(ctx, ids, keys.Fanart, entity).Backgrounds })
	}
	tmdb := client.TMDB(ctx, ids, keys.TMDB, entity, false).Backgrounds
	pending.Wait()
	primary := selectBackdrop(append(tmdb, fanart...), round)
	// If a CDN fails, try one original from the other source without
	// another listing request or downloading both files up front.
	if primary == nil || len(tmdb) == 0 || len(fanart) == 0 {
		return primary, nil
	}
	if metadata.TMDBImage(primary.URL) {
		return primary, selectBackdrop(fanart, 0)
	}
	return primary, selectBackdrop(tmdb, 0)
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
