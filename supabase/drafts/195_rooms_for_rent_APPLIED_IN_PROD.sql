-- STATUS CORRECTION (Dec 25 2026, CTO-120): this change IS LIVE in production (lnjupgvvsbdooomvdjho).
-- The older "NOT APPLIED" / "PROPOSED" wording below is historical. Do NOT re-run it against production.
-- See supabase/migrations/README.md.
-- DRAFT 195: "Rooms for rent" (per-room price + availability for multi-room listings). PROPOSED ONLY. NOT APPLIED.
-- Supersedes draft 190 (never applied). Errol approved the feature Dec 15 2026; applying this still needs its own OK.
-- Branch: rooms-phase2-1215. App flag: ROOMS_FOR_RENT_ENABLED / EXPO_PUBLIC_ROOMS_FOR_RENT_ENABLED (default false).
--
-- What changes vs 190:
--  * No room_pricing_mode / rent_per_room. Rows in listing_rooms ARE the per-room mode: every room has its own rent
--    (a host who wants "same price" types the same number). No rows = today's behaviour, untouched.
--  * Room rows carry: label, rent, size_sqft, notes, private_bath, available_date, photo_urls (a subset of the
--    listing's own photos, so no new storage), status open/rented, rented_at.
--  * Security deposit (NY: max one month's rent): with per-room rent the cap is the room's rent. Enforced both ways:
--    a room can't be cheaper than the listing deposit, and the listing deposit can't exceed its cheapest room.
--  * listing_room_interests: which room(s) a renter (or a renter's group) wants. Whole-listing interest keeps using
--    interest_cards with no rows here.
--  * Maintained listing columns (trigger): open_rooms_count, rooms_from_rent, rooms_next_available.
--    rooms_available stays the GENERATED column (bedrooms - host - existing roommates); readers use
--    COALESCE(open_rooms_count, rooms_available) as the effective open-room count, so marking a room rented lowers it.
--  * listings.rent is kept = sum of OPEN room rents (when at least one room is open) so flag-off readers still see
--    today's "total for the open rooms" meaning, and glm_refresh_on_listings (AFTER UPDATE OF rent) refreshes group
--    matches when a room is rented or re-priced.
-- Additive only. Rollback: 195_rooms_for_rent.rollback.sql.

BEGIN;

-- 1) Maintained summary columns on listings (NULL = no room rows = today's behaviour).
ALTER TABLE public.listings ADD COLUMN IF NOT EXISTS open_rooms_count INTEGER;
ALTER TABLE public.listings ADD COLUMN IF NOT EXISTS rooms_from_rent INTEGER;
ALTER TABLE public.listings ADD COLUMN IF NOT EXISTS rooms_next_available DATE;
COMMENT ON COLUMN public.listings.open_rooms_count IS 'Draft 195: open rows in listing_rooms (NULL = no rows; use rooms_available).';
COMMENT ON COLUMN public.listings.rooms_from_rent IS 'Draft 195: cheapest OPEN room rent (NULL = no rows or none open).';
COMMENT ON COLUMN public.listings.rooms_next_available IS 'Draft 195: earliest available_date among OPEN rooms.';

-- 2) One row per room for rent (one listing per apartment, never one listing per room).
CREATE TABLE IF NOT EXISTS public.listing_rooms (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id     UUID NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  position       SMALLINT NOT NULL DEFAULT 1,
  label          TEXT,
  rent           INTEGER NOT NULL,
  size_sqft      INTEGER,
  notes          TEXT,
  private_bath   BOOLEAN NOT NULL DEFAULT false,
  available_date DATE,
  photo_urls     TEXT[] NOT NULL DEFAULT '{}',
  status         TEXT NOT NULL DEFAULT 'open',
  rented_at      TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT listing_rooms_status_check   CHECK (status IN ('open', 'rented')),
  CONSTRAINT listing_rooms_rent_check     CHECK (rent >= 200 AND rent <= 50000),
  CONSTRAINT listing_rooms_sqft_check     CHECK (size_sqft IS NULL OR (size_sqft > 0 AND size_sqft <= 10000)),
  CONSTRAINT listing_rooms_label_check    CHECK (label IS NULL OR char_length(label) <= 60),
  CONSTRAINT listing_rooms_notes_check    CHECK (notes IS NULL OR char_length(notes) <= 300),
  CONSTRAINT listing_rooms_photos_check   CHECK (cardinality(photo_urls) <= 10),
  CONSTRAINT listing_rooms_position_check CHECK (position BETWEEN 1 AND 20),
  CONSTRAINT listing_rooms_position_unique UNIQUE (listing_id, position) DEFERRABLE INITIALLY IMMEDIATE
);
CREATE INDEX IF NOT EXISTS idx_listing_rooms_listing ON public.listing_rooms(listing_id);

-- 3) Validation (SECURITY DEFINER so it can read the listing whatever the caller's RLS; RLS below decides WHO may write).
CREATE OR REPLACE FUNCTION public.listing_rooms_validate()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  l RECORD;
  n INTEGER;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.listing_id IS DISTINCT FROM OLD.listing_id THEN
    RAISE EXCEPTION 'A room can''t be moved to another listing.' USING ERRCODE = '22023';
  END IF;
  -- Lock the listing row so two concurrent inserts can't both pass the room-count check.
  SELECT id, room_type, rooms_available, photos, deposit_mode, security_deposit
    INTO l FROM public.listings WHERE id = NEW.listing_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Listing not found.' USING ERRCODE = '23503'; END IF;
  IF lower(coalesce(l.room_type, '')) IN ('entire', 'entire_unit', 'entire_apartment', 'entire_place', 'apartment', 'whole', 'studio') THEN
    RAISE EXCEPTION 'Rooms for rent are only for room listings, not whole apartments.' USING ERRCODE = '22023';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF coalesce(l.rooms_available, 0) < 2 THEN
      RAISE EXCEPTION 'Add rooms one by one only when 2 or more rooms are open.' USING ERRCODE = '22023';
    END IF;
    SELECT count(*) INTO n FROM public.listing_rooms WHERE listing_id = NEW.listing_id;
    IF n >= l.rooms_available THEN
      RAISE EXCEPTION 'This listing has % open rooms, so it can have at most % rooms.', l.rooms_available, l.rooms_available USING ERRCODE = '22023';
    END IF;
  END IF;
  IF cardinality(NEW.photo_urls) > 0 AND NOT (NEW.photo_urls <@ coalesce(l.photos, '{}'::text[])) THEN
    RAISE EXCEPTION 'Room photos must be chosen from this listing''s photos.' USING ERRCODE = '22023';
  END IF;
  IF l.deposit_mode = 'amount' AND l.security_deposit IS NOT NULL AND l.security_deposit > NEW.rent THEN
    RAISE EXCEPTION 'The security deposit ($%) can''t be more than one month''s rent for this room ($%).', l.security_deposit, NEW.rent
      USING ERRCODE = '23514';
  END IF;
  NEW.label := nullif(btrim(coalesce(NEW.label, '')), '');
  NEW.notes := nullif(btrim(coalesce(NEW.notes, '')), '');
  IF NEW.status = 'rented' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'rented') THEN
    NEW.rented_at := now();
  ELSIF NEW.status = 'open' THEN
    NEW.rented_at := NULL;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.listing_rooms_validate() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_listing_rooms_validate ON public.listing_rooms;
CREATE TRIGGER trg_listing_rooms_validate
BEFORE INSERT OR UPDATE ON public.listing_rooms
FOR EACH ROW EXECUTE FUNCTION public.listing_rooms_validate();

-- 4) Keep the listing's summary columns (and rent = open total) in sync.
CREATE OR REPLACE FUNCTION public.sync_listing_rooms_summary()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  lid UUID := COALESCE(NEW.listing_id, OLD.listing_id);
  total_rows INTEGER; open_rows INTEGER; open_sum INTEGER; open_min INTEGER; next_date DATE; avail INTEGER;
