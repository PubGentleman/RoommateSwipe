-- Draft 156 (Dec 7 2026, 11:50 PM ET, AI go-live): hard daily spend cap for every xAI call, plus a one-switch kill.
-- Errol, 11:32 PM ET: "hard daily cap ... about $3 a day; when the cap is reached, fall back to the non-AI ranking" (he was overcharged once).
--
-- WHAT
--   public.ai_runtime_config   one row (id = true): enabled (master switch), daily_cap_micro (micro-USD; 3,000,000 = $3.00), model note.
--   public.ai_usage_daily      one row per (America/New_York day, feature): calls, blocked, est_micro (reserved), actual_micro (settled), updated_at.
--   public.ai_budget_reserve(p_feature, p_est_micro)  -> jsonb {ok, reason, spent_micro, cap_micro}   atomic: adds to today's counter only if it stays <= cap
--   public.ai_budget_settle(p_feature, p_est_micro, p_actual_micro, p_ok)                           replaces the reservation with the real cost
--   The Edge client (_shared/ai.ts + _shared/aiBudget.ts) calls reserve BEFORE each provider call. ok=false (cap reached, switched off, or the call itself
--   failing) means NO provider call and the caller uses its non-AI ranking. If this RPC is missing or unreachable the client FAILS CLOSED (no AI).
-- SAFETY
--   RLS on, no policies; table and function access revoked from anon/authenticated/public; only service_role can run the functions. No user data is stored:
--   only counts and dollars per feature per day. Additive only (new tables/functions); touches no existing object.
-- ROLLBACK: 156_ai_budget_cap.rollback.sql (drops the two functions and the two tables; the client then fails closed, so also set AI_KILL_ALL=true or redeploy the previous client).
BEGIN;

CREATE TABLE IF NOT EXISTS public.ai_runtime_config (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT true,
  daily_cap_micro bigint NOT NULL DEFAULT 3000000 CHECK (daily_cap_micro >= 0),
  note text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.ai_runtime_config (id, enabled, daily_cap_micro, note)
VALUES (true, true, 3000000, 'Dec 7 2026 go-live: $3.00/day cap (Errol)')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.ai_usage_daily (
  day date NOT NULL,
  feature text NOT NULL,
  calls integer NOT NULL DEFAULT 0,
  blocked integer NOT NULL DEFAULT 0,
  est_micro bigint NOT NULL DEFAULT 0,
  actual_micro bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (day, feature)
);

ALTER TABLE public.ai_runtime_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_runtime_config, public.ai_usage_daily FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.ai_runtime_config, public.ai_usage_daily TO service_role;

-- Today's spend = the sum over features of what is already counted: the real cost once settled, the reservation until then.
CREATE OR REPLACE FUNCTION public.ai_budget_reserve(p_feature text, p_est_micro bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_day date := (now() AT TIME ZONE 'America/New_York')::date;
  v_cfg public.ai_runtime_config;
  v_spent bigint;
  v_feature text := left(coalesce(nullif(trim(p_feature), ''), 'unknown'), 60);
  v_est bigint := greatest(coalesce(p_est_micro, 0), 0);
BEGIN
  SELECT * INTO v_cfg FROM public.ai_runtime_config WHERE id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'disabled', 'spent_micro', 0, 'cap_micro', 0);
  END IF;
  -- serialise concurrent reservations for the same day so two calls cannot both squeeze under the cap
  PERFORM pg_advisory_xact_lock(hashtext('ai_budget_' || v_day::text));
  SELECT coalesce(sum(est_micro), 0)::bigint INTO v_spent FROM public.ai_usage_daily WHERE day = v_day;
  IF NOT v_cfg.enabled THEN
    INSERT INTO public.ai_usage_daily (day, feature, blocked) VALUES (v_day, v_feature, 1)
      ON CONFLICT (day, feature) DO UPDATE SET blocked = public.ai_usage_daily.blocked + 1, updated_at = now();
    RETURN jsonb_build_object('ok', false, 'reason', 'disabled', 'spent_micro', v_spent, 'cap_micro', v_cfg.daily_cap_micro);
  END IF;
  IF v_spent + v_est > v_cfg.daily_cap_micro THEN
    INSERT INTO public.ai_usage_daily (day, feature, blocked) VALUES (v_day, v_feature, 1)
      ON CONFLICT (day, feature) DO UPDATE SET blocked = public.ai_usage_daily.blocked + 1, updated_at = now();
    RETURN jsonb_build_object('ok', false, 'reason', 'cap_reached', 'spent_micro', v_spent, 'cap_micro', v_cfg.daily_cap_micro);
  END IF;
  INSERT INTO public.ai_usage_daily (day, feature, calls, est_micro) VALUES (v_day, v_feature, 1, v_est)
    ON CONFLICT (day, feature) DO UPDATE SET calls = public.ai_usage_daily.calls + 1, est_micro = public.ai_usage_daily.est_micro + v_est, updated_at = now();
  RETURN jsonb_build_object('ok', true, 'reason', null, 'spent_micro', v_spent + v_est, 'cap_micro', v_cfg.daily_cap_micro);
END;
$function$;

-- Replace the reservation with what the call really cost (never below 0). If the day rolled over meanwhile, the entry of the reservation's own day is used.
CREATE OR REPLACE FUNCTION public.ai_budget_settle(p_feature text, p_est_micro bigint, p_actual_micro bigint, p_ok boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_day date := (now() AT TIME ZONE 'America/New_York')::date;
  v_feature text := left(coalesce(nullif(trim(p_feature), ''), 'unknown'), 60);
  v_est bigint := greatest(coalesce(p_est_micro, 0), 0);
  v_act bigint := greatest(coalesce(p_actual_micro, 0), 0);
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('ai_budget_' || v_day::text));
  UPDATE public.ai_usage_daily
     SET est_micro = greatest(est_micro - v_est + v_act, 0),
         actual_micro = actual_micro + v_act,
         updated_at = now()
   WHERE day = v_day AND feature = v_feature;
END;
$function$;

REVOKE ALL ON FUNCTION public.ai_budget_reserve(text, bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ai_budget_settle(text, bigint, bigint, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_budget_reserve(text, bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.ai_budget_settle(text, bigint, bigint, boolean) TO service_role;

COMMIT;
