-- Rollback for 20261230201000_host_listing_view_counts.sql
BEGIN;

DROP FUNCTION IF EXISTS public.get_host_listing_view_counts(uuid[], integer);

-- Restore the original window calculation inside private.host_analytics_payload.
DO $patch$
DECLARE
  v_def text := pg_get_functiondef('private.host_analytics_payload(uuid, integer)'::regprocedure);
  v_old text := $old$v_max := case when v_tier = 'free' then 7 else 90 end;
  v_days := least(greatest(coalesce(p_days, 7), 1), v_max);$old$;
  v_new text := $new$select w.max_days, w.days into v_max, v_days from private.host_analytics_window(v_tier, p_days) w;$new$;
BEGIN
  IF strpos(v_def, v_new) > 0 THEN
    EXECUTE replace(v_def, v_new, v_old);
  ELSIF strpos(v_def, v_old) = 0 THEN
    RAISE EXCEPTION 'private.host_analytics_payload has an unexpected window definition';
  END IF;
END
$patch$;

DROP FUNCTION IF EXISTS private.host_analytics_window(text, integer);

COMMIT;
