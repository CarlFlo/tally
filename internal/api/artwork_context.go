package api

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"fmt"
	"strings"

	"github.com/CarlFlo/tally/internal/auth"
	"github.com/CarlFlo/tally/internal/metadata"
)

const artworkTitlePrefix = "title:"

func artworkEntity(title string) string {
	if title == "" {
		return ""
	}
	return artworkTitlePrefix + title
}

func artworkPosterTarget(ids metadata.ShowIDs) string {
	return fmt.Sprintf("poster %q %q", ids.TVDB, ids.IMDB)
}

// Keep display context tied to a server-supplied result. An unsigned title
// from an image query would let any profile write arbitrary text to history.
func (s *Server) artworkContext(profile, target, title string) string {
	title = strings.Join(strings.Fields(title), " ")
	if title == "" || len(title) > 512 {
		return ""
	}
	payload := base64.RawURLEncoding.EncodeToString([]byte(title))
	return payload + "." + s.signArtworkContext(profile, target, payload)
}

func (s *Server) artworkTitle(profile, target, token string) string {
	payload, signature, ok := strings.Cut(token, ".")
	if !ok || len(payload) > base64.RawURLEncoding.EncodedLen(512) ||
		len(signature) != base64.RawURLEncoding.EncodedLen(sha256.Size) ||
		!hmac.Equal([]byte(signature), []byte(s.signArtworkContext(profile, target, payload))) {
		return ""
	}
	title, err := base64.RawURLEncoding.DecodeString(payload)
	if err != nil {
		return ""
	}
	return string(title)
}

func (s *Server) signArtworkContext(profile, target, payload string) string {
	s.artworkKeyOnce.Do(func() { s.artworkKey = auth.Token() })
	mac := hmac.New(sha256.New, []byte(s.artworkKey))
	fmt.Fprintf(mac, "%q %q %s", profile, target, payload)
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}
