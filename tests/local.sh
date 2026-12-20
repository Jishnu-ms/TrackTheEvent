#!/usr/bin/env bash
set -euo pipefail
# A disposable cluster only. Does not use DATABASE_URL or any production secret.
work=$(mktemp -d)
export PGHOST=127.0.0.1 PGPORT=${TTE_TEST_PORT:-55439} PGUSER=postgres PGDATABASE=postgres
initdb -U postgres --auth=trust -D "$work/pg" >/dev/null
pg_ctl -D "$work/pg" -l "$work/postgres.log" -o "-p $PGPORT -h 127.0.0.1 -c unix_socket_directories=''" start
trap 'pg_ctl -D "$work/pg" -m immediate stop; rm -rf -- "$work"' EXIT
psql -Xq -v ON_ERROR_STOP=1 -f tests/auth.sql
for f in supabase/migrations/*sql; do psql -Xq -v ON_ERROR_STOP=1 -f "$f"; done
"$@"
