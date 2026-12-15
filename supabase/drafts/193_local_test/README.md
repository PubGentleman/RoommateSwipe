LOCAL STUB TEST ONLY for draft 193 (never production). On an empty local Postgres 17:

    cd supabase/drafts/193_local_test && psql -h <socket dir> -p <port> -U postgres -v ON_ERROR_STOP=1 -f run_local_test.sql

Applies the draft twice (idempotent), checks backfills, the ideal_renter_prefs allow-list CHECK (protected classes rejected),
lease_terms_offered CHECK, column grants, one-digest-per-listing-per-day, RLS on the digest table, then applies the rollback
and checks the schema is back. Last run: see the PR notes.
