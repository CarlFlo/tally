package api

import (
	"net/http"

	"github.com/CarlFlo/tally/internal/auth"
)

const profileListSQL = `
	SELECT id,display_name,avatar,locale,is_admin,auth_method,(auth_method='password') AS has_password FROM (
		SELECT p.id,p.display_name,p.avatar,p.locale,r.is_admin,p.created_at,` + auth.ProfileAuthSQL + ` AS auth_method
		FROM profiles p JOIN profile_roles r ON r.profile_id=p.id
	) ORDER BY created_at,id`

func (s *Server) profiles(w http.ResponseWriter, r *http.Request, _ auth.Session) error {
	rows, e := s.DB.Rows(r.Context(), profileListSQL)
	if e != nil {
		return e
	}
	jsonResponse(w, 200, rows)
	return nil
}
