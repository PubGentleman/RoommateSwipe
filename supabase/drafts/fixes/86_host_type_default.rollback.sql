-- Rollback for draft 86 (the backfilled host_type values are kept: they are correct for every host today).
BEGIN;
DROP TRIGGER IF EXISTS users_default_host_type ON public.users;
DROP FUNCTION IF EXISTS private.users_default_host_type();
COMMIT;
