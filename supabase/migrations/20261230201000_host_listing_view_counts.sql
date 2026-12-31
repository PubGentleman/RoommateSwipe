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
-- p_days NULL = all time, available to every host; daily and window_days are NULL.
-- Otherwise the window is the last p_days New York calendar days including today
-- (day >= today - (p_days - 1)), capped by the caller's plan with the same helper as
-- get_host_analytics. window_days is the window actually used.

BEGIN;

-- The original plan rule moves here unchanged, so Analytics and listing view counts share it.
CREATE OR REPLACE FUNCTION private.host_analytics_window(p_tier text, p_days integer)
 RETURNS TABLE(max_days integer, days integer)
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  SELECT limits.max_days, least(greatest(coalesce(p_days, 7), 1), limits.max_days)
    FROM (SELECT CASE WHEN p_tier = 'free' THEN 7 ELSE 90 END AS max_days) limits;
$function$;

REVOKE ALL ON FUNCTION private.host_analytics_window(text, integer) FROM PUBLIC, anon, authenticated;

DO $patch$
DECLARE
  v_def text := pg_get_functiondef('private.host_analytics_payload(uuid, integer)'::regprocedure);
  v_old text := $old$v_max := case when v_tier = 'free' then 7 else 90 end;
  v_days := least(greatest(coalesce(p_days, 7), 1), v_max);$old$;
  v_new text := $new$select w.max_days, w.days into v_max, v_days from private.host_analytics_window(v_tier, p_days) w;$new$;
BEGIN
  IF strpos(v_def, v_old) > 0 THEN
    EXECUTE replace(v_def, v_old, v_new);
  ELSIF strpos(v_def, v_new) = 0 THEN
    RAISE EXCEPTION 'private.host_analytics_payload has an unexpected window definition';
  END IF;
END
$patch$;

CREATE OR REPLACE FUNCTION public.get_host_listing_view_counts(p_listing_ids uuid[] DEFAULT NULL, p_days integer DEFAULT NULL)
 RETURNS TABLE(
   listing_id uuid,
   views bigint,
   unique_viewers bigint,
   saves bigint,
   inquiries bigint,
   daily jsonb,
   window_days integer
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
  v_tier text;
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
    v_tier := private.host_analytics_tier(v_uid);
    -- get_host_analytics gives no windowed analytics to callers without an analytics tier.
    IF v_tier IS NULL THEN
      RETURN;
    END IF;
    SELECT w.days INTO v_days FROM private.host_analytics_window(v_tier, p_days) w;
    IF v_days IS NULL THEN
      RAISE EXCEPTION 'Analytics window is unavailable';
    END IF;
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
         ) END,
         v_days
    FROM public.listings l
   WHERE (l.host_id = v_uid OR l.assigned_agent_id = v_uid)
     AND (p_listing_ids IS NULL OR l.id = ANY (p_listing_ids));
END;
$function$;

REVOKE ALL ON FUNCTION public.get_host_listing_view_counts(uuid[], integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_host_listing_view_counts(uuid[], integer) TO authenticated;

COMMIT;
