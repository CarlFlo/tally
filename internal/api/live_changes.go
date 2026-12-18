package api

import (
	"net/http"
	"strings"

	"github.com/CarlFlo/tally/internal/auth"
)

type liveUpdate struct {
	Profile   string
	Resources []string
}

func update(profile string, resources ...string) liveUpdate {
	return liveUpdate{Profile: profile, Resources: resources}
}

func profileAndAdmin(profile string, profileResources []string, adminResources ...string) []liveUpdate {
	updates := []liveUpdate{update(profile, profileResources...)}
	if len(adminResources) > 0 {
		// Administrator membership is dynamic, so shared admin-facing resources
		// are invalidated globally and authorization still filters the data.
		updates = append(updates, update("", adminResources...))
	}
	return updates
}

// liveChanges is the single mapping from successful HTTP mutations to cached
// frontend resource domains. Keep transport concerns out of individual handlers.
func liveChanges(r *http.Request, session auth.Session) []liveUpdate {
	path := r.URL.Path
	if r.Method == http.MethodGet || r.Method == http.MethodHead {
		return nil
	}

	// Validation/test endpoints do not mutate authoritative application state.
	if path == "/api/settings/scheduling/preview" ||
		path == "/api/settings/search/test" ||
		path == "/api/settings/notifications/test" ||
		path == "/api/downloader/test" {
		return nil
	}

	// Shared deployment state is visible to every profile.
	if strings.HasPrefix(path, "/api/settings/") {
		switch strings.TrimPrefix(path, "/api/settings/") {
		case "search":
			return []liveUpdate{update("", "editable-settings", "settings", "capabilities", "bootstrap", "logs")}
		case "torrent":
			return []liveUpdate{update("", "editable-settings", "settings", "capabilities", "bootstrap", "downloads", "logs")}
		case "notifications":
			return []liveUpdate{update("", "editable-settings", "settings", "logs")}
		case "backups":
			return []liveUpdate{update("", "editable-settings", "settings", "backups", "logs")}
		case "scheduling":
			return []liveUpdate{update("", "schedules", "jobs", "logs")}
		}
	}
	if strings.HasPrefix(path, "/api/jobs/") {
		return []liveUpdate{update("", "jobs", "schedules", "statistics")}
	}
	if path == "/api/downloader" {
		return []liveUpdate{update("", "downloader", "settings", "capabilities")}
	}

	// Sign-in happens before the request has an authenticated session, so the
	// target profile is not available to this central mapper. Broadcasting only
	// the session invalidation is safe: the sessions endpoint remains profile-
	// scoped and only active security pages refetch it.
	if path == "/api/auth/login" || path == "/api/profiles/select" {
		return []liveUpdate{update("", "sessions")}
	}

	profile := session.Profile
	switch {
	case path == "/api/show-actions":
		return []liveUpdate{update(profile, "show-actions")}
	case strings.HasSuffix(path, "/favorite") && strings.HasPrefix(path, "/api/shows/"):
		return []liveUpdate{update(profile, "shows", "show", "calendar")}
	case strings.HasSuffix(path, "/watch-history") && strings.HasPrefix(path, "/api/shows/"):
		return profileAndAdmin(profile, []string{"shows", "show", "calendar", "logs"}, "logs")
	case strings.HasSuffix(path, "/bulk") && strings.HasPrefix(path, "/api/shows/"):
		return []liveUpdate{update(profile, "shows", "show", "calendar")}
	case strings.HasSuffix(path, "/refresh") && strings.HasPrefix(path, "/api/shows/"):
		return []liveUpdate{update("", "jobs")}
	case path == "/api/shows" || (strings.HasPrefix(path, "/api/shows/") && r.Method == http.MethodDelete):
		return profileAndAdmin(profile, []string{"shows", "show", "calendar", "show-actions", "logs"}, "logs", "statistics")
	case strings.HasPrefix(path, "/api/episodes/"):
		return []liveUpdate{update(profile, "shows", "show", "calendar")}
	case strings.HasPrefix(path, "/api/inbox"):
		return []liveUpdate{update(profile, "inbox")}
	case path == "/api/preferences" || path == "/api/profile" || path == "/api/profile/avatar":
		return []liveUpdate{update(profile, "bootstrap")}
	case path == "/api/auth/logout":
		return []liveUpdate{update(profile, "sessions")}
	case strings.HasPrefix(path, "/api/auth/sessions/") || path == "/api/auth/password":
		return []liveUpdate{update(profile, "bootstrap", "sessions")}
	case strings.HasPrefix(path, "/api/profiles/") && r.Method == http.MethodDelete:
		return []liveUpdate{update("", "bootstrap", "statistics")}
	case path == "/api/profiles" || strings.HasPrefix(path, "/api/profiles/"):
		return []liveUpdate{update("", "bootstrap")}
	case path == "/api/torrents/search":
		return profileAndAdmin(profile, []string{"torrent-history"}, "statistics")
	case path == "/api/torrents/send":
		return []liveUpdate{
			update(profile, "torrent-history"),
			update("", "downloads"),
			update("", "statistics"),
		}
	case strings.HasPrefix(path, "/api/torrents/history/"):
		return []liveUpdate{update(profile, "torrent-history")}
	case strings.HasPrefix(path, "/api/torrents/downloads/"):
		// The acting tab updates control/removal state optimistically. qBittorrent
		// can briefly return the old list immediately after accepting an action, so
		// let the normal downloads refresh confirm it instead of overwriting the UI.
		return []liveUpdate{update("", "statistics")}
	}

	return nil
}
