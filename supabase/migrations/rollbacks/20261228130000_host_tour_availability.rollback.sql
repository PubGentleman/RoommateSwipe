-- Rollback for 20261228130000_host_tour_availability.sql
DROP FUNCTION IF EXISTS public.record_tour_calendar_sync(uuid, text, text, text);
DROP FUNCTION IF EXISTS public.list_my_confirmed_tours();
DROP FUNCTION IF EXISTS public.book_listing_tour_slot(uuid, timestamptz, text, text, jsonb);
DROP FUNCTION IF EXISTS public.list_listing_tour_slots(uuid, integer);
DROP TABLE IF EXISTS public.tour_calendar_sync;
DROP TRIGGER IF EXISTS apartment_inquiries_stamp_confirmed ON public.apartment_inquiries;
DROP FUNCTION IF EXISTS private.stamp_tour_confirmed_at();
ALTER TABLE public.apartment_inquiries
  DROP COLUMN IF EXISTS confirmed_at,
  DROP COLUMN IF EXISTS availability_slot_id,
  DROP COLUMN IF EXISTS tour_type;
DROP TABLE IF EXISTS public.host_tour_availability;
DROP FUNCTION IF EXISTS private.tour_listing_is_live(public.listings);
