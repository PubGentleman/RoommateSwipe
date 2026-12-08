-- Rollback for draft 98. Restores the live definitions captured Dec 7 2026 ~9:05 PM ET (md5: can_send_in_match 78c291de, send_super_interest e6866e3d, undo_last_swipe 4d23753d)
-- and drops the draft-98 objects. WARNING: drops purchased pass / credit balances; export renter_addon_purchases first if any exist.
BEGIN;
CREATE OR REPLACE FUNCTION public.can_send_in_match(p_match uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.matches m
    where m.id = p_match
      and m.status = 'matched'
      and m.user_id_1 <> m.user_id_2
      and (m.match_type in ('mutual', 'super_interest', 'support') or (m.match_type = 'cold' and m.listing_id is not null))
      and (select auth.uid()) in (m.user_id_1, m.user_id_2)
      and not exists (
        select 1 from public.blocked_users b
        where b.blocker_id = case when m.user_id_1 = (select auth.uid()) then m.user_id_2 else m.user_id_1 end
          and b.blocked_id = (select auth.uid())
      )
  );
$function$;

CREATE OR REPLACE FUNCTION public.undo_last_swipe()
 RETURNS interest_cards
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_card public.interest_cards;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  IF private.is_restricted(v_uid) THEN RAISE EXCEPTION 'This account is paused.' USING errcode = '42501'; END IF;

  SELECT * INTO v_card FROM public.interest_cards ic
   WHERE ic.sender_id = v_uid
   ORDER BY ic.created_at DESC NULLS LAST
   LIMIT 1
   FOR UPDATE;

  IF v_card.id IS NULL THEN RAISE EXCEPTION 'Nothing to undo.' USING errcode = 'P0002'; END IF;
  IF v_card.action = 'super_interest' THEN
    RAISE EXCEPTION 'A Super Interest cannot be undone.' USING errcode = 'P0001';
  END IF;
  IF v_card.created_at < now() - interval '30 minutes' THEN
    RAISE EXCEPTION 'You can only undo your last swipe within 30 minutes.' USING errcode = 'P0001';
  END IF;
  IF v_card.action = 'like' AND EXISTS (
       SELECT 1 FROM public.matches m
        WHERE m.status = 'matched'
          AND ((m.user_id_1 = v_uid AND m.user_id_2 = v_card.recipient_id)
            OR (m.user_id_2 = v_uid AND m.user_id_1 = v_card.recipient_id))) THEN
    RAISE EXCEPTION 'You already matched with this person, so this like cannot be undone.' USING errcode = 'P0001';
  END IF;

  DELETE FROM public.interest_cards WHERE id = v_card.id;
  RETURN v_card;
END $function$;

