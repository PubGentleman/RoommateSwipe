-- Rollback for 20261230252000_offer_links_admin_and_stacking.sql
-- Restores the step-1 definitions of offer_grant_window, admin_create_offer_link and admin_offer_link_redemptions
-- by re-running 20261230251000_offer_links_rpcs.sql after dropping the new functions.
BEGIN;
DROP FUNCTION IF EXISTS public.get_my_offer_gifts();
DROP FUNCTION IF EXISTS public.admin_revoke_plan_grant(uuid, text, text);
DROP FUNCTION IF EXISTS public.admin_revoke_plan_grant(uuid, text);
DROP FUNCTION IF EXISTS public.admin_set_offer_new_account_days(integer);
DROP FUNCTION IF EXISTS public.admin_set_billing_launched_at(timestamptz);
DROP FUNCTION IF EXISTS public.admin_get_offer_link_settings();
DROP FUNCTION IF EXISTS private.offer_grant_natural_start(public.user_plan_grants);
ALTER TABLE public.offer_link_settings DROP COLUMN IF EXISTS new_account_days;
DROP INDEX IF EXISTS public.notifications_offer_gift_revoked_key;
-- Notifications already delivered to users are kept.
REVOKE SELECT ON public.user_plan_grants FROM PUBLIC, anon, authenticated;
REVOKE SELECT (id, user_id, redemption_id, source, audience, plan, duration_value, duration_unit,
  start_mode, starts_at, ends_at, revoked_at, created_at) ON public.user_plan_grants FROM PUBLIC, anon, authenticated;
ALTER TABLE public.user_plan_grants
  DROP CONSTRAINT IF EXISTS user_plan_grants_revoke_note_check,
  DROP CONSTRAINT IF EXISTS user_plan_grants_revoke_reason_check,
  DROP COLUMN IF EXISTS revoke_note;
GRANT SELECT ON public.user_plan_grants TO authenticated;
COMMIT;
\i supabase/migrations/20261230251000_offer_links_rpcs.sql
