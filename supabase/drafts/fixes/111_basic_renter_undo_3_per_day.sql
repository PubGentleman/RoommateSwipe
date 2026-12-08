-- Draft 111 (Dec 7 2026, Errol 9:29 PM ET): free renter undo limit for Basic 1 -> 3 per ET day.
-- Plus stays 5, Elite stays unlimited, enforcement (enforce_free_undo_limit) stays on.
-- The limit-reached message now states the limit ("your 3 free undos" / "your 1 free undo"), read from the config.
-- Rollback: 111_basic_renter_undo_3_per_day.rollback.sql

-- 1) config: default and live value
ALTER TABLE private.renter_addon_config ALTER COLUMN basic_daily_undos SET DEFAULT 3;
UPDATE private.renter_addon_config SET basic_daily_undos = 3, updated_at = now() WHERE id;

-- 2) undo_last_swipe: same as draft 110 except the limit-reached message
CREATE OR REPLACE FUNCTION public.undo_last_swipe()
 RETURNS interest_cards
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_card public.interest_cards;
  c private.renter_addon_config%ROWTYPE;
  v_plan text; v_limit integer; v_used integer; v_day date := (now() AT TIME ZONE 'America/New_York')::date;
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

  SELECT * INTO c FROM private.renter_addon_config WHERE id;
  IF c.enforce_free_undo_limit AND public.current_app_role() = 'renter' THEN
    v_plan := private.super_interest_plan(v_uid);
    IF v_plan <> 'elite' AND NOT (c.pass_unlimited_undo AND EXISTS (
         SELECT 1 FROM public.renter_day_passes p WHERE p.user_id = v_uid AND p.expires_at > now())) THEN
      v_limit := CASE WHEN v_plan = 'plus' THEN c.plus_daily_undos ELSE c.basic_daily_undos END;
      INSERT INTO public.renter_undo_usage (user_id, day, count) VALUES (v_uid, v_day, 0) ON CONFLICT DO NOTHING;
      SELECT x.count INTO v_used FROM public.renter_undo_usage x WHERE x.user_id = v_uid AND x.day = v_day FOR UPDATE;
      IF v_used >= v_limit THEN
        RAISE EXCEPTION 'You have used % free % for today. A 24-Hour Pass gives unlimited undos.',
          CASE WHEN v_limit = 1 THEN 'your' ELSE 'all ' || v_limit END,
          CASE WHEN v_limit = 1 THEN 'undo' ELSE 'undos' END
          USING errcode = 'P0001';
      END IF;
      UPDATE public.renter_undo_usage x SET count = x.count + 1 WHERE x.user_id = v_uid AND x.day = v_day;
    END IF;
  END IF;

  DELETE FROM public.interest_cards WHERE id = v_card.id;
  RETURN v_card;
END $function$;