BEGIN
  SELECT count(*), count(*) FILTER (WHERE status = 'open'),
         sum(rent) FILTER (WHERE status = 'open'), min(rent) FILTER (WHERE status = 'open'),
         min(available_date) FILTER (WHERE status = 'open')
    INTO total_rows, open_rows, open_sum, open_min, next_date
    FROM public.listing_rooms WHERE listing_id = lid;
  SELECT rooms_available INTO avail FROM public.listings WHERE id = lid;
  IF NOT FOUND THEN RETURN NULL; END IF; -- listing deleted (cascade)
  UPDATE public.listings SET
    open_rooms_count     = CASE WHEN total_rows = 0 THEN NULL ELSE LEAST(open_rows, GREATEST(coalesce(avail, 0), 0)) END,
    rooms_from_rent      = CASE WHEN total_rows = 0 THEN NULL ELSE open_min END,
    rooms_next_available = CASE WHEN total_rows = 0 THEN NULL ELSE next_date END,
    rent                 = CASE WHEN coalesce(open_sum, 0) > 0 THEN open_sum ELSE rent END
  WHERE id = lid
    AND (open_rooms_count IS DISTINCT FROM (CASE WHEN total_rows = 0 THEN NULL ELSE LEAST(open_rows, GREATEST(coalesce(avail, 0), 0)) END)
      OR rooms_from_rent IS DISTINCT FROM (CASE WHEN total_rows = 0 THEN NULL ELSE open_min END)
      OR rooms_next_available IS DISTINCT FROM (CASE WHEN total_rows = 0 THEN NULL ELSE next_date END)
      OR (coalesce(open_sum, 0) > 0 AND rent IS DISTINCT FROM open_sum));
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_listing_rooms_summary() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_listing_rooms_sync ON public.listing_rooms;
CREATE TRIGGER trg_listing_rooms_sync
AFTER INSERT OR UPDATE OR DELETE ON public.listing_rooms
FOR EACH ROW EXECUTE FUNCTION public.sync_listing_rooms_summary();

