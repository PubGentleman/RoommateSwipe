#!/usr/bin/env bash
# Runs the draft 195 SQL tests on a throwaway LOCAL Postgres 17 cluster (never touches Supabase).
#   scripts/test-draft-195.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN=/usr/lib/postgresql/17/bin
DIR="$(mktemp -d /tmp/draft195-pg.XXXXXX)"
PORT=55495
export PGOPTIONS='-c client_min_messages=warning'
"$PGBIN/initdb" -D "$DIR/data" -A trust -U postgres >/dev/null
"$PGBIN/pg_ctl" -D "$DIR/data" -o "-p $PORT -k $DIR -c listen_addresses=''" -l "$DIR/log" -w start >/dev/null
cleanup() { "$PGBIN/pg_ctl" -D "$DIR/data" -m immediate -w stop >/dev/null 2>&1 || true; rm -rf "$DIR"; }
trap cleanup EXIT
P() { psql -h "$DIR" -p "$PORT" -U postgres -X -q -v ON_ERROR_STOP=1 "$@"; }
P -d postgres -c "create database t195" >/dev/null
P -d t195 -f "$ROOT/supabase/drafts/195_rooms_for_rent.test_stub_schema.sql" >/dev/null
echo "== apply + behaviour/RLS tests"
P -d t195 -At -f "$ROOT/supabase/drafts/195_rooms_for_rent.test_local.sql" 2>&1 | grep -v "^$" | grep -Ev "^(SET|RESET|BEGIN|ROLLBACK|DO|COMMIT)$" | grep -Ev "^$" || true
echo "== apply twice (idempotent) + rollback"
P -d t195 -f "$ROOT/supabase/drafts/195_rooms_for_rent_PROPOSED_NOT_APPLIED.sql" >/dev/null
P -d t195 -f "$ROOT/supabase/drafts/195_rooms_for_rent_PROPOSED_NOT_APPLIED.sql" >/dev/null
P -d t195 -f "$ROOT/supabase/drafts/195_rooms_for_rent.rollback.sql" >/dev/null
LEFT=$(P -d t195 -At -c "select count(*) from information_schema.tables where table_name in ('listing_rooms','listing_room_interests')")
COLS=$(P -d t195 -At -c "select count(*) from information_schema.columns where table_name='listings' and column_name in ('open_rooms_count','rooms_from_rent','rooms_next_available')")
FNS=$(P -d t195 -At -c "select count(*) from pg_proc where proname in ('listing_rooms_validate','sync_listing_rooms_summary','listings_room_deposit_cap','listing_room_interests_validate')")
if [ "$LEFT$COLS$FNS" = "000" ]; then echo "ROLLBACK_CLEAN"; else echo "ROLLBACK_LEFTOVERS tables=$LEFT cols=$COLS fns=$FNS"; exit 1; fi
P -d t195 -f "$ROOT/supabase/drafts/195_rooms_for_rent_PROPOSED_NOT_APPLIED.sql" >/dev/null && echo "REAPPLY_AFTER_ROLLBACK_OK"
