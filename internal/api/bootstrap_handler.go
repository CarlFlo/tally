package api

import (
	"net/http"

	"github.com/CarlFlo/tally/internal/appversion"
	"github.com/CarlFlo/tally/internal/auth"
	"github.com/CarlFlo/tally/internal/settings"
)

func (s *Server) bootstrap(w http.ResponseWriter, r *http.Request, _ auth.Session) error {
	profiles, e := s.DB.Rows(r.Context(), profileListSQL)
	if e != nil {
		return e
	}
	session, err := s.optionalSession(r)
	if err != nil {
		return err
	}
	var profile any
	var prefs any = map[string]any{}
	for _, p := range profiles {
		if p["id"] == session.Profile {
			profile = p
		}
	}
	var preferenceCount int
	var artworkRevision int64
	if session.Profile != "" {
		var art settings.Artwork
		revision, err := s.settingsStore().Load(r.Context(), "artwork", &art)
		if err != nil {
			return err
		}
		if art.Configured() {
			artworkRevision = revision
		}
		prefs, err = s.readPreferences(r, session.Profile)
		if err != nil {
			return err
		}
		if err = s.DB.QueryRowContext(r.Context(), "SELECT COUNT(*) FROM profile_preferences WHERE profile_id=?", session.Profile).Scan(&preferenceCount); err != nil {
			return err
		}
	}
	searchEnabled, err := s.torrentSearchEnabled(r.Context())
	if err != nil {
		return err
	}
	downloadsEnabled, err := s.torrentDownloadsEnabled(r.Context())
	if err != nil {
		return err
	}
	jsonResponse(w, 200, map[string]any{"version": appversion.Version, "artwork_revision": artworkRevision, "browser_theme": s.browserTheme(r), "profiles": profiles, "profile": profile, "preferences": prefs, "preferences_initialized": preferenceCount > 0, "restricted": session.Restricted, "warning": "", "max_profiles": s.Config.MaxProfiles, "password_min": s.Config.PasswordMin, "password_max": s.Config.PasswordMax, "jackett_enabled": searchEnabled, "torrent_search_enabled": searchEnabled, "torrent_downloads_enabled": downloadsEnabled})
	return nil
}
