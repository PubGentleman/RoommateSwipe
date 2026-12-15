#!/usr/bin/env bash
# Throwaway local Postgres check for the paid renter plan drafts (never points at Supabase).
# Usage: PGHOST=/tmp PGPORT=55432 ./run.sh   (needs a local superuser connection; creates and drops database rp_check)
set -euo pipefail
cd "$(dirname "$0")"
D=..
DB=rp_check
psql -X -q -d postgres -c "drop database if exists $DB" -c "create database $DB"
P="psql -X -q -v ON_ERROR_STOP=1 -d $DB"
$P -f stubs.sql
$P -f $D/01_renter_paywall_DRAFT.sql
$P -f $D/02_elite_features_DRAFT.sql
$P -f $D/03_renter_plan_subscriptions_DRAFT.sql
echo "== scenarios (03: renter plan separate from host plan, host boost) =="
psql -X -q -d $DB -f scenarios-03.sql 2>&1 | grep -v '^NOTICE' || true
echo "== scenarios (01) =="
psql -X -q -d $DB -f scenarios.sql 2>&1 | grep -v '^NOTICE' || true
echo "== scenarios (02 + host rule) =="
psql -X -q -d $DB -f scenarios-02.sql 2>&1 | grep -v '^NOTICE' || true
echo "== rollback 03, 02, then 01 =="
$P -f $D/03_renter_plan_subscriptions_DRAFT.rollback.sql
$P -f $D/02_elite_features_DRAFT.rollback.sql
$P -f $D/01_renter_paywall_DRAFT.rollback.sql
$P -At -c "select 'triggers_left=' || count(*) from pg_trigger where tgname like 'renter_paywall%'" \
       -c "select 'policies_left=' || count(*) from pg_policies where policyname like 'renter_paywall%'" \
       -c "select 'tables_left=' || count(*) from pg_tables where tablename in ('renter_elite_boost_grants','direct_chat_reads','renter_plan_subscriptions')" \
       -c "select 'undo_restored=' || has_function_privilege('authenticated','public.undo_last_swipe()','execute')" \
       -c "select 'boost_live_body_restored=' || (position('roommate_profile_visible' in prosrc) = 0) from pg_proc where proname = 'apply_paid_profile_boost'"
psql -X -q -d postgres -c "drop database $DB"
echo "done"
