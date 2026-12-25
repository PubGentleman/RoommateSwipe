-- DRAFT ROLLBACK — NOT APPLIED. Restores the live Dec 24 2026 definitions exactly
-- (Free 1/week, Plus 5/month, Elite unlimited), as read with pg_get_functiondef, and drops the
-- monthly allowance helper added by 20261225010000_super_interest_monthly_allowance_NOT_APPLIED.sql.

BEGIN;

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
  v_pass_left integer;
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
  v_week_used := CASE WHEN v_bal.free_weekly_period_start IS NULL OR v_bal.free_weekly_period_start < v_week THEN 0 ELSE v_bal.free_weekly_used END;
  v_month_used := CASE WHEN v_bal.free_monthly_period_start IS NULL OR v_bal.free_monthly_period_start < v_month THEN 0 ELSE v_bal.free_monthly_used END;

  SELECT ic.id, ic.action, ic.compatibility_score INTO v_existing FROM public.interest_cards ic WHERE ic.sender_id = v_uid AND ic.recipient_id = p_recipient_id FOR UPDATE;
  IF FOUND AND v_existing.action = 'super_interest' THEN
    IF v_existing.compatibility_score IS NULL AND p_score IS NOT NULL THEN
      UPDATE public.interest_cards SET compatibility_score = p_score WHERE id = v_existing.id;
    END IF;
    RETURN QUERY SELECT v_existing.id, 'already_sent'::text,
      CASE WHEN v_plan = 'elite' THEN NULL WHEN v_plan = 'plus' THEN greatest(0, 5 - v_month_used) ELSE greatest(0, 1 - v_week_used) END,
      v_bal.paid_credits, v_plan = 'elite';
    RETURN;
  END IF;

  SELECT CASE WHEN p.expires_at > now() THEN p.super_interests_left ELSE 0 END INTO v_pass_left
    FROM public.renter_day_passes p WHERE p.user_id = v_uid FOR UPDATE;
  v_pass_left := coalesce(v_pass_left, 0);

  IF v_plan = 'elite' THEN
    v_spent := 'unlimited'; v_unlimited := true;
  ELSIF v_plan = 'plus' AND v_month_used < 5 THEN
    v_month_used := v_month_used + 1; v_spent := 'free_monthly';
  ELSIF v_plan = 'basic' AND v_week_used < 1 THEN
    v_week_used := v_week_used + 1; v_spent := 'free_weekly';
  ELSIF v_pass_left > 0 THEN
    v_spent := 'pass';
  ELSIF v_bal.paid_credits > 0 THEN
    v_spent := 'paid';
  ELSE
    RAISE EXCEPTION 'No Super Interests left. Your free Super Interest resets soon, or buy more.' USING errcode = 'P0001';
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

  v_free_left := CASE WHEN v_plan = 'elite' THEN NULL WHEN v_plan = 'plus' THEN greatest(0, 5 - v_month_used) ELSE greatest(0, 1 - v_week_used) END;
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
  v_week_used integer; v_month_used integer;
BEGIN
  IF v_uid IS NULL THEN RETURN; END IF;
  SELECT * INTO v_bal FROM public.super_interest_balances b WHERE b.user_id = v_uid;
  v_plan := private.super_interest_plan(v_uid);
  v_week_used := CASE WHEN v_bal.free_weekly_period_start IS NULL OR v_bal.free_weekly_period_start < v_week THEN 0 ELSE v_bal.free_weekly_used END;
  v_month_used := CASE WHEN v_bal.free_monthly_period_start IS NULL OR v_bal.free_monthly_period_start < v_month THEN 0 ELSE v_bal.free_monthly_used END;
  RETURN QUERY SELECT v_plan,
    CASE WHEN v_plan = 'elite' THEN NULL WHEN v_plan = 'plus' THEN greatest(0, 5 - v_month_used) ELSE greatest(0, 1 - v_week_used) END,
    CASE WHEN v_plan = 'elite' THEN NULL WHEN v_plan = 'plus' THEN 5 ELSE 1 END,
    CASE WHEN v_plan = 'elite' THEN 'unlimited' WHEN v_plan = 'plus' THEN 'month' ELSE 'week' END,
    CASE WHEN v_plan = 'plus' THEN v_month + interval '1 month' ELSE v_week + interval '1 week' END,
    coalesce(v_bal.paid_credits, 0), v_plan = 'elite';
END $function$
;

REVOKE ALL ON FUNCTION public.send_super_interest(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_super_interest(uuid, integer) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_my_super_interest_balance() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_super_interest_balance() TO authenticated, service_role;

DROP FUNCTION IF EXISTS private.super_interest_monthly_allowance(text);

COMMIT;
