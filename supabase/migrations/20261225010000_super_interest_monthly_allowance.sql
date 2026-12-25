-- STATUS CORRECTION (Dec 25 2026, CTO-120): this change IS LIVE in production (lnjupgvvsbdooomvdjho).
-- The older "NOT APPLIED" / "PROPOSED" wording below is historical. Do NOT re-run it against production.
-- See supabase/migrations/README.md.
-- DRAFT — NOT APPLIED. Do not run against production without explicit approval.
-- Super Interest included allowance -> Errol's final Dec 14-15 2026 pricing.
--
-- Before (live lnjupgvvsbdooomvdjho, read with pg_get_functiondef on Dec 24 2026; = draft 136):
--   Free renter: 1 free Super Interest per week (Monday 00:00 America/New_York)
--   Plus:        5 free per month
--   Elite:       unlimited
-- After:
--   Free renter: 0 per month
--   Plus:        2 per month
--   Elite:       5 per month
--   Monthly reset (1st, 00:00 America/New_York), no rollover. Paid Super Interest packs never expire.
--
-- Unchanged on purpose:
--   * spend order after the included allowance: active 24-Hour Pass Super Interests, then paid credits
--     (the 24-Hour Pass is still a live backend SKU from draft 98; retiring it is a separate decision)
--   * score handling (p_score), already-sent handling, card replace, grants, RLS
--   * free_weekly_* columns stay in the table but are no longer used to grant anything
-- Return shape is unchanged. free_period is always 'month' and unlimited is always false after this.
-- Rollback: supabase/migrations/rollbacks/20261225010000_super_interest_monthly_allowance.rollback.sql

BEGIN;

