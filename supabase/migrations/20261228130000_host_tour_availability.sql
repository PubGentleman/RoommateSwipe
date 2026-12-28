-- Tour scheduling + calendar sync (Dec 28 2026).
-- Additive only. NOT applied to production.
--  - host_tour_availability: weekly / one-date tour windows a host publishes per listing (New York time).
--  - apartment_inquiries: tour_type, availability_slot_id, confirmed_at (set by trigger only when a tour is scheduled).
--  - tour_calendar_sync: per-user record of the phone-calendar event / web export for a CONFIRMED tour.
--  - RPCs: list_listing_tour_slots (renters read open slots), book_listing_tour_slot (renter requests an open slot;
--    still needs the host to accept), list_my_confirmed_tours (confirmed tours for the in-app calendar + chat card).
-- Locked rule (Errol, Dec 28 2026): a tour reaches the host's in-app calendar and the renter's phone calendar ONLY
-- once it is confirmed (status 'tour_scheduled'). Pending / counter-proposed requests are never synced.
-- Rollback: supabase/migrations/rollbacks/20261228130000_host_tour_availability.rollback.sql

-- ---------------------------------------------------------------- availability windows -------------------------
CREATE TABLE IF NOT EXISTS public.host_tour_availability (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  host_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  weekday smallint CHECK (weekday IS NULL OR weekday BETWEEN 0 AND 6),   -- 0 = Sunday, New York calendar
  specific_date date,
  start_minute smallint NOT NULL CHECK (start_minute BETWEEN 0 AND 1439),
  end_minute smallint NOT NULL CHECK (end_minute BETWEEN 1 AND 1440),
  slot_minutes smallint NOT NULL DEFAULT 30 CHECK (slot_minutes IN (15, 30, 45, 60)),
  tour_type text NOT NULL DEFAULT 'in_person' CHECK (tour_type IN ('in_person', 'virtual', 'either')),
  timezone text NOT NULL DEFAULT 'America/New_York' CHECK (timezone = 'America/New_York'),
  is_open boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT host_tour_availability_day CHECK (
    (weekday IS NOT NULL AND specific_date IS NULL) OR (weekday IS NULL AND specific_date IS NOT NULL)
  ),
  CONSTRAINT host_tour_availability_range CHECK (end_minute > start_minute)
);
CREATE INDEX IF NOT EXISTS host_tour_availability_listing ON public.host_tour_availability (listing_id) WHERE is_open;
CREATE INDEX IF NOT EXISTS host_tour_availability_host ON public.host_tour_availability (host_id);

ALTER TABLE public.host_tour_availability ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.host_tour_availability FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.host_tour_availability TO authenticated;

