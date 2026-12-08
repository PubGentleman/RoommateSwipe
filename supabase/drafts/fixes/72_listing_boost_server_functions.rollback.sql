-- Rollback for draft 72. Drops the boost functions and the session column/index. Boost rows written by them stay.
BEGIN;
DROP FUNCTION IF EXISTS public.add_boost_credits(uuid, text, integer, integer, text, text);
DROP FUNCTION IF EXISTS public.apply_paid_listing_boost(uuid, uuid, text, integer, timestamptz, integer, text);
DROP FUNCTION IF EXISTS public.get_my_boost_balance();
DROP FUNCTION IF EXISTS public.activate_listing_boost(uuid, text, text);
DROP FUNCTION IF EXISTS private.boost_listing_row(uuid, uuid, text, timestamptz, boolean, boolean, integer, text);
DROP FUNCTION IF EXISTS private.boost_tier_duration(text);
DROP FUNCTION IF EXISTS private.boost_tier_hours(text);
DROP INDEX IF EXISTS public.listings_boost_live_idx;
DROP INDEX IF EXISTS public.boost_history_checkout_session_uidx;
ALTER TABLE public.boost_history DROP COLUMN IF EXISTS stripe_checkout_session_id;
COMMIT;
