#!/bin/bash
set -e
B=/usr/lib/postgresql/17/bin; D=/workspace/wave2-1214/pg/data; PORT=55433
if [ ! -d $D ]; then $B/initdb -D $D -U postgres --auth=trust >/dev/null; fi
$B/pg_ctl -D $D -o "-p $PORT -k /tmp" -l /workspace/wave2-1214/pg/log status >/dev/null 2>&1 || $B/pg_ctl -D $D -o "-p $PORT -k /tmp" -l /workspace/wave2-1214/pg/log start -w >/dev/null
psql -h /tmp -p $PORT -U postgres -d postgres -qtAc "drop database if exists t183" >/dev/null
psql -h /tmp -p $PORT -U postgres -d postgres -qtAc "create database t183" >/dev/null
psql -h /tmp -p $PORT -U postgres -d t183 -v ON_ERROR_STOP=1 -q -f /workspace/wave2-1214/pg/stub.sql
for f in "$@"; do echo "== $f"; psql -h /tmp -p $PORT -U postgres -d t183 -v ON_ERROR_STOP=1 -q -f $f; done
