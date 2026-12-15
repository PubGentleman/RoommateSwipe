#!/bin/bash
# Runs draft 194 tests on a throwaway local Postgres (never production).
set -e
B=/usr/lib/postgresql/17/bin; D=/workspace/groupfix-pg/data; PORT=55461; K=/workspace/groupfix-pg
[ -d $D ] || $B/initdb -D $D -U postgres --auth=trust >/dev/null
$B/pg_ctl -D $D -o "-p $PORT -k $K" -l $K/log status >/dev/null 2>&1 || $B/pg_ctl -D $D -o "-p $PORT -k $K" -l $K/log start -w >/dev/null
P="psql -h $K -p $PORT -U postgres"
$P -d postgres -qtAc "drop database if exists t194" >/dev/null
$P -d postgres -qtAc "create database t194" >/dev/null
T=/workspace/rhome-groupfix/supabase/drafts/tests
$P -d t194 -v ON_ERROR_STOP=1 -q -f $T/194_stub_schema.sql
$P -d t194 -v ON_ERROR_STOP=1 -f $T/194_scenario.sql 2>&1 | grep -E "PASS|FAIL|ERROR|WARNING" || true