DROP POLICY IF EXISTS host_tour_availability_host_select ON public.host_tour_availability;
CREATE POLICY host_tour_availability_host_select ON public.host_tour_availability
  FOR SELECT TO authenticated
  USING (host_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS host_tour_availability_host_insert ON public.host_tour_availability;
CREATE POLICY host_tour_availability_host_insert ON public.host_tour_availability
  FOR INSERT TO authenticated
  WITH CHECK (
    host_id = (SELECT auth.uid())
    AND public.is_host_account()
    AND EXISTS (SELECT 1 FROM public.listings l WHERE l.id = listing_id AND l.host_id = (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS host_tour_availability_host_update ON public.host_tour_availability;
CREATE POLICY host_tour_availability_host_update ON public.host_tour_availability
  FOR UPDATE TO authenticated
  USING (host_id = (SELECT auth.uid()))
  WITH CHECK (
    host_id = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.listings l WHERE l.id = listing_id AND l.host_id = (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS host_tour_availability_host_delete ON public.host_tour_availability;
CREATE POLICY host_tour_availability_host_delete ON public.host_tour_availability
  FOR DELETE TO authenticated
  USING (host_id = (SELECT auth.uid()));

-- Renters read open windows only through list_listing_tour_slots (below), which also hides already-booked times.

-- ---------------------------------------------------------------- inquiry confirmation metadata ----------------
ALTER TABLE public.apartment_inquiries
  ADD COLUMN IF NOT EXISTS tour_type text,
  ADD COLUMN IF NOT EXISTS availability_slot_id uuid REFERENCES public.host_tour_availability(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS confirmed_at timestamptz;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'apartment_inquiries_tour_type') THEN
    ALTER TABLE public.apartment_inquiries
      ADD CONSTRAINT apartment_inquiries_tour_type CHECK (tour_type IS NULL OR tour_type IN ('in_person', 'virtual'));
  END IF;
END $$;

-- confirmed_at is stamped exactly when a tour becomes scheduled, and cleared if it stops being scheduled.
CREATE OR REPLACE FUNCTION private.stamp_tour_confirmed_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'tour_scheduled' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'tour_scheduled') THEN
    NEW.confirmed_at := now();
  ELSIF NEW.status IS DISTINCT FROM 'tour_scheduled' THEN
    NEW.confirmed_at := NULL;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.stamp_tour_confirmed_at() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS apartment_inquiries_stamp_confirmed ON public.apartment_inquiries;
CREATE TRIGGER apartment_inquiries_stamp_confirmed
  BEFORE INSERT OR UPDATE OF status ON public.apartment_inquiries
  FOR EACH ROW EXECUTE FUNCTION private.stamp_tour_confirmed_at();

-- ---------------------------------------------------------------- per-user calendar sync record ----------------
CREATE TABLE IF NOT EXISTS public.tour_calendar_sync (
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  inquiry_id uuid NOT NULL REFERENCES public.apartment_inquiries(id) ON DELETE CASCADE,
  calendar_event_id text CHECK (calendar_event_id IS NULL OR char_length(calendar_event_id) <= 200),
  platform text NOT NULL CHECK (platform IN ('ios', 'android', 'web')),
  status text NOT NULL DEFAULT 'added' CHECK (status IN ('added', 'removed', 'declined')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, inquiry_id)
);
ALTER TABLE public.tour_calendar_sync ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tour_calendar_sync FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tour_calendar_sync TO authenticated;

-- Only the renter or host of a CONFIRMED tour may record a sync for it.
DROP POLICY IF EXISTS tour_calendar_sync_own_select ON public.tour_calendar_sync;
CREATE POLICY tour_calendar_sync_own_select ON public.tour_calendar_sync
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS tour_calendar_sync_own_insert ON public.tour_calendar_sync;
CREATE POLICY tour_calendar_sync_own_insert ON public.tour_calendar_sync
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.apartment_inquiries i
      WHERE i.id = inquiry_id AND i.status = 'tour_scheduled'
        AND (SELECT auth.uid()) IN (i.renter_id, i.host_id)
    )
  );

DROP POLICY IF EXISTS tour_calendar_sync_own_update ON public.tour_calendar_sync;
CREATE POLICY tour_calendar_sync_own_update ON public.tour_calendar_sync
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS tour_calendar_sync_own_delete ON public.tour_calendar_sync;
CREATE POLICY tour_calendar_sync_own_delete ON public.tour_calendar_sync
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

-- ---------------------------------------------------------------- helpers --------------------------------------
CREATE OR REPLACE FUNCTION private.tour_listing_is_live(l public.listings)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT coalesce(l.is_active, false) AND NOT coalesce(l.is_paused, false) AND NOT coalesce(l.is_rented, false)
$$;
REVOKE ALL ON FUNCTION private.tour_listing_is_live(public.listings) FROM PUBLIC, anon, authenticated;

-- Open  tour slots for one listing over the next p_days (max 30), New York wall clock, minus times already
-- confirmed for that listing, minus anything starting within the next hour. Returns no rows when signed out.
CREATE OR REPLACE FUNCTION public.list_listing_tour_slots(p_listing_id uuid, p_days integer DEFAULT 14)
RETURNS TABLE (slot_start timestamptz, slot_end timestamptz, tour_type text, availability_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_days integer := least(greatest(coalesce(p_days, 14), 1), 30);
  v_host uuid;
BEGIN
  IF v_uid IS NULL THEN RETURN; END IF;
  SELECT l.host_id INTO v_host FROM public.listings l
   WHERE l.id = p_listing_id AND (private.tour_listing_is_live(l) OR l.host_id = v_uid);
  IF v_host IS NULL OR v_host = v_uid THEN RETURN; END IF;

  RETURN QUERY
  WITH days AS (
    SELECT ((now() AT TIME ZONE 'America/New_York')::date + g.i) AS d
      FROM generate_series(0, v_days) AS g(i)
  ),
  windows AS (
    SELECT a.id, a.tour_type, a.slot_minutes, a.start_minute, a.end_minute, days.d
      FROM public.host_tour_availability a
      JOIN days ON (a.specific_date = days.d)
        OR (a.specific_date IS NULL AND a.weekday = extract(dow FROM days.d)::smallint)
     WHERE a.listing_id = p_listing_id AND a.is_open
  ),
  slots AS (
    SELECT w.id, w.tour_type, w.slot_minutes,
           ((w.d + make_interval(mins => m.s)) AT TIME ZONE 'America/New_York') AS s_start
      FROM windows w
      CROSS JOIN LATERAL generate_series(w.start_minute, w.end_minute - w.slot_minutes, w.slot_minutes) AS m(s)
  )
  SELECT DISTINCT ON (s.s_start) s.s_start, s.s_start + make_interval(mins => s.slot_minutes), s.tour_type, s.id
    FROM slots s
   WHERE s.s_start > now() + interval '1 hour'
     AND NOT EXISTS (
       SELECT 1 FROM public.apartment_inquiries i
        WHERE i.listing_id = p_listing_id AND i.status = 'tour_scheduled' AND i.tour_time = s.s_start
     )
   ORDER BY s.s_start, s.id;
END $$;
REVOKE ALL ON FUNCTION public.list_listing_tour_slots(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_listing_tour_slots(uuid, integer) TO authenticated;

-- Renter asks for ONE open slot. This sends a normal tour request for that time (status 'sent'); the host still
-- accepts it. Nothing is confirmed and nothing reaches any calendar until the host accepts.
CREATE OR REPLACE FUNCTION public.book_listing_tour_slot(
  p_listing_id uuid, p_slot_start timestamptz, p_tour_type text DEFAULT NULL,
  p_note text DEFAULT NULL, p_share jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_slot record;
  v_res jsonb;
  v_type text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  SELECT * INTO v_slot FROM public.list_listing_tour_slots(p_listing_id, 30) s WHERE s.slot_start = p_slot_start LIMIT 1;
  IF v_slot.slot_start IS NULL THEN
    RAISE EXCEPTION 'That tour time is no longer open. Please pick another.' USING errcode = '22023';
  END IF;
  v_type := CASE
    WHEN p_tour_type IN ('in_person', 'virtual') AND (v_slot.tour_type = 'either' OR v_slot.tour_type = p_tour_type) THEN p_tour_type
    WHEN v_slot.tour_type = 'virtual' THEN 'virtual'
    ELSE 'in_person'
  END;
  v_res := public.send_apartment_inquiry(p_listing_id, 'tour', ARRAY[p_slot_start], p_note, coalesce(p_share, '{}'::jsonb));
  UPDATE public.apartment_inquiries
     SET tour_type = v_type, availability_slot_id = v_slot.availability_id
   WHERE id = (v_res ->> 'inquiry_id')::uuid AND renter_id = v_uid;
  RETURN v_res || jsonb_build_object('slot_start', p_slot_start, 'tour_type', v_type, 'awaiting_host', true);
END $$;
REVOKE ALL ON FUNCTION public.book_listing_tour_slot(uuid, timestamptz, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.book_listing_tour_slot(uuid, timestamptz, text, text, jsonb) TO authenticated;

-- Confirmed tours (status 'tour_scheduled') for the signed-in renter or host. Used by the host's in-app tour
-- calendar, the renter's "Added to Calendar" card, and the chat tour card.
CREATE OR REPLACE FUNCTION public.list_my_confirmed_tours()
RETURNS TABLE (
  inquiry_id uuid, listing_id uuid, match_id uuid, listing_title text, neighborhood text, tour_time timestamptz,
  tour_type text, status text, confirmed_at timestamptz, role text, other_name text,
  calendar_status text, calendar_event_id text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT i.id, i.listing_id, i.match_id, l.title, l.neighborhood, i.tour_time,
         coalesce(i.tour_type, 'in_person'), i.status, i.confirmed_at,
         CASE WHEN i.host_id = auth.uid() THEN 'host' ELSE 'renter' END,
         coalesce(nullif(btrim(u.display_name), ''), CASE WHEN i.host_id = auth.uid() THEN 'Renter' ELSE 'Host' END),
         cs.status, cs.calendar_event_id
    FROM public.apartment_inquiries i
    JOIN public.listings l ON l.id = i.listing_id
    LEFT JOIN public.users u ON u.id = CASE WHEN i.host_id = auth.uid() THEN i.renter_id ELSE i.host_id END
    LEFT JOIN public.tour_calendar_sync cs ON cs.inquiry_id = i.id AND cs.user_id = auth.uid()
   WHERE auth.uid() IS NOT NULL
     AND auth.uid() IN (i.renter_id, i.host_id)
     AND i.status = 'tour_scheduled'
     AND i.tour_time IS NOT NULL
   ORDER BY i.tour_time;
$$;
REVOKE ALL ON FUNCTION public.list_my_confirmed_tours() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_my_confirmed_tours() TO authenticated;

-- Record (or clear) this user's calendar sync for a confirmed tour. Refuses anything not confirmed.
CREATE OR REPLACE FUNCTION public.record_tour_calendar_sync(
  p_inquiry_id uuid, p_platform text, p_event_id text DEFAULT NULL, p_status text DEFAULT 'added')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  IF p_platform NOT IN ('ios', 'android', 'web') OR p_status NOT IN ('added', 'removed', 'declined') THEN
    RAISE EXCEPTION 'Invalid calendar sync.' USING errcode = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.apartment_inquiries i
     WHERE i.id = p_inquiry_id AND v_uid IN (i.renter_id, i.host_id)
       AND (i.status = 'tour_scheduled' OR p_status = 'removed')
  ) THEN
    RAISE EXCEPTION 'Only a confirmed tour can be added to a calendar.' USING errcode = '22023';
  END IF;
  INSERT INTO public.tour_calendar_sync (user_id, inquiry_id, calendar_event_id, platform, status, updated_at)
  VALUES (v_uid, p_inquiry_id, left(p_event_id, 200), p_platform, p_status, now())
  ON CONFLICT (user_id, inquiry_id) DO UPDATE
    SET calendar_event_id = coalesce(EXCLUDED.calendar_event_id, public.tour_calendar_sync.calendar_event_id),
        platform = EXCLUDED.platform, status = EXCLUDED.status, updated_at = now();
END $$;
REVOKE ALL ON FUNCTION public.record_tour_calendar_sync(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_tour_calendar_sync(uuid, text, text, text) TO authenticated;
