-- Rollback for 20261228060000_listing_area_spotlights_and_price_history.sql
DROP TRIGGER IF EXISTS listings_record_price_history ON public.listings;
DROP FUNCTION IF EXISTS private.record_listing_price_history();
DROP TABLE IF EXISTS public.listing_price_history;
DROP FUNCTION IF EXISTS public.get_listing_area_spotlight(uuid);
DROP TABLE IF EXISTS public.listing_area_spotlights;
