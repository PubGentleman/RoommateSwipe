-- Rollback for draft 132. Restores the column privileges and removes the trigger. Values are restored from the backup table
-- only if you run the optional UPDATE (there were 0 rows on Dec 7 2026, so normally nothing to restore).
BEGIN;
DROP TRIGGER IF EXISTS profiles_drop_commute_address ON public.profiles;
DROP FUNCTION IF EXISTS private.profiles_drop_commute_address();
REVOKE INSERT (commute_address), UPDATE (commute_address) ON public.profiles FROM authenticated;
-- optional restore:
-- UPDATE public.profiles p SET commute_address = b.commute_address FROM private.commute_address_backup_1207 b WHERE b.user_id = p.user_id;
-- keep the backup until it is no longer needed, then: DROP TABLE private.commute_address_backup_1207;
COMMIT;
