-- Draft 157 (Dec 7 2026, AI go-live): one-switch kill, cap setter and a status read for the AI spend cap (builds on draft 156).
--   select public.ai_set_enabled(false);          -- Pi OFF everywhere within seconds (no redeploy, no secret change): every call returns 'budget_cap' -> non-AI path
--   select public.ai_set_enabled(true);           -- back on
--   select public.ai_set_daily_cap_usd(3.00);     -- change the cap (dollars per America/New_York day)
--   select * from public.ai_budget_status();      -- today's calls, blocked, estimated and settled dollars, cap, switch
-- Only service_role can run them (SQL editor / MCP execute_sql run as a privileged role). No user data.
-- ROLLBACK: 157_ai_kill_switch_and_status.rollback.sql (drops the three functions; the switch itself is the 'enabled' column from draft 156).
BEGIN;

CREATE OR REPLACE FUNCTION public.ai_set_enabled(p_enabled boolean)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path TO ''
AS $function$
  UPDATE public.ai_runtime_config SET enabled = p_enabled, updated_at = now(), note = coalesce(note, '') WHERE id RETURNING enabled;
$function$;

CREATE OR REPLACE FUNCTION public.ai_set_daily_cap_usd(p_usd numeric)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE v_micro bigint;
BEGIN
  IF p_usd IS NULL OR p_usd < 0 OR p_usd > 50 THEN RAISE EXCEPTION 'cap must be between 0 and 50 USD' USING errcode = '22023'; END IF;
  v_micro := round(p_usd * 1000000)::bigint;
  UPDATE public.ai_runtime_config SET daily_cap_micro = v_micro, updated_at = now() WHERE id;
  RETURN p_usd;
END;
$function$;

CREATE OR REPLACE FUNCTION public.ai_budget_status()
RETURNS TABLE (day date, feature text, calls integer, blocked integer, est_usd numeric, actual_usd numeric, cap_usd numeric, enabled boolean)
LANGUAGE sql
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT u.day, u.feature, u.calls, u.blocked, round(u.est_micro / 1000000.0, 4), round(u.actual_micro / 1000000.0, 4),
         round(c.daily_cap_micro / 1000000.0, 2), c.enabled
    FROM public.ai_usage_daily u CROSS JOIN public.ai_runtime_config c
   WHERE u.day >= (now() AT TIME ZONE 'America/New_York')::date - 6
   ORDER BY u.day DESC, u.feature;
$function$;

REVOKE ALL ON FUNCTION public.ai_set_enabled(boolean), public.ai_set_daily_cap_usd(numeric), public.ai_budget_status() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_set_enabled(boolean), public.ai_set_daily_cap_usd(numeric), public.ai_budget_status() TO service_role;

COMMIT;
