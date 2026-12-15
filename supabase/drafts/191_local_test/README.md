LOCAL STUB TEST ONLY for draft 191 (never production). On an empty local Postgres 17:

    cd supabase/drafts/191_local_test && psql -h <socket dir> -p <port> -U postgres -v ON_ERROR_STOP=1 -f run_local_test.sql

`genderfns.sql` is the private gender helpers copied from draft 52. The stub schema is minimal (only the columns the two RPCs read).
