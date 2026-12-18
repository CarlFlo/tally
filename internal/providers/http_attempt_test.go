package providers

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

func TestSizeLimitNoRedirectAndErrorsRedactSecrets(t *testing.T) {
	c := control(t)
	var targetCalls atomic.Int32
	target := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { targetCalls.Add(1) }))
	defer target.Close()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/redirect" {
			http.Redirect(w, r, target.URL, 302)
			return
		}
		w.Write([]byte(strings.Repeat("x", 100)))
	}))
	defer server.Close()
	if _, e := c.Do(context.Background(), Request{Provider: "size", URL: server.URL + "?apikey=TOPSECRET", MaxBytes: 5}); e == nil || strings.Contains(e.Error(), "TOPSECRET") {
		t.Fatal("unsafe size error")
	}
	if _, e := c.Do(context.Background(), Request{Provider: "redirect", URL: server.URL + "/redirect"}); e == nil {
		t.Fatal("redirect accepted")
	}
	if targetCalls.Load() != 0 {
		t.Fatal("redirect followed")
	}
	for _, provider := range []string{"size", "redirect"} {
		var successes, failures int
		if err := c.db.QueryRow("SELECT successes,failures FROM provider_request_aggregates WHERE provider=?", provider).Scan(&successes, &failures); err != nil || successes != 0 || failures != 1 {
			t.Fatalf("%s: successes=%d failures=%d err=%v", provider, successes, failures, err)
		}
	}
}

func TestTelemetryRollsBackWhenAggregationFails(t *testing.T) {
	c := control(t)
	c.OnStatisticsChange = func() { t.Error("rolled back telemetry published a change") }
	if _, err := c.db.Exec(`CREATE TRIGGER reject_aggregate BEFORE INSERT ON provider_request_aggregates
		BEGIN SELECT RAISE(ABORT, 'fixture failure'); END`); err != nil {
		t.Fatal(err)
	}
	c.Avoid("tvmaze", "user_add", "example", "shared metadata")
	var count int
	if err := c.db.QueryRow("SELECT COUNT(*) FROM provider_requests").Scan(&count); err != nil || count != 0 {
		t.Fatalf("partial request history: count=%d err=%v", count, err)
	}
}

func TestStatisticsChangesFollowCommittedWrites(t *testing.T) {
	c := control(t)
	var changes int
	c.OnStatisticsChange = func() {
		changes++
		var count int
		if err := c.db.QueryRow("SELECT COUNT(*) FROM provider_requests").Scan(&count); err != nil || count != 1 {
			t.Errorf("history at notification: count=%d err=%v", count, err)
		}
	}
	c.Avoid("tvmaze", "user_add", "example", "shared metadata")
	if changes != 1 {
		t.Fatalf("local request published %d changes", changes)
	}
	c.failure("tvmaze", c.State("tvmaze"))
	if changes != 2 {
		t.Fatalf("missing provider state update, got %d changes", changes)
	}
}

func TestInvalidRequestDoesNotEnterRetryOrFailureAccounting(t *testing.T) {
	c := control(t)
	c.retries = 3
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { calls.Add(1) }))
	defer server.Close()
	if _, err := c.Do(context.Background(), Request{Provider: "invalid", URL: server.URL, Method: "bad\nmethod"}); err == nil {
		t.Fatal("invalid request was accepted")
	}
	var records int
	if err := c.db.QueryRow("SELECT COUNT(*) FROM provider_requests WHERE provider='invalid'").Scan(&records); err != nil {
		t.Fatal(err)
	}
	if calls.Load() != 0 || records != 0 || c.State("invalid").failures != 0 {
		t.Fatal("request construction error was retried or counted as a provider failure")
	}
}
