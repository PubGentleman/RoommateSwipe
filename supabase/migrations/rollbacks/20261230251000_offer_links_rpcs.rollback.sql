-- Rollback for 20261230251000_offer_links_rpcs.sql
BEGIN;
DROP FUNCTION IF EXISTS public.get_my_effective_plan();
DROP FUNCTION IF EXISTS public.track_offer_link_event(text, text, text, text);
DROP FUNCTION IF EXISTS public.redeem_offer_link(text);
DROP FUNCTION IF EXISTS public.get_offer_link_preview(text);
DROP FUNCTION IF EXISTS public.admin_offer_link_redemptions(uuid);
DROP FUNCTION IF EXISTS public.admin_list_offer_links(integer, integer);
DROP FUNCTION IF EXISTS public.admin_set_offer_link_active(uuid, boolean);
DROP FUNCTION IF EXISTS public.admin_create_offer_link(text, integer, text, integer, timestamptz, boolean, text, text);
DROP FUNCTION IF EXISTS private.offer_link_state(public.offer_links);
DROP FUNCTION IF EXISTS private.offer_link_find(text);
DROP FUNCTION IF EXISTS private.offer_grant_window(public.user_plan_grants);
DROP FUNCTION IF EXISTS private.offer_link_add_duration(timestamptz, integer, text);
DROP FUNCTION IF EXISTS private.offer_link_new_token();
COMMIT;
