package providers

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func waitForSharedCallers(t *testing.T, c *Coordinator, count int) {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for {
		c.flightMu.Lock()
		waiters := 0
		for _, f := range c.flights {
			waiters += f.waiters
		}
		joined := len(c.flights) == 1 && waiters == count
		c.flightMu.Unlock()
		if joined {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("expected %d callers on one shared request, saw %d callers", count, waiters)
		}
		time.Sleep(time.Millisecond)
	}
}

func TestSharedRequestCancelsAfterLastWaiter(t *testing.T) {
	c := control(t)
	started, stopped := make(chan struct{}), make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		close(started)
		<-r.Context().Done()
		close(stopped)
	}))
	defer server.Close()
	req := Request{Provider: "test", URL: server.URL, TTL: time.Hour}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	done := make(chan error, 1)
	go func() { _, err := c.Do(ctx, req); done <- err }()
	select {
	case <-started:
	case <-time.After(time.Second):
		t.Fatal("request did not start")
	}
	second, cancelSecond := context.WithCancel(context.Background())
	defer cancelSecond()
	other := make(chan error, 1)
	go func() { _, err := c.Do(second, req); other <- err }()
	waitForSharedCallers(t, c, 2)
	cancel()
	if err := <-done; !errors.Is(err, context.Canceled) {
		t.Fatalf("first caller: %v", err)
	}
	select {
	case <-stopped:
		t.Fatal("cancelled work still needed by second caller")
	default:
	}
	cancelSecond()
	if err := <-other; !errors.Is(err, context.Canceled) {
		t.Fatalf("second caller: %v", err)
	}
	select {
	case <-stopped:
	case <-time.After(time.Second):
		t.Fatal("orphaned downstream request")
	}
}

func TestSharedRequestBoundsOutstandingWork(t *testing.T) {
	c := control(t)
	c.flightActive = 64
	_, err := c.Do(context.Background(), Request{Provider: "test", URL: "http://127.0.0.1:1", TTL: time.Hour})
	if err == nil || err.Error() != "provider request queue is full; try again later" {
		t.Fatalf("expected admission rejection, got %v", err)
	}
	if len(c.flights) != 0 {
		t.Fatal("rejected request started work")
	}
}
