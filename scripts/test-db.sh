#!/usr/bin/env bash
# Applies the auth stub, every migration and the seed to an EMPTY Postgres database, then runs the RLS tests.
# Usage: DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres scripts/test-db.sh
# Used by CI. Never point it at staging or production.
set -euo pipefail

: "${DATABASE_URL:?Set DATABASE_URL to an empty test database}"
PSQL=(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q)

"${PSQL[@]}" -f supabase/tests/auth_stub.sql
for f in supabase/migrations/*.sql; do
  echo "== $f"
  "${PSQL[@]}" -f "$f"
done
"${PSQL[@]}" -f supabase/seed.sql
"${PSQL[@]}" -f supabase/tests/rls.test.sql
