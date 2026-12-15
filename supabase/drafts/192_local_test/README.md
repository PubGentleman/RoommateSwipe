LOCAL STUB TEST ONLY for draft 192 (never production). On an empty, throwaway local Postgres 17:

    cd supabase/drafts/192_local_test && psql -h <socket dir> -p <port> -U postgres -v ON_ERROR_STOP=1 -f run_local_test.sql

The stub schema has only the columns the two RPCs touch. It applies 192, checks the RPCs, grants and constraint, runs the rollback, then re-applies.
