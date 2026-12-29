-- Rollback for 20261229191000_revoke_users_gender_select.sql
-- Restores the previous direct SELECT permission for signed-in users. Anonymous users remain denied.
BEGIN;
GRANT SELECT (gender) ON public.users TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