-- 5) Deposit cap from the listing side: the listing deposit can't exceed its cheapest room.
CREATE OR REPLACE FUNCTION public.listings_room_deposit_cap()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cheapest INTEGER;
BEGIN
  IF NEW.deposit_mode = 'amount' AND NEW.security_deposit IS NOT NULL THEN
    SELECT min(rent) INTO cheapest FROM public.listing_rooms WHERE listing_id = NEW.id;
    IF cheapest IS NOT NULL AND NEW.security_deposit > cheapest THEN
      RAISE EXCEPTION 'The security deposit ($%) can''t be more than one month''s rent for the cheapest room ($%).', NEW.security_deposit, cheapest
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.listings_room_deposit_cap() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_listings_room_deposit_cap ON public.listings;
CREATE TRIGGER trg_listings_room_deposit_cap
BEFORE UPDATE OF security_deposit, deposit_mode ON public.listings
FOR EACH ROW EXECUTE FUNCTION public.listings_room_deposit_cap();

-- 6) RLS on listing_rooms.
--    Read: whoever can see the listing row (the EXISTS runs under the caller's own listings RLS, so rooms are exactly as
--    visible as their listing: public active listings, the host's own drafts, related users via can_view_listing_row).
--    Write: ONLY the listing owner (listings.host_id = auth.uid()).
ALTER TABLE public.listing_rooms ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS listing_rooms_select ON public.listing_rooms;
CREATE POLICY listing_rooms_select ON public.listing_rooms FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.listings l WHERE l.id = listing_rooms.listing_id));
DROP POLICY IF EXISTS listing_rooms_owner_insert ON public.listing_rooms;
CREATE POLICY listing_rooms_owner_insert ON public.listing_rooms FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.listings l WHERE l.id = listing_rooms.listing_id AND l.host_id = auth.uid()));
DROP POLICY IF EXISTS listing_rooms_owner_update ON public.listing_rooms;
CREATE POLICY listing_rooms_owner_update ON public.listing_rooms FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.listings l WHERE l.id = listing_rooms.listing_id AND l.host_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.listings l WHERE l.id = listing_rooms.listing_id AND l.host_id = auth.uid()));
DROP POLICY IF EXISTS listing_rooms_owner_delete ON public.listing_rooms;
CREATE POLICY listing_rooms_owner_delete ON public.listing_rooms FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.listings l WHERE l.id = listing_rooms.listing_id AND l.host_id = auth.uid()));

