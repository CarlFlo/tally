package api

import (
	"net/url"
	"strings"
)

// Only these fixed predicates can enter the history query. Provider values
// are bound separately.
var requestActivities = map[string]string{
	"artwork":        "trigger IN ('image_cache','artwork_match')",
	"metadata":       "trigger IN ('scheduled_refresh','manual_refresh','user_add')",
	"discovery":      "trigger IN ('user_search','show_suggestions')",
	"torrent_search": "trigger='torrent_search'",
	"downloads":      "trigger IN ('torrent_send','torrent_file','download_client','download_status','download_files','download_category','download_add','download_start','download_stop','download_delete')",
	"tests":          "trigger IN ('connection_test','artwork_test')",
	"notification":   "trigger='notification'",
}

var requestResults = map[string]string{
	"success":     "reason='request' AND status_code BETWEEN 200 AND 299",
	"failed":      "reason='response error' OR (reason='request' AND status_code NOT BETWEEN 200 AND 299)",
	"cached":      "reason IN ('fresh cache','conditional cache hit')",
	"local":       "reason IN ('fresh cache','shared metadata','duplicate/coalesced','not due','provider backoff')",
	"paused":      "reason='provider backoff'",
	"rateLimited": "status_code=429",
	"retry":       "retry_count>0 AND reason IN ('request','response error','conditional cache hit')",
}

func validRequestFilter(key, value string) bool {
	if value == "all" {
		return true
	}
	switch key {
	case "request_provider":
		switch value {
		case "tvmaze", "tvmaze-images", "tmdb", "tmdb-images", "fanart", "fanart-images", "jackett", "qbittorrent", "webhook":
			return true
		}
	case "request_activity":
		return requestActivities[value] != ""
	case "request_result":
		return requestResults[value] != ""
	}
	return false
}

func filteredRequests(query url.Values, limit int) (string, []any, error) {
	for _, key := range []string{"request_provider", "request_activity", "request_result"} {
		if query.Has(key) && !validRequestFilter(key, query.Get(key)) {
			return "", nil, bad("invalid request filter")
		}
	}
	exclude := query.Get("request_result_not")
	if exclude != "" && exclude != "0" && exclude != "1" {
		return "", nil, bad("invalid request result mode")
	}
	var predicates []string
	var args []any
	if provider := query.Get("request_provider"); provider != "" && provider != "all" {
		switch provider = strings.TrimSuffix(provider, "-images"); provider {
		case "tmdb", "fanart", "tvmaze":
			predicates = append(predicates, "provider IN (?, ?)")
			args = append(args, provider, provider+"-images")
		default:
			predicates = append(predicates, "provider=?")
			args = append(args, provider)
		}
	}
	if activity := requestActivities[query.Get("request_activity")]; activity != "" {
		predicates = append(predicates, activity)
	}
	if result := requestResults[query.Get("request_result")]; result != "" {
		result = "(" + result + ")"
		if exclude == "1" {
			result = "NOT " + result
		}
		predicates = append(predicates, result)
	}
	where := ""
	if len(predicates) > 0 {
		where = " WHERE " + strings.Join(predicates, " AND ")
	}
	return recentProviderRequests(where), append(args, limit), nil
}
