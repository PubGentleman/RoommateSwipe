-- Rollback for draft 157.
BEGIN;
DROP FUNCTION IF EXISTS public.ai_budget_status();
DROP FUNCTION IF EXISTS public.ai_set_daily_cap_usd(numeric);
DROP FUNCTION IF EXISTS public.ai_set_enabled(boolean);
COMMIT;
