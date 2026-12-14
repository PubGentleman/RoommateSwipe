-- Draft 182 (Errol, Dec 14 2026, CTO-55 decision change): renters have NO visible "I'm Interested" cap and no paid way
-- around one. Instead, a hidden server-side anti-spam limit: 50 per renter per rolling 24 hours, counting together
--   * listing interests: public.interest_cards rows with action = 'like' and a listing_id (Super Interests are separate,
--     already metered by send_super_interest, draft 75), and
--   * whole-apartment inquiries: new public.apartment_inquiries rows (draft 161; a follow-up on an open inquiry is not a
--     new row and does not count).
-- When hit, the insert fails with a generic message. The app shows only "You've reached today's limit, try again
-- tomorrow" (utils/interestLimit.ts recognizes the hint 'rhome_interest_limit'). No plan, credit or role lifts it; staff
-- (role admin/support) are exempt for testing.
--
-- Draft 161's own inline 20/day check was removed in the same change, so this is the only cap. Apply AFTER 161.
-- NOT APPLIED. Rollback: 182_hidden_interest_limit.rollback.sql.

BEGIN;

-- Fast counting for the rolling window.
CREATE INDEX IF NOT EXISTS interest_cards_sender_created_idx ON public.interest_cards (sender_id, created_at DESC);
CREATE INDEX IF NOT EXISTS apartment_inquiries_renter_created_idx ON public.apartment_inquiries (renter_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.renter_interest_count_24h(p_uid uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (
    (SELECT count(*) FROM public.interest_cards
      WHERE sender_id = p_uid AND action = 'like' AND listing_id IS NOT NULL AND created_at > now() - interval '24 hours')
  + (SELECT count(*) FROM public.apartment_inquiries
      WHERE renter_id = p_uid AND created_at > now() - interval '24 hours')
  )::integer;
$$;
REVOKE ALL ON FUNCTION public.renter_interest_count_24h(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._enforce_hidden_interest_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid;
  v_role text;
BEGIN
  IF TG_TABLE_NAME = 'interest_cards' THEN
    IF NEW.action IS DISTINCT FROM 'like' OR NEW.listing_id IS NULL THEN RETURN NEW; END IF;
    v_uid := NEW.sender_id;
  ELSE
    v_uid := NEW.renter_id;
  END IF;
  IF v_uid IS NULL THEN RETURN NEW; END IF;
  SELECT role INTO v_role FROM public.users WHERE id = v_uid;
  IF v_role IN ('admin', 'support') THEN RETURN NEW; END IF;
  -- Serialize per renter so two parallel sends can't both slip past the limit.
  PERFORM pg_advisory_xact_lock(hashtextextended('rhome_interest_limit:' || v_uid::text, 0));
  IF public.renter_interest_count_24h(v_uid) >= 50 THEN
    RAISE EXCEPTION 'You''ve reached today''s limit, try again tomorrow'
      USING errcode = 'P0001', hint = 'rhome_interest_limit';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public._enforce_hidden_interest_limit() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS interest_cards_hidden_limit ON public.interest_cards;
CREATE TRIGGER interest_cards_hidden_limit BEFORE INSERT ON public.interest_cards
  FOR EACH ROW EXECUTE FUNCTION public._enforce_hidden_interest_limit();

DROP TRIGGER IF EXISTS apartment_inquiries_hidden_limit ON public.apartment_inquiries;
CREATE TRIGGER apartment_inquiries_hidden_limit BEFORE INSERT ON public.apartment_inquiries
  FOR EACH ROW EXECUTE FUNCTION public._enforce_hidden_interest_limit();

COMMIT;
