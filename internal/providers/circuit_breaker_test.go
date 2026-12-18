package providers

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestCircuitOpensAndControlledProbeRecovers(t *testing.T) {
	c := control(t)
	started, release := make(chan struct{}), make(chan struct{})
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch calls.Add(1) {
		case 1, 2, 3, 4, 5:
			w.WriteHeader(500)
		case 6:
			close(started)
			<-release
			w.Write([]byte("ok"))
		default:
			t.Error("extra provider call during recovery")
		}
	}))
	defer server.Close()
	unblock := sync.OnceFunc(func() { close(release) })
	defer unblock()
	req := Request{Provider: "circuit", URL: server.URL}
	for i := 0; i < 5; i++ {
		_, _ = c.Do(t.Context(), req)
	}
	s := c.State("circuit")
	s.mu.Lock()
	mode := s.mode
	s.mu.Unlock()
	if mode != "open" {
		t.Fatal("circuit did not open")
	}
	_, _ = c.Do(t.Context(), req)
	if calls.Load() != 5 {
		t.Fatal("open circuit made request")
	}
	s.mu.Lock()
	s.blocked = time.Now().Add(-time.Second)
	s.mu.Unlock()
	done := make(chan error, 1)
	go func() { _, err := c.Do(t.Context(), req); done <- err }()
	select {
	case <-started:
	case err := <-done:
		t.Fatalf("probe ended before reaching provider: %v", err)
	case <-time.After(3 * time.Second):
		t.Fatal("probe did not start")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 3*time.Second)
	defer cancel()
	_, err := c.Do(ctx, Request{Provider: req.Provider, URL: server.URL + "/other"})
	if err == nil || !strings.Contains(err.Error(), "probe in progress") {
		t.Errorf("competing request during recovery: %v", err)
	}
	unblock()
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.mode != "healthy" {
		t.Fatal("probe did not recover")
	}
}
