-- Rollback for 20261230201000_host_listing_view_counts.sql
DROP FUNCTION IF EXISTS public.get_host_listing_view_counts(uuid[], integer);
