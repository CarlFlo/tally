package auth

import (
	"context"
	"errors"
	"net/http"
	"time"
)

func (s *Service) Change(ctx context.Context, w http.ResponseWriter, r *http.Request, session Session, current, password string) error {
	if e := s.Policy(password); e != nil {
		return e
	}
	method, e := s.ProfileAuthMethod(ctx, session.Profile)
	if e != nil {
		return e
	}
	setup := method == ProfileAuthNone && !session.Restricted
	if !session.Restricted && method != ProfileAuthNone {
		if err := s.Reauthenticate(ctx, session.Profile, current); err != nil {
			if errors.Is(err, ErrIncorrectPassword) {
				return ErrCurrentPasswordIncorrect
			}
			return err
		}
	}

	hash, e := s.HashPassword(ctx, password)
	if e != nil {
		return e
	}
	tx, e := s.DB.BeginTx(ctx, nil)
	if e != nil {
		return e
	}
	defer tx.Rollback()
	// Hashing happens outside the transaction. A reset or revocation while
	// hashing must prevent this request from replacing the new credential.
	now := time.Now()
	query := `UPDATE local_credentials SET hash=?,must_change=0
		WHERE profile_id=?`
	if setup {
		query = `INSERT INTO local_credentials(hash,profile_id,must_change)
			SELECT ?, p.id, 0 FROM profiles p
			WHERE p.id=? AND ` + ProfileAuthSQL + `='none'`
	}
	query += ` AND EXISTS (
			SELECT 1 FROM sessions WHERE id=? AND profile_id=? AND restricted=?
			AND expires_at>? AND last_seen>?
		)`
	result, e := tx.ExecContext(ctx, query, hash, session.Profile, session.ID, session.Profile, session.Restricted,
		now.Unix(), now.Add(-s.Config.SessionIdle).Unix())
	if e != nil {
		return e
	}
	if n, err := result.RowsAffected(); err != nil {
		return err
	} else if n != 1 {
		return ErrSessionExpired
	}
	if setup {
		if _, e = tx.ExecContext(ctx, "UPDATE profiles SET auth_method='password' WHERE id=?", session.Profile); e != nil {
			return e
		}
	}
	if _, e = tx.ExecContext(ctx, "DELETE FROM sessions WHERE profile_id=?", session.Profile); e != nil {
		return e
	}
	return s.issueSession(ctx, tx, w, r, session.Profile, false)
}
