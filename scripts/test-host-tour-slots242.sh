#!/bin/bash
set -u
PGBIN=/usr/lib/postgresql/17/bin
DIR=$(mktemp -d /tmp/cto242-tour-XXXX)
PORT=55443
W=$(cd "$(dirname "$0")/.." && pwd)
[ -f "$W/tests/fixtures/sweep1230ProductionSchema.sql" ] || W=/workspace/cto242-sweep-fixes/web
$PGBIN/initdb -D $DIR/data -U postgres -A trust --no-locale -E UTF8 >/dev/null
$PGBIN/pg_ctl -D $DIR/data -l $DIR/log -o "-k $DIR -p $PORT -c listen_addresses='' -c fsync=off" -w start >/dev/null
trap '$PGBIN/pg_ctl -D $DIR/data -m immediate -w stop >/dev/null; rm -rf $DIR' EXIT
q() { psql -h $DIR -p $PORT -U postgres -d postgres -v ON_ERROR_STOP=1 -q -At -c "$1"; }
qe() { psql -h $DIR -p $PORT -U postgres -d postgres -q -At -c "$1" 2>&1; }
psql -h $DIR -p $PORT -U postgres -d postgres -q -v ON_ERROR_STOP=1 -f "$W/tests/fixtures/sweep1230ProductionSchema.sql" || exit 1
q "GRANT USAGE ON SCHEMA private TO authenticated; GRANT EXECUTE ON FUNCTION private.tour_listing_is_live(public.listings) TO authenticated;"
psql -h $DIR -p $PORT -U postgres -d postgres -q -v ON_ERROR_STOP=1 -f "$W/supabase/migrations/rollbacks/20261230202000_fix_list_listing_tour_slots_smallint.rollback.sql" || exit 1
q "REVOKE ALL ON FUNCTION public.list_listing_tour_slots(uuid, integer) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.list_listing_tour_slots(uuid, integer) TO authenticated, service_role;"
q "\d host_tour_availability" >/dev/null || true
HOST=$(q "select gen_random_uuid()"); RENTER=$(q "select gen_random_uuid()")
q "insert into auth.users(id) values ('$HOST'),('$RENTER'); insert into users(id,email,role) values ('$HOST','$HOST@example.test','host'),('$RENTER','$RENTER@example.test','renter')" || exit 1
L=$(q "insert into listings(host_id,title,rent) values ('$HOST','Room',1000) returning id")
q "insert into host_tour_availability(host_id, listing_id, weekday, start_minute, end_minute, slot_minutes, tour_type, is_open) select '$HOST', '$L', d, 600, 720, 30, 'in_person', true from generate_series(0,6) d" 
echo "BEFORE fix: $(qe "SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','$RENTER',false); select count(*) from list_listing_tour_slots('$L', 14)" | grep -o 'ERROR.*')"
psql -h $DIR -p $PORT -U postgres -d postgres -q -v ON_ERROR_STOP=1 -f $W/supabase/migrations/20261230202000_fix_list_listing_tour_slots_smallint.sql
echo "AFTER fix slots: $(qe "SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','$RENTER',false); select count(*) from list_listing_tour_slots('$L', 14)" | tail -1)"
echo "sample: $(qe "SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','$RENTER',false); select slot_start at time zone 'America/New_York', slot_end - slot_start from list_listing_tour_slots('$L', 3) limit 2" | tr '\n' ' ')"
echo "host sees own: $(qe "SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','$HOST',false); select count(*) from list_listing_tour_slots('$L', 14)" | tail -1)"
echo "anon execute: $(q "select has_function_privilege('anon','public.list_listing_tour_slots(uuid,integer)','execute')")"
echo "acl: $(q "select proacl::text from pg_proc where proname='list_listing_tour_slots'")"
echo "attrs: $(q "select prosecdef::text||' '||provolatile::text||' '||array_to_string(proconfig,',')||' '||pg_get_function_identity_arguments(oid)||' -> '||pg_get_function_result(oid) from pg_proc where proname='list_listing_tour_slots'")"
psql -h $DIR -p $PORT -U postgres -d postgres -q -v ON_ERROR_STOP=1 -f $W/supabase/migrations/rollbacks/20261230202000_fix_list_listing_tour_slots_smallint.rollback.sql
echo "AFTER rollback: $(qe "SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','$RENTER',false); select count(*) from list_listing_tour_slots('$L', 14)" | grep -o 'ERROR.*')"
