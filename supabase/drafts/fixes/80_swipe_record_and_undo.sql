-- Draft 80: likes/passes that work after the 14-day return, and a real Undo (fix list Dec 7 2026, items 7 + 8).
-- Findings: feature-verification-1202.md D1.9 / D1.10 / D1.11 (a like or pass on a profile that came back after 14 days hits the
-- unique key interest_cards(sender_id, recipient_id); senders have no UPDATE/DELETE right) and D4.1 (Undo deleted 0 rows: no DELETE policy).
-- Adds two SECURITY DEFINER RPCs for signed-in users; the table's policies are NOT widened.
--   record_swipe(recipient, 'like'|'pass') -> the caller's card. An earlier PASS is replaced (deleted + inserted again, so the
--       AFTER INSERT trigger check_mutual_match still creates the match on a like). An earlier like / Super Interest is kept as is.
--       Super Interests are refused here (paid; draft 75 send_super_interest is their only writer).
--   undo_last_swipe() -> the deleted card. Only the caller's newest card, only like/pass, only within 30 minutes, and never one that
--       already made a match (the other person has seen it).
-- Guards kept: restricted_write_guard (BEFORE INSERT) still runs (auth.uid() is set inside the RPC), the self-like CHECK, blocks.
-- Old app builds keep working: the direct INSERT policy is unchanged. The new web build falls back to it if this draft is not applied.
BEGIN;

CREATE OR REPLACE FUNCTION public.record_swipe(p_recipient_id uuid, p_action text)
RETURNS public.interest_cards
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_existing public.interest_cards;
  v_card public.interest_cards;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  IF p_action IS NULL OR p_action NOT IN ('like', 'pass') THEN
    RAISE EXCEPTION 'Unknown swipe action.' USING errcode = '22023';
  END IF;
  IF p_recipient_id IS NULL OR p_recipient_id = v_uid THEN
    RAISE EXCEPTION 'You cannot swipe on yourself.' USING errcode = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_recipient_id AND coalesce(u.is_deleted, false) = false) THEN
    RAISE EXCEPTION 'This profile is no longer available.' USING errcode = 'P0002';
  END IF;
  IF EXISTS (SELECT 1 FROM public.blocked_users b
              WHERE (b.blocker_id = v_uid AND b.blocked_id = p_recipient_id)
                 OR (b.blocker_id = p_recipient_id AND b.blocked_id = v_uid)) THEN
    RAISE EXCEPTION 'This profile is no longer available.' USING errcode = '42501';
  END IF;

  -- one writer at a time per pair (double click / two tabs)
  PERFORM pg_advisory_xact_lock(hashtext('swipe:' || v_uid::text || ':' || p_recipient_id::text));

  SELECT * INTO v_existing FROM public.interest_cards ic
   WHERE ic.sender_id = v_uid AND ic.recipient_id = p_recipient_id FOR UPDATE;

  IF v_existing.id IS NOT NULL THEN
    IF v_existing.action IN ('like', 'super_interest') THEN
      RETURN v_existing;                       -- already liked: nothing to change (a later pass does not take a like back)
    END IF;
    DELETE FROM public.interest_cards WHERE id = v_existing.id;   -- an old pass: replace it
  END IF;

  INSERT INTO public.interest_cards (sender_id, recipient_id, action)
  VALUES (v_uid, p_recipient_id, p_action)
  RETURNING * INTO v_card;
  RETURN v_card;
END $$;
REVOKE ALL ON FUNCTION public.record_swipe(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_swipe(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.undo_last_swipe()
RETURNS public.interest_cards
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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
END $$;
REVOKE ALL ON FUNCTION public.undo_last_swipe() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.undo_last_swipe() TO authenticated;

COMMIT;
