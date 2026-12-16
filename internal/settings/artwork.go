package settings

import (
	"errors"
	"strings"
)

// Artwork credentials are deployment-wide and are only sent as provider headers.
type Artwork struct {
	TMDB   string `json:"tmdb"`
	Fanart string `json:"fanart"`
}

func (a Artwork) Configured() bool { return a.TMDB != "" || a.Fanart != "" }

func (a *Artwork) Merge(current Artwork, clear map[string]bool) error {
	for key := range clear {
		if key != "tmdb" && key != "fanart" {
			return errors.New("unknown artwork credential")
		}
	}
	merge := func(value, saved string, remove bool) string {
		if remove {
			return ""
		}
		if value = strings.TrimSpace(value); value == "" {
			return saved
		}
		return value
	}
	a.TMDB = merge(a.TMDB, current.TMDB, clear["tmdb"])
	a.Fanart = merge(a.Fanart, current.Fanart, clear["fanart"])
	for _, value := range []string{a.TMDB, a.Fanart} {
		if len(value) > 4096 || strings.IndexFunc(value, func(r rune) bool { return r < 33 || r > 126 }) >= 0 {
			return errors.New("invalid artwork credential")
		}
	}
	return nil
}
