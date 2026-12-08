-- Rollback for draft 91 (Invite to apply). Removes the invites tables, RPCs, helpers, trigger and the hourly expiry job.
-- Existing matches created by accepted invites stay (they are normal matches). Notifications already sent stay.
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'expire-host-invites') THEN PERFORM cron.unschedule('expire-host-invites'); END IF;
END $$;
DROP FUNCTION IF EXISTS public.set_my_invite_preference(boolean);
DROP FUNCTION IF EXISTS public.get_my_invite_preference();
DROP FUNCTION IF EXISTS public.get_my_invite_quota();
DROP FUNCTION IF EXISTS public.list_my_invites();
DROP FUNCTION IF EXISTS public.respond_to_host_invite(uuid, boolean);
DROP FUNCTION IF EXISTS public.send_invite(uuid, uuid, text);
DROP TABLE IF EXISTS public.host_invites;
DROP TABLE IF EXISTS public.renter_invite_preferences;
DROP FUNCTION IF EXISTS private.host_invites_notify();
DROP FUNCTION IF EXISTS private.expire_host_invites();
DROP FUNCTION IF EXISTS private.scrub_invite_note(text);
DROP FUNCTION IF EXISTS private.invite_month_start();
DROP FUNCTION IF EXISTS private.host_invite_quota(uuid);
COMMIT;
