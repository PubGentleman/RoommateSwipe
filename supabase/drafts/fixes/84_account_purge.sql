-- Draft 84: the 30-day account purge (fix list Dec 7 2026, item 6). Supersedes draft 10 and the purge line of draft 11.
-- DIAGNOSIS (production, read-only, Dec 7 2026):
--   * There is no purge job at all: cron.job is empty, public.accounts_due_for_purge / purge_prepare_user do not exist (draft 10 was
--     never applied) and the Edge Function purge-deleted-accounts is not deployed. So every soft-deleted account stays forever.
--     (The only cron job that ever ran, job 1 retry-affiliate-payout-emails, failed 26,865 times from Apr 19 to Dec 2 because it read a
--     URL from an unset database setting; it was removed on Dec 2. It was not the purge.)
--   * Even when run, removing a person fails on NO ACTION foreign keys (X1: bookings_host_id_fkey, reports_moderator_id_fkey, ...).
-- FIX:
--   1) Nullable NO ACTION references to a person become ON DELETE SET NULL (the other party's records stay, the name link goes):
--      reports.moderator_id, photo_moderation.reviewed_by, listings.assigned_agent_id, group_join_requests.decided_by,
--      group_shortlist.added_by, group_tour_events.created_by, promotions.created_by, app_config.updated_by,
--      marketing_contact_inquiries.reviewed_by, notifications_log.created_by.
--      NOT NULL ones (bookings.host_id / renter_id, promo_code_redemptions.user_id, photo_moderation.user_id,
--      agent_group_completion_feedback.agent_id) are left as they are; purge_prepare_user removes those rows for the purged person only.
--   2) public.accounts_due_for_purge(limit) and public.purge_prepare_user(user) (draft 10, plus: a live paid host plan also blocks the purge).
--      service_role only.
--   3) public._cron_call_function(name, body): POSTs to an Edge Function with the service-role key read from Vault at run time
--      (same as draft 11; never stored in cron.job). The daily job 'purge-deleted-accounts' (08:00 UTC, about 3 AM New York) is scheduled
--      ONLY if the Vault secret 'service_role_key' exists, and it always sends {"dryRun": true}. Real deletion additionally needs the
--      Edge Function secret PURGE_ENABLED=true AND a body change to {"dryRun": false}: Errol + Legal decide (retention questions below).
-- RETENTION (open, for counsel): bookings of the purged person are deleted with the account; host_transactions / credit_transactions /
--   top_up_purchases cascade today; reports filed about the person cascade; the Stripe customer is not touched.
BEGIN;

-- 1) foreign keys
DO $$
DECLARE r record; v_def text;
BEGIN
  FOR r IN
    SELECT con.conname, con.conrelid::regclass AS tbl, a.attname AS col, con.confrelid::regclass AS ref
      FROM pg_constraint con
      JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = con.conkey[1]
     WHERE con.contype = 'f' AND con.confdeltype = 'a' AND array_length(con.conkey, 1) = 1
       AND con.confrelid IN ('public.users'::regclass, 'auth.users'::regclass)
       AND NOT a.attnotnull
       AND (con.conrelid::regclass::text, a.attname::text) IN (
         ('reports', 'moderator_id'), ('photo_moderation', 'reviewed_by'), ('listings', 'assigned_agent_id'),
         ('group_join_requests', 'decided_by'), ('group_shortlist', 'added_by'), ('group_tour_events', 'created_by'),
         ('promotions', 'created_by'), ('app_config', 'updated_by'), ('marketing_contact_inquiries', 'reviewed_by'),
         ('notifications_log', 'created_by'))
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.conname);
    EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %s(id) ON DELETE SET NULL', r.tbl, r.conname, r.col, r.ref);
  END LOOP;
END $$;

-- 2) purge helpers
CREATE OR REPLACE FUNCTION private.purge_blocked_by_paid_plan(p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.subscriptions s
                  WHERE s.user_id = p_user_id AND s.status IN ('active', 'trialing', 'past_due') AND s.plan NOT IN ('basic', 'free'))
      OR EXISTS (SELECT 1 FROM public.host_subscriptions h
                  WHERE h.user_id = p_user_id AND h.status IN ('active', 'trialing', 'past_due')
                    AND h.plan NOT IN ('free', 'host_free', 'none') AND (h.expires_at IS NULL OR h.expires_at > now()));
