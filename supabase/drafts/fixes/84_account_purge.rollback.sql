-- Rollback for draft 84. Foreign keys go back to NO ACTION; helpers and the job are removed.
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'purge-deleted-accounts') THEN PERFORM cron.unschedule('purge-deleted-accounts'); END IF;
END $$;
DROP FUNCTION IF EXISTS public.purge_prepare_user(uuid);
DROP FUNCTION IF EXISTS public.accounts_due_for_purge(integer);
DROP FUNCTION IF EXISTS private.purge_blocked_by_paid_plan(uuid);
-- _cron_call_function is kept if draft 11 jobs use it; drop it only when no other job is scheduled.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE command LIKE '%_cron_call_function%') THEN
    DROP FUNCTION IF EXISTS public._cron_call_function(text, jsonb);
  END IF;
END $$;
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT con.conname, con.conrelid::regclass AS tbl, a.attname AS col, con.confrelid::regclass AS ref
      FROM pg_constraint con
      JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = con.conkey[1]
     WHERE con.contype = 'f' AND con.confdeltype = 'n' AND array_length(con.conkey, 1) = 1
       AND con.confrelid IN ('public.users'::regclass, 'auth.users'::regclass)
       AND (con.conrelid::regclass::text, a.attname::text) IN (
         ('reports', 'moderator_id'), ('photo_moderation', 'reviewed_by'), ('listings', 'assigned_agent_id'),
         ('group_join_requests', 'decided_by'), ('group_shortlist', 'added_by'), ('group_tour_events', 'created_by'),
         ('promotions', 'created_by'), ('app_config', 'updated_by'), ('marketing_contact_inquiries', 'reviewed_by'),
         ('notifications_log', 'created_by'))
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.conname);
    EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %s(id)', r.tbl, r.conname, r.col, r.ref);
  END LOOP;
END $$;
COMMIT;
