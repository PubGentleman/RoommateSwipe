#!/bin/bash
set -u
PGBIN=/usr/lib/postgresql/17/bin
DIR=$(mktemp -d /tmp/cto242-views-XXXX)
PORT=$(python3 -c "import os; print(55000 + os.getppid() % 1000)")
W=$(cd "$(dirname "$0")/.." && pwd)
if [ -n "${PGBIN_OVERRIDE:-}" ]; then PGBIN="$PGBIN_OVERRIDE"; fi
$PGBIN/initdb -D $DIR/data -U postgres -A trust --no-locale -E UTF8 >/dev/null
$PGBIN/pg_ctl -D $DIR/data -l $DIR/log -o "-k $DIR -p $PORT -c listen_addresses='' -c fsync=off" -w start >/dev/null
trap '$PGBIN/pg_ctl -D $DIR/data -m immediate -w stop >/dev/null; rm -rf $DIR' EXIT
q() { psql -h $DIR -p $PORT -U postgres -d postgres -v ON_ERROR_STOP=1 -q -At -c "$1"; }
qe() { psql -h $DIR -p $PORT -U postgres -d postgres -q -At -c "$1" 2>&1; }
q "CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS \$\$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid \$\$;
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
CREATE TABLE listings(id uuid primary key default gen_random_uuid(), host_id uuid, assigned_agent_id uuid);
CREATE TABLE listing_analytics_events(id bigserial primary key, listing_id uuid not null, host_id uuid not null, event_type text not null, actor_id uuid, source text not null, source_id uuid, day date not null default ((now() AT TIME ZONE 'America/New_York'))::date, created_at timestamptz not null default now());
CREATE UNIQUE INDEX lae_view_daily ON listing_analytics_events (listing_id, actor_id, day) WHERE event_type='view';"
psql -h $DIR -p $PORT -U postgres -d postgres -q -v ON_ERROR_STOP=1 -f $W/tests/fixtures/hostViewCounts242.sql || exit 1
psql -h $DIR -p $PORT -U postgres -d postgres -q -v ON_ERROR_STOP=1 -f $W/tests/fixtures/sweep1230ProductionSchema.sql || exit 1
ORIGINAL_PAYLOAD=$(q "select pg_get_functiondef('private.host_analytics_payload(uuid,integer)'::regprocedure)")
psql -h $DIR -p $PORT -U postgres -d postgres -q -v ON_ERROR_STOP=1 -f $W/supabase/migrations/20261230201000_host_listing_view_counts.sql || exit 1
H=$(q "select gen_random_uuid()"); H2=$(q "select gen_random_uuid()"); A=$(q "select gen_random_uuid()"); V1=$(q "select gen_random_uuid()"); V2=$(q "select gen_random_uuid()")
# Caller plans: H and H2 are free hosts; A is a paid assigned agent.
q "insert into auth.users(id) values ('$H'),('$H2'),('$A'),('$V1'),('$V2');
insert into public.users(id,email,role,host_type,host_plan,agent_plan) values
 ('$H','$H@example.test','host','individual',null,null), ('$H2','$H2@example.test','host','individual',null,null),
 ('$A','$A@example.test','host','agent',null,'pro'), ('$V1','$V1@example.test','renter',null,null,null),
 ('$V2','$V2@example.test','renter',null,null,null)" || exit 1
L=$(q "insert into listings(host_id,title,rent) values ('$H','Room',1000) returning id")
LA=$(q "insert into listings(host_id, assigned_agent_id,title,rent) values ('$H2','$A','Assigned room',1000) returning id")
LO=$(q "insert into listings(host_id,title,rent) values ('$H2','Other room',1000) returning id")
T="(now() AT TIME ZONE 'America/New_York')::date"
q "insert into listing_analytics_events(listing_id,host_id,event_type,actor_id,source,day) values
 ('$L','$H','view','$V1','listing_view',$T), ('$L','$H','view','$V1','listing_view',$T-1), ('$L','$H','view','$V2','listing_view',$T-2),
 ('$L','$H','view','$V2','listing_view',$T-20), ('$L','$H','save','$V1','saved_listings',$T), ('$L','$H','inquiry','$V2','interest_card',$T),
 ('$LO','$H2','view','$V1','listing_view',$T), ('$LA','$H2','view','$V2','listing_view',$T)" || exit 1