$$;
REVOKE ALL ON FUNCTION private.purge_blocked_by_paid_plan(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.accounts_due_for_purge(p_limit integer DEFAULT 20)
RETURNS TABLE (user_id uuid, deleted_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT u.id, u.deleted_at
    FROM public.users u
   WHERE u.is_deleted = true
     AND u.deleted_at IS NOT NULL
     AND u.deleted_at < now() - interval '30 days'
     AND NOT private.purge_blocked_by_paid_plan(u.id)
   ORDER BY u.deleted_at
   LIMIT least(greatest(coalesce(p_limit, 20), 1), 100);
$$;

CREATE OR REPLACE FUNCTION public.purge_prepare_user(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  u public.users;
  c record;
  v_n bigint;
  v_report jsonb := '{}'::jsonb;
BEGIN
  SELECT * INTO u FROM public.users WHERE id = p_user_id;
  IF u.id IS NULL THEN RAISE EXCEPTION 'user not found' USING errcode = 'P0002'; END IF;
  IF u.is_deleted IS DISTINCT FROM true OR u.deleted_at IS NULL OR u.deleted_at >= now() - interval '30 days' THEN
    RAISE EXCEPTION 'not eligible: account is not past the 30-day recovery window' USING errcode = '22023';
  END IF;
  IF private.purge_blocked_by_paid_plan(p_user_id) THEN
    RAISE EXCEPTION 'not eligible: live paid subscription' USING errcode = '22023';
  END IF;
  -- remaining NO ACTION references (walks the live catalog, so new tables are covered): nullable -> NULL, NOT NULL -> delete the row
  FOR c IN
    SELECT con.conrelid::regclass::text AS tbl, a.attname AS col, a.attnotnull AS notnull
      FROM pg_constraint con
      JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = con.conkey[1]
     WHERE con.contype = 'f' AND con.confdeltype = 'a' AND array_length(con.conkey, 1) = 1
       AND con.confrelid IN ('public.users'::regclass, 'auth.users'::regclass)
  LOOP
    IF c.notnull THEN
      EXECUTE format('DELETE FROM %s WHERE %I = $1', c.tbl, c.col) USING p_user_id;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      IF v_n > 0 THEN v_report := v_report || jsonb_build_object(c.tbl || '.' || c.col, 'deleted:' || v_n); END IF;
    ELSE
      EXECUTE format('UPDATE %s SET %I = NULL WHERE %I = $1', c.tbl, c.col, c.col) USING p_user_id;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      IF v_n > 0 THEN v_report := v_report || jsonb_build_object(c.tbl || '.' || c.col, 'nulled:' || v_n); END IF;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('user_id', p_user_id, 'cleared', v_report);
END $$;

REVOKE ALL ON FUNCTION public.accounts_due_for_purge(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.purge_prepare_user(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accounts_due_for_purge(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.purge_prepare_user(uuid) TO service_role;

-- 3) schedule (dry run), only when the Vault secret exists
CREATE OR REPLACE FUNCTION public._cron_call_function(p_name text, p_body jsonb DEFAULT '{}'::jsonb)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_key text; v_id bigint;
BEGIN
  SELECT decrypted_secret INTO v_key FROM vault.decrypted_secrets WHERE name = 'service_role_key' LIMIT 1;
  IF v_key IS NULL THEN RAISE EXCEPTION 'vault secret service_role_key is missing'; END IF;
  SELECT net.http_post(
    url := 'https://lnjupgvvsbdooomvdjho.supabase.co/functions/v1/' || p_name,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
    body := p_body,
    timeout_milliseconds := 30000) INTO v_id;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public._cron_call_function(text, jsonb) FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'service_role_key') THEN
    RAISE NOTICE 'vault secret service_role_key not found: purge job NOT scheduled. Errol creates it once in the SQL editor, then re-run this block.';
    RETURN;
  END IF;
  PERFORM cron.schedule('purge-deleted-accounts', '0 8 * * *',
    $c$select public._cron_call_function('purge-deleted-accounts', '{"dryRun": true}'::jsonb)$c$);
END $$;

COMMIT;
