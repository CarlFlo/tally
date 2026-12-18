package providers

import (
	"context"
	"log/slog"
	"time"
)

func (c *Coordinator) statisticsChanged() {
	if c.OnStatisticsChange != nil {
		c.OnStatisticsChange()
	}
}

func (c *Coordinator) Avoid(provider, trigger, entity, reason string) {
	c.record(Request{Provider: provider, Trigger: trigger, Entity: entity}, 0, reason, 0, 0)
}

// A response can fail after headers arrive, even with a 2xx status.
func (c *Coordinator) recordAttempt(r Request, status int, err error, revalidated bool, retry int, elapsed time.Duration) {
	reason := "request"
	if err != nil && status != 0 {
		reason = "response error"
	} else if revalidated {
		reason = "conditional cache hit"
	}
	c.record(r, status, reason, retry, elapsed)
}

func (c *Coordinator) record(r Request, status int, reason string, retry int, d time.Duration) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	now := time.Now()
	tx, e := c.db.BeginTx(ctx, nil)
	if e != nil {
		slog.Error("begin request telemetry", "error", e)
		return
	}
	defer tx.Rollback()
	_, e = tx.ExecContext(ctx, "INSERT INTO provider_requests(provider,trigger,entity,job_id,status_code,reason,retry_count,duration_ms,created_at) VALUES(?,?,?,?,?,?,?,?,?)", r.Provider, r.Trigger, r.Entity, r.JobID, status, reason, retry, d.Milliseconds(), now.Unix())
	if e != nil {
		slog.Error("record request", "error", e)
		return
	}
	conditional := reason == "conditional cache hit"
	call := conditional || reason == "request" || reason == "response error"
	success := conditional || (reason == "request" && status >= 200 && status < 300)
	// Preserve the stored definition across upgrades. Statistics subtracts
	// revalidations when counting checks that made no network request.
	avoided := !call || conditional
	_, e = tx.ExecContext(ctx, `INSERT INTO provider_request_aggregates VALUES(?,?,?,?,?,?,?,?,?,?,?)
		ON CONFLICT(day,provider) DO UPDATE SET
		requests=requests+excluded.requests, successes=successes+excluded.successes,
		failures=failures+excluded.failures, retries=retries+excluded.retries,
		rate_limited=rate_limited+excluded.rate_limited, cache_hits=cache_hits+excluded.cache_hits,
		conditional_hits=conditional_hits+excluded.conditional_hits, avoided=avoided+excluded.avoided,
		latency_ms=latency_ms+excluded.latency_ms`,
		now.UTC().Format(time.DateOnly), r.Provider, call, success, call && !success,
		call && retry > 0, status == 429, reason == "fresh cache", conditional, avoided, d.Milliseconds())
	if e != nil {
		slog.Error("aggregate request", "error", e)
		return
	}
	if e = tx.Commit(); e != nil {
		slog.Error("commit request telemetry", "error", e)
		return
	}
	c.statisticsChanged()
	slog.Debug("provider request", "provider", r.Provider, "trigger", r.Trigger, "entity", r.Entity, "job_id", r.JobID, "status_code", status, "reason", reason, "retry_count", retry, "duration_ms", d.Milliseconds())
}