pass=0; fail=0
check() { if [ "$2" = "$3" ]; then pass=$((pass+1)); echo "PASS $1"; else fail=$((fail+1)); echo "FAIL $1: expected [$3] got [$2]"; fi; }
as() { psql -h $DIR -p $PORT -U postgres -d postgres -q -At -c "SET ROLE $1; SELECT set_config('request.jwt.claim.sub', '$2', false); $3" 2>&1 | grep -v '^SET$' | tail -n +1 | sed '1d' | tr '\n' ' '; }
check "anon denied" "$(qe "SET ROLE anon; select * from get_host_listing_view_counts(null,null)" | grep -c 'permission denied')" "1"
check "no uid denied" "$(qe "SET ROLE authenticated; select * from get_host_listing_view_counts(null,null)" | grep -c 'Please sign in')" "1"
check "all time views = viewer-days (4)" "$(as authenticated "$H" "select views from get_host_listing_view_counts(array['$L']::uuid[], null)" | tr -d ' ')" "4"
check "all time unique viewers (2)" "$(as authenticated "$H" "select unique_viewers from get_host_listing_view_counts(array['$L']::uuid[], null)" | tr -d ' ')" "2"
check "7-day views (3)" "$(as authenticated "$H" "select views from get_host_listing_view_counts(array['$L']::uuid[], 7)" | tr -d ' ')" "3"
check "7-day saves/inquiries" "$(as authenticated "$H" "select saves||'/'||inquiries from get_host_listing_view_counts(array['$L']::uuid[], 7)" | tr -d ' ')" "1/1"
check "7-day daily has 7 rows" "$(as authenticated "$H" "select jsonb_array_length(daily) from get_host_listing_view_counts(array['$L']::uuid[], 7)" | tr -d ' ')" "7"
check "other host cannot read unrelated listing" "$(as authenticated "$H" "select count(*) from get_host_listing_view_counts(array['$LO']::uuid[], null)" | tr -d ' ')" "0"
check "null ids returns only own listings" "$(as authenticated "$H" "select count(*) from get_host_listing_view_counts(null, null)" | tr -d ' ')" "1"
check "assigned agent sees assigned listing" "$(as authenticated "$A" "select views from get_host_listing_view_counts(array['$LA']::uuid[], null)" | tr -d ' ')" "1"
check "renter sees nothing" "$(as authenticated "$V1" "select count(*) from get_host_listing_view_counts(null, null)" | tr -d ' ')" "0"
check "bounded 201 ids rejected" "$(qe "SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','$H',false); select * from get_host_listing_view_counts(array(select gen_random_uuid() from generate_series(1,201)), null)" | grep -c too_many_listings)" "1"
check "table still unreadable directly" "$(qe "SET ROLE authenticated; select * from listing_analytics_events" | grep -c 'permission denied')" "1"
P=$(q "select gen_random_uuid()")
q "insert into auth.users(id) values ('$P'); insert into public.users(id,email,role,host_type,host_plan) values ('$P','$P@example.test','host','individual','starter')" || exit 1
LP=$(q "insert into listings(host_id,assigned_agent_id,title,rent) values ('$P','$H','Paid room',1000) returning id")
q "insert into listing_analytics_events(listing_id,host_id,event_type,actor_id,source,day)
 select '$L','$H',kind,case when kind='save' then gen_random_uuid() else '$V1'::uuid end,'test',$T-age from unnest(array[6,7]) age cross join unnest(array['view','save','inquiry']) kind"
q "insert into listing_analytics_events(listing_id,host_id,event_type,actor_id,source,day)
 select '$LP','$P','view','$V1','test',$T-age from unnest(array[0,6,7,29,30,89,90,120]) age"

get() { as authenticated "$1" "$2" | sed 's/^[[:space:]]*//; s/[[:space:]]*$//'; }

check "free host asking for 30 days gets 7 days and 7 daily rows" \
 "$(get "$H" "select window_days||'/'||jsonb_array_length(daily)||'/'||(daily->0->>'day')||'/'||(daily->6->>'day') from get_host_listing_view_counts(array['$L']::uuid[],30)")" \
 "$(q "select '7/7/'||($T-6)||'/'||$T")"
check "free host totals exclude events older than 7 days" \
 "$(get "$H" "select views||'/'||unique_viewers||'/'||saves||'/'||inquiries from get_host_listing_view_counts(array['$L']::uuid[],30)")" "4/2/2/2"
check "free host daily array excludes older events" \
 "$(get "$H" "select sum((d->>'views')::int)||'/'||sum((d->>'saves')::int)||'/'||sum((d->>'inquiries')::int) from get_host_listing_view_counts(array['$L']::uuid[],90), jsonb_array_elements(daily) d")" "4/2/2"
check "free host 90 days capped to 7" \
 "$(get "$H" "select window_days||'/'||jsonb_array_length(daily) from get_host_listing_view_counts(array['$L']::uuid[],90)")" "7/7"
check "free host shorter window is unchanged" \
 "$(get "$H" "select window_days||'/'||jsonb_array_length(daily) from get_host_listing_view_counts(array['$L']::uuid[],3)")" "3/3"