-- Included Super Interests per calendar month (America/New_York), Dec 14-15 2026 final pricing:
--   Free ('basic') 0, Plus 2, Elite 5. Monthly reset, no rollover. Paid packs never expire.
CREATE OR REPLACE FUNCTION private.super_interest_monthly_allowance(p_plan text) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE p_plan WHEN 'elite' THEN 5 WHEN 'plus' THEN 2 ELSE 0 END
$$;
REVOKE ALL ON FUNCTION private.super_interest_monthly_allowance(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.send_super_interest(p_recipient_id uuid, p_score integer DEFAULT NULL::integer)
 RETURNS TABLE(interest_card_id uuid, spent_from text, free_remaining integer, paid_credits integer, unlimited boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid(); v_plan text; v_bal public.super_interest_balances%ROWTYPE;
  v_week timestamptz := private.super_interest_week_start(now()); v_month timestamptz := private.super_interest_month_start(now());
  v_week_used integer; v_month_used integer; v_card uuid; v_existing record; v_spent text; v_free_left integer; v_unlimited boolean := false;
  v_pass_left integer; v_allowance integer;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  IF p_recipient_id IS NULL OR p_recipient_id = v_uid THEN RAISE EXCEPTION 'Choose someone else.' USING errcode = '22023'; END IF;
  IF p_score IS NOT NULL AND (p_score < 0 OR p_score > 100) THEN
    RAISE EXCEPTION 'Compatibility score must be between 0 and 100.' USING errcode = '22023';
  END IF;
  IF public.current_app_role() <> 'renter' THEN RAISE EXCEPTION 'Super Interests are for renter accounts.' USING errcode = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_recipient_id) THEN RAISE EXCEPTION 'That person is not available.' USING errcode = 'P0002'; END IF;

  INSERT INTO public.super_interest_balances (user_id) VALUES (v_uid) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO v_bal FROM public.super_interest_balances b WHERE b.user_id = v_uid FOR UPDATE;
  v_plan := private.super_interest_plan(v_uid);
  v_allowance := private.super_interest_monthly_allowance(v_plan);
  v_week_used := CASE WHEN v_bal.free_weekly_period_start IS NULL OR v_bal.free_weekly_period_start < v_week THEN 0 ELSE v_bal.free_weekly_used END;
  v_month_used := CASE WHEN v_bal.free_monthly_period_start IS NULL OR v_bal.free_monthly_period_start < v_month THEN 0 ELSE v_bal.free_monthly_used END;

  SELECT ic.id, ic.action, ic.compatibility_score INTO v_existing FROM public.interest_cards ic WHERE ic.sender_id = v_uid AND ic.recipient_id = p_recipient_id FOR UPDATE;
  IF FOUND AND v_existing.action = 'super_interest' THEN
    IF v_existing.compatibility_score IS NULL AND p_score IS NOT NULL THEN
      UPDATE public.interest_cards SET compatibility_score = p_score WHERE id = v_existing.id;
    END IF;
    RETURN QUERY SELECT v_existing.id, 'already_sent'::text,
      greatest(0, v_allowance - v_month_used),
      v_bal.paid_credits, false;
    RETURN;
  END IF;

  SELECT CASE WHEN p.expires_at > now() THEN p.super_interests_left ELSE 0 END INTO v_pass_left
    FROM public.renter_day_passes p WHERE p.user_id = v_uid FOR UPDATE;
  v_pass_left := coalesce(v_pass_left, 0);

  -- Dec 14-15 2026 final pricing: included Super Interests are monthly for every plan
  -- (Free 0, Plus 2, Elite 5). No weekly free Super Interest, no unlimited plan, no rollover.
  IF v_month_used < v_allowance THEN
    v_month_used := v_month_used + 1; v_spent := 'free_monthly';
  ELSIF v_pass_left > 0 THEN
    v_spent := 'pass';
  ELSIF v_bal.paid_credits > 0 THEN
    v_spent := 'paid';
  ELSE
    RAISE EXCEPTION 'No Super Interests left. Upgrade for monthly Super Interests, or buy a pack.' USING errcode = 'P0001';
  END IF;

  IF v_spent = 'pass' THEN
    UPDATE public.renter_day_passes p SET super_interests_left = p.super_interests_left - 1, updated_at = now() WHERE p.user_id = v_uid;
  END IF;

  UPDATE public.super_interest_balances sib SET
    paid_credits = CASE WHEN v_spent = 'paid' THEN sib.paid_credits - 1 ELSE sib.paid_credits END,
    free_weekly_used = v_week_used, free_weekly_period_start = v_week,
    free_monthly_used = v_month_used, free_monthly_period_start = v_month,
    updated_at = now()
  WHERE sib.user_id = v_uid;

  IF v_existing.id IS NOT NULL THEN
    DELETE FROM public.interest_cards WHERE id = v_existing.id;
  END IF;
  INSERT INTO public.interest_cards (sender_id, recipient_id, action, compatibility_score)
  VALUES (v_uid, p_recipient_id, 'super_interest', coalesce(p_score, v_existing.compatibility_score)) RETURNING id INTO v_card;

  v_free_left := greatest(0, v_allowance - v_month_used);
  RETURN QUERY SELECT v_card, v_spent, v_free_left, (SELECT b.paid_credits FROM public.super_interest_balances b WHERE b.user_id = v_uid), v_unlimited;
END $function$
;

CREATE OR REPLACE FUNCTION public.get_my_super_interest_balance()
 RETURNS TABLE(plan text, free_remaining integer, free_allowance integer, free_period text, resets_at timestamp with time zone, paid_credits integer, unlimited boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid(); v_plan text; v_bal public.super_interest_balances%ROWTYPE;
  v_week timestamptz := private.super_interest_week_start(now()); v_month timestamptz := private.super_interest_month_start(now());
  v_week_used integer; v_month_used integer; v_allowance integer;
BEGIN
  IF v_uid IS NULL THEN RETURN; END IF;
  SELECT * INTO v_bal FROM public.super_interest_balances b WHERE b.user_id = v_uid;
  v_plan := private.super_interest_plan(v_uid);
  v_allowance := private.super_interest_monthly_allowance(v_plan);
  v_week_used := CASE WHEN v_bal.free_weekly_period_start IS NULL OR v_bal.free_weekly_period_start < v_week THEN 0 ELSE v_bal.free_weekly_used END;
  v_month_used := CASE WHEN v_bal.free_monthly_period_start IS NULL OR v_bal.free_monthly_period_start < v_month THEN 0 ELSE v_bal.free_monthly_used END;
  -- Dec 14-15 2026 final pricing: monthly allowance for every plan (Free 0, Plus 2, Elite 5), never unlimited.
  RETURN QUERY SELECT v_plan,
    greatest(0, v_allowance - v_month_used),
    v_allowance,
    'month'::text,
    v_month + interval '1 month',
    coalesce(v_bal.paid_credits, 0), false;
END $function$
;

COMMIT;
