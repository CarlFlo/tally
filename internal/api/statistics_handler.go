package api

import (
	"net/http"
	"time"

	"github.com/CarlFlo/tally/internal/auth"
)

// Limit history before resolving titles. Shared metadata records use Tally's
// show ID, while TVmaze calls use the external show ID.
func recentProviderRequests(where string) string {
	return `
	SELECT r.*, CASE WHEN r.trigger IN ('image_cache','artwork_match') AND substr(r.entity,1,6)='title:'
		THEN substr(r.entity,7) ELSE COALESCE(s.name,'') END AS show_name
	FROM (SELECT * FROM provider_requests` + where + ` ORDER BY id DESC LIMIT ?) r
	LEFT JOIN external_ids x ON r.provider='tvmaze' AND r.reason!='shared metadata'
		AND x.provider='tvmaze' AND x.kind='show' AND x.external_id=r.entity
	LEFT JOIN shows s ON r.provider='tvmaze' AND s.id=CASE
		WHEN r.reason='shared metadata' THEN r.entity ELSE x.internal_id END
	ORDER BY r.id DESC`
}

func (s *Server) statistics(w http.ResponseWriter, r *http.Request, _ auth.Session) error {
	query := r.URL.Query()
	requestLimit, err := rowLimit(query.Get("request_limit"))
	if err != nil {
		return err
	}
	scanLimit, err := rowLimit(query.Get("scan_limit"))
	if err != nil {
		return err
	}

	history, args, err := filteredRequests(query, requestLimit)
	if err != nil {
		return err
	}

	// Include today and 29 preceding UTC days. A conditional hit saved the
	// download but still contacted the provider, so count that attempt once.
	today := time.Now().UTC()
	first, last := today.AddDate(0, 0, -29).Format(time.DateOnly), today.Format(time.DateOnly)
	summary, err := s.DB.Rows(r.Context(), `
		SELECT provider, SUM(requests) AS requests, SUM(successes) AS successes,
			SUM(failures) AS failures, SUM(retries) AS retries, SUM(rate_limited) AS rate_limited,
			SUM(cache_hits) AS cache_hits, SUM(conditional_hits) AS conditional_hits,
			SUM(avoided-conditional_hits) AS avoided,
			COALESCE(SUM(latency_ms)/NULLIF(SUM(requests),0),0) AS average_latency
		FROM provider_request_aggregates WHERE day BETWEEN ? AND ? GROUP BY provider`, first, last)
	if err != nil {
		return err
	}
	daily, err := s.DB.Rows(r.Context(), `
		SELECT day, SUM(requests) AS requests, SUM(avoided-conditional_hits) AS avoided
		FROM provider_request_aggregates WHERE day BETWEEN ? AND ? GROUP BY day ORDER BY day`, first, last)
	if err != nil {
		return err
	}
	states, err := s.DB.Rows(r.Context(), "SELECT * FROM provider_state ORDER BY provider")
	if err != nil {
		return err
	}
	requests, err := s.DB.Rows(r.Context(), history, args...)
	if err != nil {
		return err
	}
	due, err := s.DB.Rows(r.Context(), `
		SELECT id,name,next_check_at FROM shows
		WHERE EXISTS(SELECT 1 FROM profile_shows f WHERE f.show_id=shows.id)
		ORDER BY next_check_at, id LIMIT ?`, scanLimit)
	if err != nil {
		return err
	}
	jsonResponse(w, 200, map[string]any{
		"through_day": last, "summary": summary, "daily": daily, "states": states,
		"requests": requests, "next_scans": due,
	})
	return nil
}
