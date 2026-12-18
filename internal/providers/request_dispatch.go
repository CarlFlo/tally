package providers

import (
	"context"
	"errors"
	"net/http"
	"strconv"

	"github.com/CarlFlo/tally/internal/config"
)

type jobIDKey struct{}

// WithJobID links provider telemetry to a job across provider adapters.
func WithJobID(ctx context.Context, id string) context.Context {
	return context.WithValue(ctx, jobIDKey{}, id)
}

func (c *Coordinator) Do(ctx context.Context, r Request) (Response, error) {
	if r.JobID == "" {
		r.JobID, _ = ctx.Value(jobIDKey{}).(string)
	}
	if !c.begin() {
		return Response{}, context.Canceled
	}
	defer c.active.Done()
	ctx, cancel := context.WithCancel(ctx)
	stop := context.AfterFunc(c.ctx, cancel)
	defer stop()
	defer cancel()
	if err := config.ValidateURL(r.URL); err != nil {
		return Response{}, errors.New("invalid configured provider URL")
	}
	if r.Method == "" {
		r.Method = http.MethodGet
	}
	if r.MaxBytes == 0 {
		r.MaxBytes = 8 << 20
	}
	if r.Header == nil {
		r.Header = make(http.Header)
	}
	if err := c.ctx.Err(); err != nil {
		return Response{}, err
	}
	if r.Method != http.MethodGet || (r.TTL <= 0 && !r.Coalesce) {
		return c.perform(ctx, r)
	}
	key := cacheKey(r)
	return c.shared(ctx, key+strconv.FormatBool(r.Force), r)
}
