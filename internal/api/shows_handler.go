package api

import (
	"net/http"

	"github.com/CarlFlo/tally/internal/auth"
)

func (s *Server) showPresence(w http.ResponseWriter, r *http.Request, session auth.Session) error {
	var followed bool
	err := s.DB.QueryRowContext(r.Context(),
		"SELECT EXISTS(SELECT 1 FROM profile_shows WHERE profile_id=?)", session.Profile,
	).Scan(&followed)
	if err != nil {
		return err
	}
	jsonResponse(w, http.StatusOK, map[string]bool{"has_shows": followed})
	return nil
}

func (s *Server) shows(w http.ResponseWriter, r *http.Request, session auth.Session) error {
	rows, e := s.DB.Rows(r.Context(), `
		WITH progress AS (
			SELECT f.show_id, f.added_at, f.favorite,
				COUNT(e.id) AS episode_count,
				COUNT(*) FILTER (WHERE p.watched=1) AS watched_count,
				COUNT(*) FILTER (WHERE `+episodeReleased+`) AS aired_count,
				COUNT(*) FILTER (WHERE COALESCE(p.watched,0)=0 AND `+episodeReleased+`) AS aired_unwatched,
				MIN(e.airdate) FILTER (WHERE e.airdate>=date('now')) AS next_episode
			FROM profile_shows f
			LEFT JOIN episodes e ON e.show_id=f.show_id
			LEFT JOIN profile_episode_state p ON p.episode_id=e.id AND p.profile_id=f.profile_id
			WHERE f.profile_id=?
			GROUP BY f.show_id
		)
		SELECT s.*, p.added_at, p.favorite, p.episode_count, p.watched_count,
			p.aired_count, p.aired_unwatched, p.next_episode
		FROM progress p JOIN shows s ON s.id=p.show_id
		ORDER BY s.name COLLATE NOCASE`, session.Profile)
	if e != nil {
		return e
	}
	jsonResponse(w, 200, rows)
	return nil
}
