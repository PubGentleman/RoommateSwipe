-- CTO-242 fix 5: list_listing_tour_slots failed with
--   42725 function generate_series(smallint, smallint, smallint) is not unique
-- because host_tour_availability.start_minute, end_minute and slot_minutes are smallint.
-- This recreates the CURRENT PRODUCTION definition (read with pg_get_functiondef on Dec 30 2026;
-- body identical to supabase/migrations/20261228130000_host_tour_availability.sql) with only the
-- three generate_series arguments cast to integer. Signature, SECURITY DEFINER, STABLE and
-- search_path are unchanged; grants are restated to match production
-- (postgres, authenticated, service_role; not PUBLIC or anon).

CREATE OR REPLACE FUNCTION public.list_listing_tour_slots(p_listing_id uuid, p_days integer DEFAULT 14)
 RETURNS TABLE(slot_start timestamp with time zone, slot_end timestamp with time zone, tour_type text, availability_id uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      CROSS JOIN LATERAL generate_series(w.start_minute::integer, (w.end_minute - w.slot_minutes)::integer, w.slot_minutes::integer) AS m(s)
  )
  SELECT DISTINCT ON (s.s_start) s.s_start, s.s_start + make_interval(mins => s.slot_minutes), s.tour_type, s.id
    FROM slots s
   WHERE s.s_start > now() + interval '1 hour'
     AND NOT EXISTS (
       SELECT 1 FROM public.apartment_inquiries i
        WHERE i.listing_id = p_listing_id AND i.status = 'tour_scheduled' AND i.tour_time = s.s_start
     )
   ORDER BY s.s_start, s.id;
END $function$;

REVOKE ALL ON FUNCTION public.list_listing_tour_slots(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_listing_tour_slots(uuid, integer) TO authenticated, service_role;
