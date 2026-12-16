package database

import "testing"

func TestRowsRetainIndependentValues(t *testing.T) {
	db, err := Open(t.Context(), t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	rows, err := db.Rows(t.Context(), "SELECT 1 AS id, x'6162' AS data UNION ALL SELECT 2, NULL")
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 2 || rows[0]["id"] != int64(1) || rows[0]["data"] != "ab" || rows[1]["id"] != int64(2) || rows[1]["data"] != nil {
		t.Fatalf("unexpected rows: %#v", rows)
	}
}

func BenchmarkRows100(b *testing.B) {
	db, err := Open(b.Context(), b.TempDir())
	if err != nil {
		b.Fatal(err)
	}
	defer db.Close()
	_, err = db.Exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<100)
		INSERT INTO provider_requests(provider,trigger,entity,status_code,reason,duration_ms,created_at)
		SELECT 'tvmaze','scheduled_refresh',i,200,'request',30,unixepoch() FROM n`)
	if err != nil {
		b.Fatal(err)
	}
	b.ReportAllocs()
	for b.Loop() {
		rows, err := db.Rows(b.Context(), "SELECT * FROM provider_requests ORDER BY id DESC LIMIT 100")
		if err != nil || len(rows) != 100 {
			b.Fatalf("read %d rows: %v", len(rows), err)
		}
	}
}
