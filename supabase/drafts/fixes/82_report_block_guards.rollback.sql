-- Rollback for draft 82.
BEGIN;
DROP TRIGGER IF EXISTS reports_insert_guard ON public.reports;
DROP FUNCTION IF EXISTS private.reports_insert_guard();
ALTER TABLE public.reports DROP CONSTRAINT IF EXISTS reports_details_length, DROP CONSTRAINT IF EXISTS reports_reason_length;
ALTER TABLE public.blocked_users DROP CONSTRAINT IF EXISTS blocked_users_not_self;
COMMIT;
