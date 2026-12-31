-- CTO-242 fix 2: one shared source for host listing view counts.
--
-- Definition of a "view" (same as the Analytics screen, public.get_host_analytics):
--   one row in public.listing_analytics_events with event_type = 'view'. The unique index
--   lae_view_daily allows at most one per listing, viewer and New York calendar day, and
--   private.log_listing_event skips the listing's own host. So views = viewer-days.
--
-- listing_analytics_events is readable only by service_role, so hosts read their own counts
-- through this SECURITY DEFINER function. It returns only listings the caller owns
-- (host_id or assigned_agent_id) and only aggregate counts.
--
-- p_days NULL = all time. Otherwise the window is the last p_days New York calendar days
-- including today (day >= today - (p_days - 1)), exactly as get_host_analytics does, except
-- that it is not capped by analytics plan tier: these are the host's own headline counts,
-- which Dashboard and My Listings already show to every host.

CREATE OR REPLACE FUNCTION public.get_host_listing_view_counts(p_listing_ids uuid[] DEFAULT NULL, p_days integer DEFAULT NULL)
 RETURNS TABLE(
   listing_id uuid,
   views bigint,
   unique_viewers bigint,
   saves bigint,
   inquiries bigint,
   daily jsonb
 )
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_days integer;
  v_today date := (now() AT TIME ZONE 'America/New_York')::date;
  v_from date;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in.' USING errcode = '42501';
  END IF;
  IF p_listing_ids IS NOT NULL AND cardinality(p_listing_ids) > 200 THEN
    RAISE EXCEPTION 'too_many_listings' USING errcode = '22023';
  END IF;
  IF p_days IS NULL THEN
    v_from := NULL;
  ELSE
    v_days := least(greatest(p_days, 1), 3650);
    v_from := v_today - (v_days - 1);
  END IF;

  RETURN QUERY
  SELECT l.id,
         (SELECT count(*) FROM public.listing_analytics_events e
           WHERE e.listing_id = l.id AND e.event_type = 'view' AND (v_from IS NULL OR e.day >= v_from)),
         (SELECT count(DISTINCT e.actor_id) FROM public.listing_analytics_events e
           WHERE e.listing_id = l.id AND e.event_type = 'view' AND (v_from IS NULL OR e.day >= v_from)),
         (SELECT count(*) FROM public.listing_analytics_events e
           WHERE e.listing_id = l.id AND e.event_type = 'save' AND (v_from IS NULL OR e.day >= v_from)),
         (SELECT count(*) FROM public.listing_analytics_events e
           WHERE e.listing_id = l.id AND e.event_type = 'inquiry' AND (v_from IS NULL OR e.day >= v_from)),
         CASE WHEN v_from IS NULL THEN NULL ELSE (
           SELECT jsonb_agg(jsonb_build_object(
                    'day', d.day,
                    'views', (SELECT count(*) FROM public.listing_analytics_events e WHERE e.listing_id = l.id AND e.event_type = 'view' AND e.day = d.day),
                    'saves', (SELECT count(*) FROM public.listing_analytics_events e WHERE e.listing_id = l.id AND e.event_type = 'save' AND e.day = d.day),
                    'inquiries', (SELECT count(*) FROM public.listing_analytics_events e WHERE e.listing_id = l.id AND e.event_type = 'inquiry' AND e.day = d.day))
                  ORDER BY d.day)
             FROM (SELECT generate_series(v_from, v_today, interval '1 day')::date AS day) d
         ) END
    FROM public.listings l
   WHERE (l.host_id = v_uid OR l.assigned_agent_id = v_uid)
     AND (p_listing_ids IS NULL OR l.id = ANY (p_listing_ids));
END;
$function$;

REVOKE ALL ON FUNCTION public.get_host_listing_view_counts(uuid[], integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_host_listing_view_counts(uuid[], integer) TO authenticated;
