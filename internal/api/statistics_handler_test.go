package api

import (
	"encoding/json"
	"net/http"
	"slices"
	"strconv"
	"testing"
)

type statisticsCounts struct{ Requests, Avoided int }

type statisticsResult struct {
	Summary, Daily []statisticsCounts
	Requests       []struct {
		ID       int
		Provider string
		Name     string `json:"show_name"`
	}
	Scans []struct{ ID string } `json:"next_scans"`
}

func readStatistics(t *testing.T, h http.Handler, query string) statisticsResult {
	t.Helper()
	response := request(t, h, "GET", "/api/statistics"+query, nil)
	expect(t, response, http.StatusOK)
	var data statisticsResult
	if err := json.Unmarshal(response.Body.Bytes(), &data); err != nil {
		t.Fatal(err)
	}
	return data
}

func TestRecentRequestProviderGroups(t *testing.T) {
	s, h, _ := testServer(t, "disabled")
	providers := []string{"tmdb", "fanart", "tvmaze"}
	for _, provider := range providers {
		for _, id := range []string{provider, provider + "-images"} {
			_, err := s.DB.Exec("INSERT INTO provider_requests(provider,trigger,entity,status_code,reason,duration_ms,created_at) VALUES(?,'image_cache','',200,'request',1,1)", id)
			if err != nil {
				t.Fatal(err)
			}
		}
	}
	for _, provider := range providers {
		for _, filter := range []string{provider, provider + "-images"} {
			data := readStatistics(t, h, "?request_provider="+filter)
			if len(data.Requests) != 2 || data.Requests[0].Provider != provider+"-images" ||
				data.Requests[1].Provider != provider {
				t.Errorf("filter %s returned %v", filter, data.Requests)
			}
		}
	}
}

func TestStatisticsListLimitsAndRequestFilters(t *testing.T) {
	s, h, _ := testServer(t, "disabled")
	_, err := s.DB.Exec(`
		INSERT INTO provider_requests(provider,trigger,entity,status_code,reason,retry_count,duration_ms,created_at) VALUES
			('tmdb','artwork_match','title:Example',200,'request',0,2,1),
			('tmdb','image_cache','title:Example',0,'fresh cache',0,0,2),
			('tmdb','image_cache','title:Example',304,'conditional cache hit',0,4,3),
			('tmdb','image_cache','title:Example',200,'response error',1,5,4),
			('tmdb','artwork_test','',429,'request',0,5,5),
			('fanart','image_cache','',0,'provider backoff',0,0,6);
		INSERT INTO provider_request_aggregates(day,provider,requests) VALUES(date('now'),'tmdb',4);
		WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<105)
		INSERT INTO shows(id,name,next_check_at) SELECT n,'Show ' || n,106-n FROM seq;
		INSERT INTO profile_shows(profile_id,show_id,added_at) SELECT 'profile-admin',id,1 FROM shows;
		INSERT INTO provider_requests(provider,trigger,entity,status_code,reason,duration_ms,created_at)
			SELECT 'tvmaze','user_search','',200,'request',1,7 FROM shows;`)
	if err != nil {
		t.Fatal(err)
	}
	// All six filter matches precede the 105 newer search requests.
	data := readStatistics(t, h, "")
	if len(data.Requests) != 100 || len(data.Scans) != 100 {
		t.Fatalf("got %d requests and %d checks, want 100 each", len(data.Requests), len(data.Scans))
	}
	for i, row := range data.Requests {
		if row.ID != 111-i || data.Scans[i].ID != strconv.Itoa(105-i) {
			t.Fatalf("row %d: request %d, check %s out of order", i, row.ID, data.Scans[i].ID)
		}
	}
	for _, tc := range []struct {
		query string
		want  []int
	}{
		{"request_provider=tmdb&request_activity=artwork", []int{4, 3, 2, 1}},
		{"request_result=cached", []int{3, 2}},
		{"request_result=local", []int{6, 2}},
		{"request_result=paused", []int{6}},
		{"request_result=retry", []int{4}},
		{"request_result=rateLimited", []int{5}},
		{"request_provider=tmdb&request_result=failed", []int{5, 4}},
		{"request_provider=tmdb&request_result=failed&request_result_not=1", []int{3, 2, 1}},
		{"request_activity=artwork&request_result=success", []int{1}},
		{"request_activity=tests&request_result=all&request_result_not=1", []int{5}},
	} {
		data := readStatistics(t, h, "?"+tc.query)
		var ids []int
		for _, row := range data.Requests {
			ids = append(ids, row.ID)
		}
		if !slices.Equal(ids, tc.want) || len(data.Summary) != 1 || data.Summary[0].Requests != 4 {
			t.Errorf("%s: got %v and summary %v", tc.query, ids, data.Summary)
		}
	}
	for _, key := range []string{"request_limit", "scan_limit"} {
		expect(t, request(t, h, "GET", "/api/statistics?"+key+"=-1", nil), 400)
		expect(t, request(t, h, "GET", "/api/statistics?"+key+"=101", nil), 400)
	}
	for _, key := range []string{"request_provider", "request_activity", "request_result", "request_result_not"} {
		expect(t, request(t, h, "GET", "/api/statistics?"+key+"=invalid", nil), 400)
		expect(t, request(t, h, "PATCH", "/api/preferences", map[string]any{key: "invalid"}), 400)
	}
}

