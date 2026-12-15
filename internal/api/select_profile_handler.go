package api

import (
	"errors"
	"net/http"

	"github.com/CarlFlo/tally/internal/auth"
)

func (s *Server) selectProfile(w http.ResponseWriter, r *http.Request, _ auth.Session) error {
	var in struct{ Profile string }
	if e := decode(r, &in); e != nil {
		return e
	}
	session, err := s.optionalSession(r)
	if err != nil {
		return err
	}
	if session.Profile != "" && session.Profile != in.Profile {
		return apiError{409, "sign out before choosing another profile"}
	}
	if err := s.Auth.SelectProfile(r.Context(), w, r, in.Profile); err != nil {
		switch {
		case errors.Is(err, auth.ErrProfileNotFound):
			return apiError{404, "profile no longer exists"}
		case errors.Is(err, auth.ErrPasswordRequired):
			return apiError{403, err.Error()}
		default:
			return err
		}
	}
	jsonResponse(w, 200, map[string]bool{"ok": true})
	return nil
}
