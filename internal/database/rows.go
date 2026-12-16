package database

import (
	"context"
)

func (s *Store) Rows(ctx context.Context, query string, args ...any) ([]map[string]any, error) {
	rows, e := s.QueryContext(ctx, query, args...)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	cols, e := rows.Columns()
	if e != nil {
		return nil, e
	}
	out := make([]map[string]any, 0)
	if !rows.Next() {
		return out, rows.Err()
	}
	// Scan overwrites each slot. Only the values copied into the row map escape.
	v := make([]any, len(cols))
	ptr := make([]any, len(cols))
	for i := range v {
		ptr[i] = &v[i]
	}
	for {
		if e = rows.Scan(ptr...); e != nil {
			return nil, e
		}
		r := make(map[string]any, len(cols))
		for i, k := range cols {
			if b, ok := v[i].([]byte); ok {
				r[k] = string(b)
			} else {
				r[k] = v[i]
			}
		}
		out = append(out, r)
		if !rows.Next() {
			return out, rows.Err()
		}
	}
}