CREATE OR REPLACE FUNCTION public.send_super_interest(p_recipient_id uuid)
 RETURNS TABLE(interest_card_id uuid, spent_from text, free_remaining integer, paid_credits integer, unlimited boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid(); v_plan text; v_bal public.super_interest_balances%ROWTYPE;
  v_week timestamptz := private.super_interest_week_start(now()); v_month timestamptz := private.super_interest_month_start(now());
  v_week_used integer; v_month_used integer; v_card uuid; v_existing record; v_spent text; v_free_left integer; v_unlimited boolean := false;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  IF p_recipient_id IS NULL OR p_recipient_id = v_uid THEN RAISE EXCEPTION 'Choose someone else.' USING errcode = '22023'; END IF;
  IF public.current_app_role() <> 'renter' THEN RAISE EXCEPTION 'Super Interests are for renter accounts.' USING errcode = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_recipient_id) THEN RAISE EXCEPTION 'That person is not available.' USING errcode = 'P0002'; END IF;

  INSERT INTO public.super_interest_balances (user_id) VALUES (v_uid) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO v_bal FROM public.super_interest_balances b WHERE b.user_id = v_uid FOR UPDATE;
  v_plan := private.super_interest_plan(v_uid);
  v_week_used := CASE WHEN v_bal.free_weekly_period_start IS NULL OR v_bal.free_weekly_period_start < v_week THEN 0 ELSE v_bal.free_weekly_used END;
  v_month_used := CASE WHEN v_bal.free_monthly_period_start IS NULL OR v_bal.free_monthly_period_start < v_month THEN 0 ELSE v_bal.free_monthly_used END;

  -- Already sent? Don't charge twice.
  SELECT ic.id, ic.action INTO v_existing FROM public.interest_cards ic WHERE ic.sender_id = v_uid AND ic.recipient_id = p_recipient_id FOR UPDATE;
  IF FOUND AND v_existing.action = 'super_interest' THEN
    RETURN QUERY SELECT v_existing.id, 'already_sent'::text,
      CASE WHEN v_plan = 'elite' THEN NULL WHEN v_plan = 'plus' THEN greatest(0, 5 - v_month_used) ELSE greatest(0, 1 - v_week_used) END,
      v_bal.paid_credits, v_plan = 'elite';
    RETURN;
  END IF;

  IF v_plan = 'elite' THEN
    v_spent := 'unlimited'; v_unlimited := true;
  ELSIF v_plan = 'plus' AND v_month_used < 5 THEN
    v_month_used := v_month_used + 1; v_spent := 'free_monthly';
  ELSIF v_plan = 'basic' AND v_week_used < 1 THEN
    v_week_used := v_week_used + 1; v_spent := 'free_weekly';
  ELSIF v_bal.paid_credits > 0 THEN
    v_spent := 'paid';
  ELSE
    RAISE EXCEPTION 'No Super Interests left. Your free Super Interest resets soon, or buy more.' USING errcode = 'P0001';
  END IF;

  -- aliases: the OUT column paid_credits (RETURNS TABLE) would otherwise be ambiguous with the table column
  UPDATE public.super_interest_balances sib SET
    paid_credits = CASE WHEN v_spent = 'paid' THEN sib.paid_credits - 1 ELSE sib.paid_credits END,
    free_weekly_used = v_week_used, free_weekly_period_start = v_week,
    free_monthly_used = v_month_used, free_monthly_period_start = v_month,
    updated_at = now()
  WHERE sib.user_id = v_uid;

  IF v_existing.id IS NOT NULL THEN
    -- Upgrade an earlier like / pass. The BEFORE UPDATE guard forbids changing action while auth.uid() is set, so
    -- replace the row; the AFTER INSERT triggers (mutual match + super-interest alert) then run.
    DELETE FROM public.interest_cards WHERE id = v_existing.id;
  END IF;
  INSERT INTO public.interest_cards (sender_id, recipient_id, action) VALUES (v_uid, p_recipient_id, 'super_interest') RETURNING id INTO v_card;

  v_free_left := CASE WHEN v_plan = 'elite' THEN NULL WHEN v_plan = 'plus' THEN greatest(0, 5 - v_month_used) ELSE greatest(0, 1 - v_week_used) END;
  RETURN QUERY SELECT v_card, v_spent, v_free_left, (SELECT b.paid_credits FROM public.super_interest_balances b WHERE b.user_id = v_uid), v_unlimited;
END $function$;
REVOKE ALL ON FUNCTION public.send_super_interest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_super_interest(uuid) TO authenticated;
DROP FUNCTION IF EXISTS public.send_message_request(uuid, text);
DROP FUNCTION IF EXISTS public.get_my_renter_addons();
DROP FUNCTION IF EXISTS public.add_message_credits(uuid, text, integer, integer, text);
DROP FUNCTION IF EXISTS public.grant_renter_day_pass(uuid, text, integer, text, timestamptz);
DROP FUNCTION IF EXISTS private.app_role_of(uuid);
DROP TABLE IF EXISTS private.message_requests;
DROP TABLE IF EXISTS public.renter_undo_usage;
DROP TABLE IF EXISTS public.renter_addon_purchases;
DROP TABLE IF EXISTS public.renter_day_passes;
DROP TABLE IF EXISTS public.message_pack_balances;
DROP TABLE IF EXISTS private.renter_addon_config;
-- draft 66 guard function (unused; no trigger was ever attached)
CREATE OR REPLACE FUNCTION public.guard_renter_one_off_grants()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE acct text;
BEGIN
  SELECT CASE WHEN u.role = 'renter' THEN 'renter' ELSE 'other' END INTO acct FROM public.users u WHERE u.id = NEW.user_id;
  IF acct = 'renter' THEN
    IF TG_OP = 'INSERT' AND COALESCE(NEW.credits, 0) > 0 THEN RAISE EXCEPTION 'renter one-off purchases are not for sale yet' USING ERRCODE = '42501'; END IF;
    IF TG_OP = 'UPDATE' AND COALESCE(NEW.credits, 0) > COALESCE(OLD.credits, 0) THEN RAISE EXCEPTION 'renter one-off purchases are not for sale yet' USING ERRCODE = '42501'; END IF;
  END IF;
  RETURN NEW;
END;
$function$;
COMMIT;
