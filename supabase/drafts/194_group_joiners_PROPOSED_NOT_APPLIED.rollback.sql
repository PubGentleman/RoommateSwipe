-- Rollback for draft 194 (group joiners synced into open inquiry groups). NOT APPLIED.
-- Drops the trigger and its functions. Membership rows the sync added or removed are data, not schema: they are left
-- as they are (they match the source groups at the time of the sync).
BEGIN;
DROP TRIGGER IF EXISTS sync_inquiry_members_on_group_members ON public.group_members;
DROP FUNCTION IF EXISTS private.trg_sync_inquiry_members();
DROP FUNCTION IF EXISTS private.sync_inquiry_members_for_group(uuid);
COMMIT;
