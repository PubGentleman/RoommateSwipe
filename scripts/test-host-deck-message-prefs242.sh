#!/bin/bash
# Local-only permission test for get_host_deck_message_prefs. Never connects to production.
set -u
PGBIN=/usr/lib/postgresql/17/bin
DIR=$(mktemp -d /tmp/cto242-prefs-XXXX)
PORT=55442
W=$(cd "$(dirname "$0")/.." && pwd)
[ -f "$W/tests/fixtures/sweep1230ProductionSchema.sql" ] || W=/workspace/cto242-sweep-fixes/web
$PGBIN/initdb -D $DIR/data -U postgres -A trust --no-locale -E UTF8 >/dev/null
$PGBIN/pg_ctl -D $DIR/data -l $DIR/log -o "-k $DIR -p $PORT -c listen_addresses='' -c fsync=off" -w start >/dev/null
trap '$PGBIN/pg_ctl -D $DIR/data -m immediate -w stop >/dev/null; rm -rf $DIR' EXIT
q() { psql -h $DIR -p $PORT -U postgres -d postgres -v ON_ERROR_STOP=1 -q -At -c "$1"; }
qf() { psql -h $DIR -p $PORT -U postgres -d postgres -v ON_ERROR_STOP=1 -q -At -f "$1"; }
qf "$W/tests/fixtures/sweep1230ProductionSchema.sql" >/dev/null || exit 1
qf $W/supabase/migrations/20261230200000_host_deck_message_prefs.sql || exit 1
pass=0; fail=0
check() { if [ "$2" = "$3" ]; then pass=$((pass+1)); echo "PASS $1"; else fail=$((fail+1)); echo "FAIL $1: expected [$3] got [$2]"; fi; }
as() { # role uid sql
  psql -h $DIR -p $PORT -U postgres -d postgres -q -At -c "SET ROLE $1; SELECT set_config('request.jwt.claim.sub', '$2', false); $3" 2>&1 | grep -v '^$' | tail -n +2 | tr '\n' ' ' | sed 's/ *$//'
}
aserr() {
  psql -h $DIR -p $PORT -U postgres -d postgres -q -At -c "SET ROLE $1; SELECT set_config('request.jwt.claim.sub', '$2', false); $3" 2>&1 | grep -o 'ERROR.*' | head -1
}
# Insert a user together with its auth row. Default accept_agent_offers stays false, as in production.
adduser() {
 local id=$(q "select gen_random_uuid()")
 local cols="$1" vals="$2"
 q "insert into auth.users(id) values ('$id'); insert into public.users(id,email,$cols) values ('$id','$id@example.test',$vals);" >/dev/null || { echo "user setup failed" >&2; exit 1; }
 echo "$id"
}
H=$(adduser "role" "'host'")
H2=$(adduser "role" "'host'")
R=$(adduser "role" "'renter'")
L=$(q "insert into listings(host_id,title,rent) values ('$H','Room',1000) returning id")
L2=$(q "insert into listings(host_id,title,rent) values ('$H2','Other room',1000) returning id")
AGENT=$(adduser "role, host_type" "'host','agent'")
LA=$(q "insert into listings(host_id,assigned_agent_id,title,rent) values ('$H2','$AGENT','Assigned room',1000) returning id")
ROOM=$(q "insert into listing_rooms default values returning id")
OPEN=$(adduser "role, open_to_host_messages, accept_super_messages, accept_agent_offers" "'renter', true, true, true")
OPTOUT=$(adduser "role, open_to_host_messages, accept_super_messages, accept_agent_offers" "'renter', true, false, true")
CLOSED=$(adduser "role, open_to_host_messages, accept_super_messages, accept_agent_offers" "'renter', false, true, false")
INTERESTED=$(adduser "role, open_to_host_messages, accept_agent_offers" "'renter', false, false")
q "insert into interest_cards(sender_id, recipient_id, listing_id, action) values ('$INTERESTED','$H','$L','like')"
BLOCKEDBY=$(adduser "role, open_to_host_messages, accept_agent_offers" "'renter', true, true")
q "insert into blocked_users(blocker_id, blocked_id) values ('$BLOCKEDBY','$H')"
BLOCKED=$(adduser "role, open_to_host_messages, accept_agent_offers" "'renter', true, true")
q "insert into blocked_users(blocker_id, blocked_id) values ('$H','$BLOCKED')"
DELETED=$(adduser "role, open_to_host_messages, is_deleted, accept_agent_offers" "'renter', true, true, true")
ALL="array['$OPEN','$OPTOUT','$CLOSED','$INTERESTED','$BLOCKEDBY','$BLOCKED','$DELETED','$H2','$R']::uuid[]"
echo "anon: $(aserr anon '' "select * from get_host_deck_message_prefs($ALL)")"
check "anon denied" "$(aserr anon '' "select * from get_host_deck_message_prefs($ALL)" | grep -c 'permission denied')" "1"
check "renter denied" "$(aserr authenticated "$R" "select * from get_host_deck_message_prefs($ALL)" | grep -c 'Only host accounts')" "1"
check "no uid denied" "$(aserr authenticated "" "select * from get_host_deck_message_prefs($ALL)" | grep -c 'Please sign in')" "1"
OUT=$(as authenticated "$H" "select renter_id||':'||open_to_host_messages||':'||accept_super_messages from get_host_deck_message_prefs($ALL) order by 1")
echo "host rows: $OUT"
has() { echo "$OUT" | grep -q "$1" && echo yes || echo no; }
check "host sees open renter" "$(has "$OPEN:true:true")" "yes"
check "opted-out renter returned with accept=false" "$(has "$OPTOUT:true:false")" "yes"
check "interested non-browsable renter visible" "$(has "$INTERESTED:false:true")" "yes"
check "non-browsable unrelated renter excluded" "$(has "$CLOSED")" "no"
check "renter who blocked host excluded" "$(has "$BLOCKEDBY")" "no"
check "renter host blocked excluded" "$(has "$BLOCKED")" "no"
check "deleted renter excluded" "$(has "$DELETED")" "no"
check "host id excluded" "$(has "$H2")" "no"
check "other host sees only browsable renters (not H's interested)" "$(as authenticated "$H2" "select count(*) from get_host_deck_message_prefs(array['$INTERESTED']::uuid[])")" "0"
check "bounded: 101 ids rejected" "$(aserr authenticated "$H" "select * from get_host_deck_message_prefs(array(select gen_random_uuid() from generate_series(1,101)))" | grep -c too_many_renters)" "1"
check "direct column read still denied" "$(aserr authenticated "$H" "select open_to_host_messages from users" | grep -c 'permission denied')" "1"
check "PUBLIC/anon no execute" "$(q "select has_function_privilege('anon','public.get_host_deck_message_prefs(uuid[])','execute')")" "f"
check "authenticated execute" "$(q "select has_function_privilege('authenticated','public.get_host_deck_message_prefs(uuid[])','execute')")" "t"
check "prosecdef + search_path" "$(q "select prosecdef::text||' '||proconfig[1] from pg_proc where proname='get_host_deck_message_prefs'")" 'true search_path=""'

