#!/usr/bin/env bash
# Local-only test of draft 203 on a throwaway Postgres 17 cluster. Never touches production.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
PG_BIN=/usr/lib/postgresql/17/bin
D=/tmp/pg_boost_$$
PORT=55466
"$PG_BIN/initdb" -D "$D" -A trust -U postgres --encoding=UTF8 --no-locale >/dev/null
"$PG_BIN/pg_ctl" -D "$D" -o "-p $PORT -k $D -h ''" -l "$D/pg.log" start >/dev/null
P="psql -h $D -p $PORT -U postgres -d postgres -X"
$P -v ON_ERROR_STOP=1 -q -f "$HERE/203_local_stub_schema.sql" && echo STUB_OK
$P -v ON_ERROR_STOP=1 -q -f "$HERE/../migrations/20261229234500_renter_profile_boosts.sql" && echo DRAFT_OK
$P -f "$HERE/203_renter_profile_boosts.test_local.sql"
$P -v ON_ERROR_STOP=1 -q -f "$HERE/../migrations/rollbacks/20261229234500_renter_profile_boosts.rollback.sql" && echo ROLLBACK_OK
$P -tAc "select count(*) from pg_tables where tablename='profile_boost_grants'"
$P -v ON_ERROR_STOP=1 -q -f "$HERE/../migrations/20261229234500_renter_profile_boosts.sql" && echo REAPPLY_OK
"$PG_BIN/pg_ctl" -D "$D" -m immediate stop >/dev/null
rm -rf "$D"
