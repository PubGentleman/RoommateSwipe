-- Rollback for 20261230262000_announcements_worker.sql
BEGIN;
DROP FUNCTION IF EXISTS public.announcement_worker_claim(uuid, text, integer);
DROP FUNCTION IF EXISTS public.announcement_worker_ensure_prefs(uuid[]);
DROP FUNCTION IF EXISTS public.announcement_worker_notify(uuid);
DROP FUNCTION IF EXISTS public.announcement_worker_finish(uuid);
COMMIT;
