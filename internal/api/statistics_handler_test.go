package api

import (
	"encoding/json"
	"net/http"
	"testing"
)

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
	expect(t, request(t, h, "GET", "/api/statistics?scan_limit=-1", nil), 400)
	response := request(t, h, "GET", "/api/statistics", nil)
	expect(t, response, 200)
	type counts struct{ Requests, Avoided int }
	var result struct {
		Summary  []counts
		Daily    []counts
		Requests []struct {
			ID   int
			Name string `json:"show_name"`
		}
	}
	if err := json.Unmarshal(response.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if len(result.Summary) != 1 || result.Summary[0] != (counts{3, 2}) ||
		len(result.Daily) != 2 || result.Daily[0] != (counts{2, 2}) || result.Daily[1] != (counts{1, 0}) {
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
