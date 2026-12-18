package metadata

import (
	"cmp"
	"context"
	"encoding/json"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/CarlFlo/tally/internal/providers"
)

type ArtworkClient struct{ Control providers.Requester }

type ShowIDs struct{ TVDB, IMDB string }

type ShowArtwork struct {
	Backgrounds []Artwork
	Poster      string
}

var (
	tvdbID     = regexp.MustCompile(`^[1-9][0-9]{0,9}$`)
	imdbID     = regexp.MustCompile(`^tt[0-9]{7,12}$`)
	tmdbFile   = regexp.MustCompile(`^/[a-zA-Z0-9_-]+\.(jpg|png|webp)$`)
	fanartFile = regexp.MustCompile(`^https://assets\.fanart\.tv/fanart/tv/([1-9][0-9]*)/(showbackground|show4kbackground|tvposter)/[a-zA-Z0-9_.-]+\.(jpg|png|webp)$`)
)

func (ids ShowIDs) source() (string, string) {
	if tvdbID.MatchString(ids.TVDB) {
		return ids.TVDB, "tvdb"
	}
	if imdbID.MatchString(ids.IMDB) {
		return ids.IMDB, "imdb"
	}
	return "", ""
}

// Requests with credentials only go to fixed API origins. CDN downloads use
// separate, unauthenticated requests. The coordinator caches public listings.
func artworkRequest(provider, url, entity string, headers http.Header) providers.Request {
	return providers.Request{
		Provider: provider, URL: url, Entity: entity, Trigger: "image_cache", Header: headers,
		TTL: 7 * 24 * time.Hour, NoRetry: true, MaxBytes: 2 << 20,
	}
}

func (a ArtworkClient) get(ctx context.Context, req providers.Request, out any) bool {
	if a.Control == nil || ctx.Err() != nil {
		return false
	}
	res, err := a.Control.Do(ctx, req)
	return err == nil && json.Unmarshal(res.Body, out) == nil
}

const tmdbAPI = "https://api.themoviedb.org/3"
const tmdbCDN = "https://image.tmdb.org/t/p/"

func TMDBImage(raw string) bool {
	for _, size := range []string{"original", "w500"} {
		if path, ok := strings.CutPrefix(raw, tmdbCDN+size); ok && tmdbFile.MatchString(path) {
			return true
		}
	}
	return false
}

func FanartImage(raw string) bool { return fanartFile.MatchString(raw) }

type artworkLinks interface {
	CachedArtwork(context.Context, providers.Request) []byte
	LinkArtwork(context.Context, providers.Request, providers.Request, []byte)
}

func (a ArtworkClient) TMDB(ctx context.Context, ids ShowIDs, token, entity string, posterOnly bool) ShowArtwork {
	var out ShowArtwork
	id, source := ids.source()
	if token == "" || id == "" || a.Control == nil || ctx.Err() != nil {
		return out
	}
	headers := http.Header{"Authorization": {"Bearer " + token}}
	find := artworkRequest("tmdb", tmdbAPI+"/find/"+id+"?external_source="+source+"_id", cmp.Or(entity, id), headers)
	find.Trigger = "artwork_match"
	links, _ := a.Control.(artworkLinks)
	if !posterOnly && links != nil {
		if body := links.CachedArtwork(ctx, find); body != nil {
			var images tmdbImages
			if json.Unmarshal(body, &images) == nil {
				return images.artwork(out)
			}
		}
	}
	var match struct {
		TV []struct {
			ID     int
			Poster string `json:"poster_path"`
		} `json:"tv_results"`
	}
	// Only accept one exact series match, never a similarly named movie or episode.
	res, err := a.Control.Do(ctx, find)
	if err != nil || json.Unmarshal(res.Body, &match) != nil ||
		len(match.TV) != 1 || match.TV[0].ID <= 0 {
		return out
	}
	if path := match.TV[0].Poster; tmdbFile.MatchString(path) {
		out.Poster = tmdbCDN + "w500" + path
		if posterOnly {
			return out
		}
	}
	var images tmdbImages
	series := strconv.Itoa(match.TV[0].ID)
	listing := artworkRequest("tmdb", tmdbAPI+"/tv/"+series+"/images", cmp.Or(entity, series), headers)
	if !a.get(ctx, listing, &images) {
		return out
	}
	if links != nil {
		links.LinkArtwork(ctx, find, listing, res.Body)
	}
	return images.artwork(out)
}

type tmdbImages struct {
	Backdrops, Posters []struct {
		Path          string `json:"file_path"`
		Language      string `json:"iso_639_1"`
		Width, Height int
	}
}

func (images tmdbImages) artwork(out ShowArtwork) ShowArtwork {
	for _, img := range images.Backdrops {
		if img.Language == "" && tmdbFile.MatchString(img.Path) {
			out.Backgrounds = append(out.Backgrounds, Artwork{tmdbCDN + "original" + img.Path, img.Width, img.Height})
		}
	}
	for _, img := range images.Posters {
		if out.Poster == "" && img.Width >= 500 && img.Height > img.Width && tmdbFile.MatchString(img.Path) {
			out.Poster = tmdbCDN + "w500" + img.Path
		}
	}
	return out
}

func (a ArtworkClient) Fanart(ctx context.Context, ids ShowIDs, key, entity string) ShowArtwork {
	var out ShowArtwork
	id, source := ids.source()
	if key == "" || id == "" {
		return out
	}
	// v3.2 includes dimensions, sometimes encoded as decimal strings.
	type image struct {
		URL           string
		Width, Height json.Number
		Lang          string
	}
	var images struct {
		TVDB                                       json.Number `json:"thetvdb_id"`
		ShowBackground, Show4KBackground, TVPoster []image
	}
	url := "https://webservice.fanart.tv/v3.2/tv/" + id + "?source=" + source
	if !a.get(ctx, artworkRequest("fanart", url, cmp.Or(entity, id), http.Header{"Api-Key": {key}}), &images) ||
		(source == "tvdb" && images.TVDB.String() != id) {
		return out
	}
	for _, list := range [][]image{images.Show4KBackground, images.ShowBackground, images.TVPoster} {
		for _, img := range list {
			match := fanartFile.FindStringSubmatch(img.URL)
			if match == nil || match[1] != images.TVDB.String() {
				continue
			}
			w, _ := strconv.Atoi(img.Width.String())
			h, _ := strconv.Atoi(img.Height.String())
			if match[2] == "tvposter" {
				if w >= 500 && h > w && (out.Poster == "" || img.Lang == "en") {
					out.Poster = img.URL
					if img.Lang == "en" {
						break
					}
				}
			} else {
				out.Backgrounds = append(out.Backgrounds, Artwork{img.URL, w, h})
			}
		}
	}
	return out
}
