-- Rollback for draft 156: removes the spend-cap objects.
-- ORDER: (1) set AI_KILL_ALL=true as an Edge secret (or run 157's ai_set_enabled(false) first) so nothing calls the provider, (2) run 157's rollback,
-- (3) run this file. After this file runs, the Edge client's budget check FAILS CLOSED (no AI calls) until a pre-go-live client is deployed.
BEGIN;
DROP FUNCTION IF EXISTS public.ai_budget_settle(text, bigint, bigint, boolean);
DROP FUNCTION IF EXISTS public.ai_budget_reserve(text, bigint);
DROP TABLE IF EXISTS public.ai_usage_daily;
DROP TABLE IF EXISTS public.ai_runtime_config;
COMMIT;
