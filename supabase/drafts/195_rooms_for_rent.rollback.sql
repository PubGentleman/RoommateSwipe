-- ROLLBACK for DRAFT 195 "Rooms for rent". Only if 195 was applied. Drops room rows and room interests (data loss for
-- those two tables only). listings.rent keeps its last synced value (the open-room total), which is today's meaning.
BEGIN;
DROP TRIGGER IF EXISTS trg_listings_room_deposit_cap ON public.listings;
DROP FUNCTION IF EXISTS public.listings_room_deposit_cap();
DROP TABLE IF EXISTS public.listing_room_interests;
DROP FUNCTION IF EXISTS public.listing_room_interests_validate();
DROP TABLE IF EXISTS public.listing_rooms;
DROP FUNCTION IF EXISTS public.sync_listing_rooms_summary();
DROP FUNCTION IF EXISTS public.listing_rooms_validate();
ALTER TABLE public.listings
  DROP COLUMN IF EXISTS open_rooms_count,
  DROP COLUMN IF EXISTS rooms_from_rent,
  DROP COLUMN IF EXISTS rooms_next_available;
COMMIT;
