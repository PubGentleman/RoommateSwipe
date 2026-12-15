-- DRAFT 190: "Rooms for rent" (phase 2). PROPOSED ONLY. NOT APPLIED. Needs Errol's approval.
-- Goal: one listing per apartment, with optional per-room price / size / photo, and per-room "rented".
-- Everything is additive. Existing listings keep working: no rows in listing_rooms = today's behaviour.

BEGIN;

-- 1) How the host priced the rooms.
--    'total'         = listings.rent is the total for all open rooms (today's meaning; default).
--    'same_per_room' = every open room costs the same (listings.rent_per_room).
--    'per_room'      = each room in listing_rooms has its own rent.
ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS room_pricing_mode TEXT NOT NULL DEFAULT 'total';
ALTER TABLE public.listings
  DROP CONSTRAINT IF EXISTS listings_room_pricing_mode_check;
ALTER TABLE public.listings
  ADD CONSTRAINT listings_room_pricing_mode_check
  CHECK (room_pricing_mode IN ('total', 'same_per_room', 'per_room'));

ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS rent_per_room INTEGER;
ALTER TABLE public.listings
  DROP CONSTRAINT IF EXISTS listings_rent_per_room_check;
ALTER TABLE public.listings
  ADD CONSTRAINT listings_rent_per_room_check
  CHECK (rent_per_room IS NULL OR (rent_per_room >= 200 AND rent_per_room <= 50000));

-- 2) One row per room that is for rent (never one listing per room).
CREATE TABLE IF NOT EXISTS public.listing_rooms (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id  UUID NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  position    SMALLINT NOT NULL DEFAULT 1,          -- Room 1, Room 2 ...
  label       TEXT,                                  -- optional, e.g. "Back bedroom"
  rent        INTEGER,                               -- monthly rent for this room (per_room mode)
  sqft        INTEGER,                               -- optional size
  photo_url   TEXT,                                  -- optional photo (same bucket rules as listing photos)
  status      TEXT NOT NULL DEFAULT 'open',          -- open | rented
  rented_at   TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT listing_rooms_status_check CHECK (status IN ('open', 'rented')),
  CONSTRAINT listing_rooms_rent_check CHECK (rent IS NULL OR (rent >= 200 AND rent <= 50000)),
  CONSTRAINT listing_rooms_sqft_check CHECK (sqft IS NULL OR (sqft > 0 AND sqft <= 10000)),
  CONSTRAINT listing_rooms_position_unique UNIQUE (listing_id, position)
);
CREATE INDEX IF NOT EXISTS idx_listing_rooms_listing ON public.listing_rooms(listing_id);
CREATE INDEX IF NOT EXISTS idx_listing_rooms_open ON public.listing_rooms(listing_id) WHERE status = 'open';

-- 3) RLS: anyone who can see the listing can see its rooms; only the listing's host (or assigned agent) can change them.
ALTER TABLE public.listing_rooms ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS listing_rooms_select ON public.listing_rooms;
CREATE POLICY listing_rooms_select ON public.listing_rooms
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.listings l
      WHERE l.id = listing_rooms.listing_id
        AND (l.available = true OR l.host_id = auth.uid() OR l.assigned_agent_id = auth.uid())
    )
  );
DROP POLICY IF EXISTS listing_rooms_host_write ON public.listing_rooms;
CREATE POLICY listing_rooms_host_write ON public.listing_rooms
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.listings l
      WHERE l.id = listing_rooms.listing_id
        AND (l.host_id = auth.uid() OR l.assigned_agent_id = auth.uid())
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.listings l
      WHERE l.id = listing_rooms.listing_id
        AND (l.host_id = auth.uid() OR l.assigned_agent_id = auth.uid())
    )
  );

-- 4) rooms_available must drop when a room is marked rented.
--    Today it is GENERATED ALWAYS AS (bedrooms - host - existing_roommates_count) STORED, and a generated
--    column cannot read another table. Options (pick one at review time):
--    (a) Keep the generated column and add a separate maintained column listings.open_rooms_count,
--        updated by a trigger on listing_rooms; matcher/Pi read COALESCE(open_rooms_count, rooms_available).
--    (b) Turn rooms_available into a normal column kept in sync by triggers on listings and listing_rooms.
--        Riskier: views, generated `available`, and any code that relies on it being generated.
--    Draft uses (a).
ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS open_rooms_count INTEGER;

CREATE OR REPLACE FUNCTION public.sync_listing_open_rooms()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  lid UUID := COALESCE(NEW.listing_id, OLD.listing_id);
  total_rows INTEGER;
  open_rows INTEGER;
BEGIN
  SELECT count(*), count(*) FILTER (WHERE status = 'open')
    INTO total_rows, open_rows
    FROM public.listing_rooms WHERE listing_id = lid;
  UPDATE public.listings
     SET open_rooms_count = CASE WHEN total_rows = 0 THEN NULL ELSE open_rows END
   WHERE id = lid;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_listing_rooms_sync_open ON public.listing_rooms;
CREATE TRIGGER trg_listing_rooms_sync_open
AFTER INSERT OR UPDATE OR DELETE ON public.listing_rooms
FOR EACH ROW EXECUTE FUNCTION public.sync_listing_open_rooms();

-- 5) Keep listings.rent meaningful for old readers when the host prices per room:
--    app writes listings.rent = sum of OPEN room rents (same_per_room: rent_per_room * open rooms).
--    Then today's "rent / rooms_available" split still gives the right per-room figure for equal rooms,
--    and readers that show listings.rent as a total stay correct. Done in listingService, not a trigger.

COMMIT;

-- Rollback (if ever applied):
-- DROP TRIGGER IF EXISTS trg_listing_rooms_sync_open ON public.listing_rooms;
-- DROP FUNCTION IF EXISTS public.sync_listing_open_rooms();
-- DROP TABLE IF EXISTS public.listing_rooms;
-- ALTER TABLE public.listings DROP COLUMN IF EXISTS open_rooms_count, DROP COLUMN IF EXISTS rent_per_room, DROP COLUMN IF EXISTS room_pricing_mode;