# listing_interactions: only saved listings and inquiries count as interest.
for kind in view view_long save unsave inquiry share phone_call apply hide report; do
 U=$(adduser "role, open_to_host_messages" "'renter',false")
 q "insert into listing_interactions(user_id,listing_id,interaction_type) values ('$U','$L','$kind')" || exit 1
 expected=0
 if [ "$kind" = save ] || [ "$kind" = inquiry ]; then expected=1; fi
 check "listing interaction $kind -> $expected row(s)" "$(as authenticated "$H" "select count(*) from get_host_deck_message_prefs(array['$U']::uuid[])")" "$expected"
 check "listing interaction $kind is not visible to another host" "$(as authenticated "$H2" "select count(*) from get_host_deck_message_prefs(array['$U']::uuid[])")" "0"
done
SAVER=$(adduser "role, open_to_host_messages, accept_super_messages" "'renter',false,false")
q "insert into listing_interactions(user_id,listing_id,interaction_type) values ('$SAVER','$L','save'), ('$SAVER','$LA','inquiry')" || exit 1
check "interaction returns renter flags" "$(as authenticated "$H" "select open_to_host_messages::text||','||accept_super_messages::text from get_host_deck_message_prefs(array['$SAVER']::uuid[])")" "false,false"
check "assigned agent sees renter interaction" "$(as authenticated "$AGENT" "select count(*) from get_host_deck_message_prefs(array['$SAVER']::uuid[])")" "1"
for legacy in like super_interest inquire; do
 check "legacy value $legacy rejected by production constraint" "$(q "insert into listing_interactions(user_id,listing_id,interaction_type) values ('$SAVER','$L2','$legacy')" 2>&1 | grep -c listing_interactions_interaction_type_check)" "1"
done
ROOMUSER=$(adduser "role" "'renter'")
q "insert into listing_room_interests(user_id,listing_id,room_id) values ('$ROOMUSER','$L','$ROOM')" || exit 1
check "room interest makes renter visible" "$(as authenticated "$H" "select count(*) from get_host_deck_message_prefs(array['$ROOMUSER']::uuid[])")" "1"
RESTRICTED=$(adduser "role, accept_agent_offers, account_restricted" "'renter',true,true")
SUSPENDED=$(adduser "role, accept_agent_offers, status" "'renter',true,'suspended'")
check "restricted and suspended renters excluded" "$(as authenticated "$H" "select count(*) from get_host_deck_message_prefs(array['$RESTRICTED','$SUSPENDED']::uuid[])")" "0"
q "insert into blocked_users(blocker_id,blocked_id) values ('$SAVER','$H')" || exit 1
check "blocked renter with interaction excluded" "$(as authenticated "$H" "select count(*) from get_host_deck_message_prefs(array['$SAVER']::uuid[])")" "0"
check "PUBLIC has no execute" "$(q "select count(*) from pg_proc p, aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where p.proname='get_host_deck_message_prefs' and a.grantee=0 and a.privilege_type='EXECUTE'")" "0"
check "JWT claims host call returns rows" "$(psql -h $DIR -p $PORT -U postgres -d postgres -q -At -v ON_ERROR_STOP=1 -c "SET ROLE authenticated; SELECT set_config('request.jwt.claims','{\"sub\":\"$H\",\"role\":\"authenticated\"}',false) IS NULL;" -c "select count(*) from get_host_deck_message_prefs(array['$OPEN']::uuid[]);" | tail -1)" "1"

qf $W/supabase/migrations/rollbacks/20261230200000_host_deck_message_prefs.rollback.sql || exit 1
check "rollback removes function" "$(q "select to_regprocedure('public.get_host_deck_message_prefs(uuid[])') is null")" "t"
check "rollback preserves interaction data" "$(q "select count(*) from listing_interactions")" "12"
qf $W/supabase/migrations/20261230200000_host_deck_message_prefs.sql || exit 1
check "reapply after rollback returns rows" "$(as authenticated "$H" "select count(*) from get_host_deck_message_prefs(array['$OPEN']::uuid[])")" "1"

echo "PASS=$pass FAIL=$fail"
[ "$fail" -eq 0 ]
