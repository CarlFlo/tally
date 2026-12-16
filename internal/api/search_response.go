package api

import (
	"encoding/json"
	"net/http"

	"github.com/CarlFlo/tally/internal/auth"
	"github.com/CarlFlo/tally/internal/metadata"
)

type searchMatch struct {
	Show     *metadata.Show `json:"show"`
	Followed bool           `json:"followed"`
}

func (s *Server) writeSearchResults(w http.ResponseWriter, r *http.Request, session auth.Session, results []metadata.SearchResult) error {
	matches := make([]searchMatch, len(results))
	if len(results) > 0 {
		ids := make([]int, len(results))
		for i := range results {
			matches[i].Show = &results[i].Show
			ids[i] = results[i].Show.ID
		}
		if err := s.markFollowed(r, session.Profile, ids, matches); err != nil {
			return err
		}
	}
	jsonResponse(w, http.StatusOK, matches)
	return nil
}

// json_each returns the original array index as key. Look up only the returned
// TVmaze IDs, keeping provider order and any repeated matches intact.
func (s *Server) markFollowed(r *http.Request, profile string, ids []int, matches []searchMatch) error {
	data, err := json.Marshal(ids)
	if err != nil {
		return err
	}
	rows, err := s.DB.QueryContext(r.Context(), `
		SELECT candidate.key FROM json_each(?) AS candidate
		WHERE EXISTS (
			SELECT 1 FROM profile_shows
			WHERE profile_id=? AND show_id=(
				SELECT internal_id FROM external_ids WHERE provider='tvmaze'
				AND kind='show' AND external_id=CAST(candidate.value AS TEXT)
			)
		)`, string(data), profile)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var index int
		if err := rows.Scan(&index); err != nil {
			return err
		}
		matches[index].Followed = true
	}
	return rows.Err()
}