REVOKE ALL ON public.listing_rooms FROM anon, authenticated;
GRANT SELECT ON public.listing_rooms TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.listing_rooms TO authenticated;

-- 7) Which room(s) a renter, or a renter's group, is interested in. No row = interest in the whole listing.
CREATE TABLE IF NOT EXISTS public.listing_room_interests (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id UUID NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  room_id    UUID NOT NULL REFERENCES public.listing_rooms(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  group_id   UUID REFERENCES public.preformed_groups(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT listing_room_interests_unique UNIQUE NULLS NOT DISTINCT (room_id, user_id, group_id)
);
CREATE INDEX IF NOT EXISTS idx_lri_listing ON public.listing_room_interests(listing_id);
CREATE INDEX IF NOT EXISTS idx_lri_user ON public.listing_room_interests(user_id);
CREATE INDEX IF NOT EXISTS idx_lri_group ON public.listing_room_interests(group_id) WHERE group_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.listing_room_interests_validate()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r RECORD;
BEGIN
  SELECT lr.listing_id, lr.status, l.host_id INTO r
    FROM public.listing_rooms lr JOIN public.listings l ON l.id = lr.listing_id WHERE lr.id = NEW.room_id;
  IF NOT FOUND OR r.listing_id IS DISTINCT FROM NEW.listing_id THEN
    RAISE EXCEPTION 'That room isn''t part of this listing.' USING ERRCODE = '22023';
  END IF;
  IF r.status <> 'open' THEN RAISE EXCEPTION 'That room has been rented.' USING ERRCODE = '22023'; END IF;
  IF r.host_id = NEW.user_id THEN RAISE EXCEPTION 'You can''t send interest to your own listing.' USING ERRCODE = '22023'; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.listing_room_interests_validate() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_listing_room_interests_validate ON public.listing_room_interests;
CREATE TRIGGER trg_listing_room_interests_validate
BEFORE INSERT ON public.listing_room_interests
FOR EACH ROW EXECUTE FUNCTION public.listing_room_interests_validate();

ALTER TABLE public.listing_room_interests ENABLE ROW LEVEL SECURITY;
-- Insert: as yourself, the listing must be visible to you, and a group row needs you to be a joined member.
DROP POLICY IF EXISTS lri_insert_own ON public.listing_room_interests;
CREATE POLICY lri_insert_own ON public.listing_room_interests FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.listings l WHERE l.id = listing_room_interests.listing_id)
    AND (group_id IS NULL OR group_id IN (
      SELECT m.preformed_group_id FROM public.preformed_group_members m WHERE m.user_id = auth.uid() AND m.status = 'joined'))
  );
-- Read: your own rows, rows for your group, and rows on listings you host (the host already sees who sent interest).
DROP POLICY IF EXISTS lri_select ON public.listing_room_interests;
CREATE POLICY lri_select ON public.listing_room_interests FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.listings l WHERE l.id = listing_room_interests.listing_id AND l.host_id = auth.uid())
    OR (group_id IS NOT NULL AND group_id IN (
      SELECT m.preformed_group_id FROM public.preformed_group_members m WHERE m.user_id = auth.uid() AND m.status = 'joined'))
  );
DROP POLICY IF EXISTS lri_delete_own ON public.listing_room_interests;
CREATE POLICY lri_delete_own ON public.listing_room_interests FOR DELETE TO authenticated
  USING (user_id = auth.uid());

REVOKE ALL ON public.listing_room_interests FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.listing_room_interests TO authenticated;

COMMIT;

-- Post-apply drift check (should return 0 rows):
-- SELECT l.id FROM public.listings l
--  LEFT JOIN LATERAL (SELECT count(*) FILTER (WHERE status='open') o, count(*) t FROM public.listing_rooms r WHERE r.listing_id = l.id) x ON true
--  WHERE (x.t = 0 AND l.open_rooms_count IS NOT NULL) OR (x.t > 0 AND l.open_rooms_count IS DISTINCT FROM LEAST(x.o, GREATEST(l.rooms_available,0)));
