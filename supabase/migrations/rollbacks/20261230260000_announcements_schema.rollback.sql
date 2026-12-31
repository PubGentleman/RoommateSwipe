-- Rollback for 20261230260000_announcements_schema.sql (run the RPC rollback first).
BEGIN;
DROP TABLE IF EXISTS public.announcement_deliveries;
DROP TABLE IF EXISTS public.announcements;
DROP TABLE IF EXISTS public.marketing_preferences;
DROP FUNCTION IF EXISTS private.announcement_new_token();
COMMIT;