check "zero and negative windows are 1 day" \
 "$(get "$H" "select window_days||'/'||jsonb_array_length(daily) from get_host_listing_view_counts(array['$L']::uuid[],0)") $(get "$H" "select window_days||'/'||jsonb_array_length(daily) from get_host_listing_view_counts(array['$L']::uuid[],-5)")" "1/1 1/1"
check "free host all-time totals remain available and daily is null" \
 "$(get "$H" "select views||'/'||saves||'/'||inquiries||'/'||(daily is null)::text||'/'||(window_days is null)::text from get_host_listing_view_counts(array['$L']::uuid[],null)")" "6/3/3/true/true"
check "default window is all time" \
 "$(get "$H" "select views||'/'||(daily is null)::text from get_host_listing_view_counts(array['$L']::uuid[])")" "6/true"
check "paid host gets requested 30 days" \
 "$(get "$P" "select window_days||'/'||jsonb_array_length(daily)||'/'||views from get_host_listing_view_counts(array['$LP']::uuid[],30)")" "30/30/4"
check "paid host is capped at 90 days" \
 "$(get "$P" "select window_days||'/'||jsonb_array_length(daily)||'/'||views from get_host_listing_view_counts(array['$LP']::uuid[],3650)")" "90/90/6"
check "assigned free agent is capped by the agent's own plan" \
 "$(get "$H" "select window_days||'/'||jsonb_array_length(daily) from get_host_listing_view_counts(array['$LP']::uuid[],90)")" "7/7"
check "assigned paid agent gets the agent's own window" \
 "$(get "$A" "select window_days||'/'||jsonb_array_length(daily) from get_host_listing_view_counts(array['$LA']::uuid[],30)")" "30/30"
check "migration leaves analytics payload unchanged" "$(q "select pg_get_functiondef('private.host_analytics_payload(uuid,integer)'::regprocedure)")" "$ORIGINAL_PAYLOAD"

# The rule in private.host_analytics_window and the inline rule in private.host_analytics_payload must change together.
for who in "$H" "$P" "$A"; do
 for days in 0 1 7 30 90 365; do
   check "window matches get_host_analytics ($who, $days)" \
    "$(get "$who" "select distinct window_days from get_host_listing_view_counts(null,$days)")" \
    "$(get "$who" "select public.get_host_analytics($days)->>'days'")"
 done
done
check "renter windowed call reveals no listings" \
 "$(get "$V1" "select count(*) from get_host_listing_view_counts(null,30)")" "0"
check "anonymous windowed call denied" \
 "$(qe "SET ROLE anon; select * from get_host_listing_view_counts(array['$L']::uuid[],30)" | grep -c 'permission denied')" "1"
check "authenticated users cannot call the private window helper" \
 "$(qe "SET ROLE authenticated; select * from private.host_analytics_window('pro',30)" | grep -c 'permission denied')" "1"

# Only the view counts function uses this helper; Analytics keeps its own inline rule.
ORIGINAL_HELPER=$(q "select pg_get_functiondef('private.host_analytics_window(text,integer)'::regprocedure)" 2>/dev/null)
if [ -n "$ORIGINAL_HELPER" ]; then
 q "create or replace function private.host_analytics_window(p_tier text,p_days integer) returns table(max_days integer,days integer) language sql immutable as 'select 2, 2';"
 check "only view counts use the window helper" \
  "$(get "$H" "select window_days||'/'||jsonb_array_length(daily) from get_host_listing_view_counts(array['$L']::uuid[],30)")/$(get "$H" "select public.get_host_analytics(30)->>'days'")" "2/2/7"
 q "$ORIGINAL_HELPER"
else
 check "only view counts use the window helper" "missing helper" "shared helper"
fi

psql -h $DIR -p $PORT -U postgres -d postgres -q -v ON_ERROR_STOP=1 -f $W/supabase/migrations/rollbacks/20261230201000_host_listing_view_counts.rollback.sql
check "rollback removes view counts function" "$(q "select to_regprocedure('public.get_host_listing_view_counts(uuid[],integer)') is null")" "t"
check "rollback removes view counts window helper" "$(q "select to_regprocedure('private.host_analytics_window(text,integer)') is null")" "t"
check "rollback leaves original analytics function unchanged" "$(q "select pg_get_functiondef('private.host_analytics_payload(uuid,integer)'::regprocedure)")" "$ORIGINAL_PAYLOAD"
check "rollback keeps analytics working" "$(get "$H" "select public.get_host_analytics(30)->>'days'")" "7"

echo "PASS=$pass FAIL=$fail"
[ "$fail" -eq 0 ]
