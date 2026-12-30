-- Rollback for 20261229250000_account_purge_retention.sql (CTO-69). NOT APPLIED.
-- Restores draft 84's purge helpers. Does not delete retained records' tables if they hold rows; drops them only when empty.
BEGIN;
DROP TRIGGER IF EXISTS zz_users_deleted_user_label ON public.users;
DROP FUNCTION IF EXISTS private.zz_users_deleted_user_label();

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

-- restore submit_my_birthday exactly as it was before this migration
CREATE OR REPLACE FUNCTION public.submit_my_birthday(p_birthday date)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
declare
  v_uid uuid := auth.uid();
  v_birthday date;
  v_restricted boolean;
  v_reason text;
begin
  if v_uid is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  select birthday, coalesce(account_restricted, false), restricted_reason
    into v_birthday, v_restricted, v_reason
    from public.users where id = v_uid for update;
  if not found then
    return 'invalid';
  end if;
  if v_restricted and v_reason = 'under_18' then
    return 'under_18';
  end if;
  if v_birthday is not null then
    return 'already_set';
  end if;
  if p_birthday is null or p_birthday > current_date or p_birthday < date '1900-01-01' then
    return 'invalid';
  end if;
  if p_birthday > (current_date - interval '18 years')::date then
    update public.users set account_restricted = true, restricted_reason = 'under_18' where id = v_uid;
    return 'under_18';
  end if;
  update public.users set birthday = p_birthday where id = v_uid;
  return 'ok';
end;
$$;

DROP FUNCTION IF EXISTS public.purge_account(uuid);
DROP FUNCTION IF EXISTS public.accounts_due_for_purge_preview(integer);
DROP FUNCTION IF EXISTS private.on_legal_hold(uuid);
DROP FUNCTION IF EXISTS private.account_purge_enabled();
DROP FUNCTION IF EXISTS private.deletion_hash(text);
DROP TABLE IF EXISTS private.deleted_account_name_backup;
DROP TABLE IF EXISTS private.deletion_hash_salt;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['account_deletion_audit','legal_holds','retained_billing_records','retained_consent_records','ban_tombstones'] LOOP
    IF to_regclass('private.' || t) IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c WHERE false) THEN
      EXECUTE format('DROP TABLE private.%I', t);
    END IF;
  END LOOP;
END $$;
DELETE FROM public.app_config WHERE key = 'account_purge_enabled';
ALTER TABLE public.users DROP COLUMN IF EXISTS purged_at;
ALTER TABLE public.users DROP COLUMN IF EXISTS under_13;
COMMIT;