func TestStatisticsWindowAndShowNames(t *testing.T) {
	s, h, _ := testServer(t, "disabled")
	_, err := s.DB.Exec(`
		INSERT INTO shows(id,name) VALUES ('internal','Example Show');
		INSERT INTO external_ids VALUES ('tvmaze','show','7','internal');
		INSERT INTO provider_requests(provider,trigger,entity,status_code,reason,duration_ms,created_at) VALUES
			('tvmaze','scheduled_refresh','7',200,'request',30,1),
			('tvmaze','user_add','internal',0,'shared metadata',0,2),
			('jackett','torrent_search','7',200,'request',20,3),
			('tvmaze','user_add','8',404,'request',30,4),
			('fanart','image_cache','title:Example Show',0,'fresh cache',0,5),
			('tvmaze-images','image_cache','title:Unfollowed Show',200,'request',25,6),
			('tmdb-images','image_cache','',200,'request',25,7),
			('tmdb','image_cache','7',200,'request',25,8);
		INSERT INTO provider_request_aggregates(day,provider,requests,avoided,conditional_hits) VALUES
			(date('now','-30 days'),'tvmaze',100,0,0),
			(date('now','-29 days'),'tvmaze',2,3,1),
			(date('now'),'tvmaze',1,0,0),
			(date('now','+1 day'),'tvmaze',100,0,0);
		INSERT INTO profiles(id,display_name,avatar,created_at) VALUES('member','Member','mint',1);`)
	if err != nil {
		t.Fatal(err)
	}
	expect(t, request(t, h, "GET", "/api/statistics", nil, &http.Cookie{Name: "tally_profile", Value: "member"}), 403)
	result := readStatistics(t, h, "")
	if len(result.Summary) != 1 || result.Summary[0] != (statisticsCounts{3, 2}) ||
		len(result.Daily) != 2 || result.Daily[0] != (statisticsCounts{2, 2}) || result.Daily[1] != (statisticsCounts{1, 0}) {
		t.Fatalf("unexpected 30-day totals: %+v", result)
	}
	if len(result.Requests) != 8 {
		t.Fatalf("unexpected requests: %+v", result.Requests)
	}
	for i, name := range []string{"", "", "Unfollowed Show", "Example Show", "", "", "Example Show", "Example Show"} {
		if row := result.Requests[i]; row.ID != 8-i || row.Name != name {
			t.Errorf("request %d: %+v, want %q", i, row, name)
		}
	}
}
