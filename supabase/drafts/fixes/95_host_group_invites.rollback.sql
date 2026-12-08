-- Rollback for draft 95: drops the group invite RPCs, the cron job, the trigger and the table (pending group invites are lost;
-- inquiry groups already created by accepted invites stay, they are ordinary listing_inquiry groups).
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'expire-host-group-invites') THEN PERFORM cron.unschedule('expire-host-group-invites'); END IF;
END $$;
DROP FUNCTION IF EXISTS public.list_my_host_group_invites();
DROP FUNCTION IF EXISTS public.respond_to_host_group_invite(uuid, boolean);
DROP FUNCTION IF EXISTS public.send_host_group_invite(uuid, uuid, text);
DROP TABLE IF EXISTS public.host_group_invites;
DROP FUNCTION IF EXISTS private.host_group_invites_notify();
DROP FUNCTION IF EXISTS private.expire_host_group_invites();
DROP FUNCTION IF EXISTS private.host_invites_used_month(uuid);
COMMIT;
