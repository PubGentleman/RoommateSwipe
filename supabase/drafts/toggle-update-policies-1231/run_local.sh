#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
: "${PGHOST:?Set PGHOST to a disposable local Postgres}"
db="rhome_toggle_test_$$"
createdb "$db"
trap 'dropdb --if-exists "$db" >/dev/null' EXIT
psql -v ON_ERROR_STOP=1 -d "$db" -f fixture.sql
psql -v ON_ERROR_STOP=1 -d "$db" -f test_local.sql
