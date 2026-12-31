-- Rollback for 20261230201000_host_listing_view_counts.sql
BEGIN;

DROP FUNCTION IF EXISTS public.get_host_listing_view_counts(uuid[], integer);

DROP FUNCTION IF EXISTS private.host_analytics_window(text, integer);

COMMIT;
