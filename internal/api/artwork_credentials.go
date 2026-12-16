package api

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/CarlFlo/tally/internal/auth"
	"github.com/CarlFlo/tally/internal/providers"
	"github.com/CarlFlo/tally/internal/settings"
)

// Test only the selected source. Never save a draft or reuse a cached success.
func (s *Server) testArtwork(w http.ResponseWriter, r *http.Request, _ auth.Session) error {
	w.Header().Set("Cache-Control", "no-store")
	var in struct {
		Provider   string `json:"provider"`
		Credential string `json:"credential"`
	}
	if err := decode(r, &in); err != nil {
		return err
	}
	var keys settings.Artwork
	if in.Credential == "" {
		if _, err := s.settingsStore().Load(r.Context(), "artwork", &keys); err != nil {
			return err
		}
	} else {
		if strings.TrimSpace(in.Credential) == "" {
			return bad("missing credential")
		}
		switch in.Provider {
		case "tmdb":
			keys.TMDB = in.Credential
		case "fanart":
			keys.Fanart = in.Credential
		}
		if err := keys.Merge(settings.Artwork{}, nil); err != nil {
			return bad(err.Error())
		}
	}
	req := providers.Request{Provider: in.Provider, Trigger: "artwork_test", NoRetry: true, MaxBytes: 2 << 20}
	switch in.Provider {
	case "tmdb":
		if keys.TMDB == "" {
			return bad("missing credential")
		}
		req.URL = "https://api.themoviedb.org/3/authentication"
		req.Header = http.Header{"Authorization": {"Bearer " + keys.TMDB}}
	case "fanart":
		if keys.Fanart == "" {
			return bad("missing credential")
		}
		// Fanart.tv authenticates catalogue reads. Use a fixed public TVDB ID.
		req.URL = "https://webservice.fanart.tv/v3.2/tv/81189?source=tvdb"
		req.Header = http.Header{"Api-Key": {keys.Fanart}}
	default:
		return bad("unknown artwork provider")
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	status := "unavailable"
	if client := s.Metadata.Artwork.Control; client != nil {
		res, err := client.Do(ctx, req)
		var failure providers.HTTPError
		var result struct {
			Success bool
			TVDB    json.Number `json:"thetvdb_id"`
		}
		if errors.As(err, &failure) && (failure.Status == 401 || failure.Status == 403) {
			status = "rejected"
		} else if err == nil && res.Status == http.StatusOK && json.Unmarshal(res.Body, &result) == nil {
			if (in.Provider == "tmdb" && result.Success) || (in.Provider == "fanart" && result.TVDB.String() == "81189") {
				status = "valid"
			}
		}
	}
	jsonResponse(w, 200, map[string]string{"status": status})
	return nil
}
