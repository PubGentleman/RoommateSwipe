-- Rollback for 20261230252000_offer_links_admin_and_stacking.sql
-- Restores the step-1 definitions of offer_grant_window, admin_create_offer_link and admin_offer_link_redemptions
-- by re-running 20261230251000_offer_links_rpcs.sql after dropping the new functions.
BEGIN;
DROP FUNCTION IF EXISTS public.get_my_offer_gifts();
DROP FUNCTION IF EXISTS public.admin_revoke_plan_grant(uuid, text);
DROP FUNCTION IF EXISTS public.admin_set_offer_new_account_days(integer);
DROP FUNCTION IF EXISTS public.admin_set_billing_launched_at(timestamptz);
DROP FUNCTION IF EXISTS public.admin_get_offer_link_settings();
DROP FUNCTION IF EXISTS private.offer_grant_natural_start(public.user_plan_grants);
ALTER TABLE public.offer_link_settings DROP COLUMN IF EXISTS new_account_days;
COMMIT;
\i supabase/migrations/20261230251000_offer_links_rpcs.sql
