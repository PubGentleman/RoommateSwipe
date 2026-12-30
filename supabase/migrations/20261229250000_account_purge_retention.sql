-- CTO-69 (Dec 29 2026): account deletion per Legal's Dec 11 guidance.
-- NOT APPLIED. 30-day grace, then automatic hard purge; immediate purge only for under-13.
-- The purge is behind the flag public.app_config 'account_purge_enabled' (inserted FALSE here), and the
-- purge-deleted-accounts Edge Function additionally needs PURGE_ENABLED=true and {"dryRun": false}.
-- Design: the purged person keeps a stripped "Deleted User" shell row (same id) so the other party's chats and
-- matches survive and show "Deleted User"; the login (auth.users) is banned and its email/phone scrambled, so the
-- person can never sign in again and the email can be used for a new sign-up. Personal data is removed.
-- Retained: minimal billing/tax rows (private.retained_billing_records), hashed ban tombstones
-- (private.ban_tombstones), consent records (private.retained_consent_records), deletion audit
-- (private.account_deletion_audit), and legal holds (private.legal_holds) which pause the purge.
BEGIN;

-- 1) flag (off)
INSERT INTO public.app_config (key, value) VALUES ('account_purge_enabled', false)
ON CONFLICT (key) DO NOTHING;

-- 2) columns
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS purged_at timestamptz;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS under_13 boolean NOT NULL DEFAULT false;
REVOKE SELECT (purged_at, under_13), UPDATE (purged_at, under_13), INSERT (purged_at, under_13) ON public.users FROM anon, authenticated;

-- 3) retention / audit tables (private schema: no client access)
CREATE TABLE IF NOT EXISTS private.account_deletion_audit (
  id bigserial PRIMARY KEY,
  user_hash text NOT NULL,
  event text NOT NULL CHECK (event IN ('delete_requested', 'restored', 'purged', 'purge_skipped_legal_hold', 'purge_skipped_paid_plan', 'immediate_purge_under_13', 'apple_token_revoked')),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS private.legal_holds (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL,
  reason text NOT NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz
);
CREATE INDEX IF NOT EXISTS legal_holds_active_idx ON private.legal_holds (user_id) WHERE released_at IS NULL;
CREATE TABLE IF NOT EXISTS private.retained_billing_records (
  id bigserial PRIMARY KEY,
  user_hash text NOT NULL,
  source text NOT NULL,
  record jsonb NOT NULL,
  retained_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS private.retained_consent_records (
  id bigserial PRIMARY KEY,
  user_hash text NOT NULL,
  kind text NOT NULL,
  version text,
  accepted_at timestamptz,
  retained_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS private.ban_tombstones (
  id bigserial PRIMARY KEY,
  email_hash text,
  phone_hash text,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS private.deleted_account_name_backup (
  user_id uuid PRIMARY KEY,
  first_name text, last_name text, full_name text, company_name text, display_name text, avatar_url text,
  saved_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON private.account_deletion_audit, private.legal_holds, private.retained_billing_records,
  private.retained_consent_records, private.ban_tombstones, private.deleted_account_name_backup FROM PUBLIC, anon, authenticated;

-- 4) salted hashes (salt generated once, private)
CREATE TABLE IF NOT EXISTS private.deletion_hash_salt (id boolean PRIMARY KEY DEFAULT true CHECK (id), salt text NOT NULL);
INSERT INTO private.deletion_hash_salt (id, salt) VALUES (true, encode(extensions.gen_random_bytes(32), 'hex')) ON CONFLICT (id) DO NOTHING;
REVOKE ALL ON private.deletion_hash_salt FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.deletion_hash(p_value text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN nullif(btrim(p_value), '') IS NULL THEN NULL
    ELSE encode(extensions.digest((SELECT salt FROM private.deletion_hash_salt WHERE id) || lower(btrim(p_value)), 'sha256'), 'hex') END;
$$;
REVOKE ALL ON FUNCTION private.deletion_hash(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.account_purge_enabled()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce((SELECT value FROM public.app_config WHERE key = 'account_purge_enabled'), false);
$$;
REVOKE ALL ON FUNCTION private.account_purge_enabled() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.on_legal_hold(p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM private.legal_holds h WHERE h.user_id = p_user_id AND h.released_at IS NULL);
$$;
REVOKE ALL ON FUNCTION private.on_legal_hold(uuid) FROM PUBLIC, anon, authenticated;

-- 5) under-13 marker: the birthday step still stores no date for anyone under 18, but records that the person is under 13
--    so their deletion can be immediate (Legal, Dec 11). Nobody under 18 can use the app either way (paused).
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
    update public.users
       set account_restricted = true, restricted_reason = 'under_18',
           under_13 = (p_birthday > (current_date - interval '13 years')::date)
     where id = v_uid;
    return 'under_18';
  end if;

  update public.users set birthday = p_birthday where id = v_uid;
  return 'ok';
end;
$$;

-- 6) "Deleted User" in the other party's chats: while an account is deleted (grace or purged) its public name
--    becomes "Deleted User" and its photo is hidden. The real name is backed up privately and put back on restore.
CREATE OR REPLACE FUNCTION private.zz_users_deleted_user_label()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE b private.deleted_account_name_backup;
BEGIN
  IF NEW.is_deleted IS TRUE AND coalesce(OLD.is_deleted, false) IS NOT TRUE THEN
    INSERT INTO private.deleted_account_name_backup (user_id, first_name, last_name, full_name, company_name, display_name, avatar_url)
    VALUES (NEW.id, NEW.first_name, NEW.last_name, NEW.full_name, NEW.company_name, NEW.display_name, NEW.avatar_url)
    ON CONFLICT (user_id) DO NOTHING;
    NEW.first_name := 'Deleted User';
    NEW.last_name := NULL;
    NEW.full_name := 'Deleted User';
    IF NEW.host_type = 'company' THEN NEW.company_name := 'Deleted User'; END IF;
    NEW.avatar_url := NULL;
    NEW.display_name := 'Deleted User';
    INSERT INTO private.account_deletion_audit (user_hash, event) VALUES (private.deletion_hash(NEW.id::text), 'delete_requested');
  ELSIF coalesce(NEW.is_deleted, false) IS NOT TRUE AND OLD.is_deleted IS TRUE AND OLD.purged_at IS NULL THEN
    SELECT * INTO b FROM private.deleted_account_name_backup WHERE user_id = NEW.id;
    IF b.user_id IS NOT NULL THEN
      NEW.first_name := b.first_name;
      NEW.last_name := b.last_name;
      NEW.full_name := b.full_name;
      NEW.company_name := b.company_name;
      NEW.avatar_url := b.avatar_url;
      NEW.display_name := coalesce(b.display_name, public.compute_display_name(b.first_name, b.last_name, b.full_name, NEW.host_type, b.company_name));
      DELETE FROM private.deleted_account_name_backup WHERE user_id = NEW.id;
    END IF;
    INSERT INTO private.account_deletion_audit (user_hash, event) VALUES (private.deletion_hash(NEW.id::text), 'restored');
  END IF;
  -- a purged shell never gets its name back
  IF NEW.purged_at IS NOT NULL THEN
    NEW.first_name := 'Deleted User'; NEW.last_name := NULL; NEW.full_name := 'Deleted User'; NEW.avatar_url := NULL;
    IF NEW.host_type = 'company' THEN NEW.company_name := 'Deleted User'; END IF;
    NEW.display_name := 'Deleted User';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.zz_users_deleted_user_label() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS zz_users_deleted_user_label ON public.users;
CREATE TRIGGER zz_users_deleted_user_label
  BEFORE UPDATE OF is_deleted, purged_at, first_name, last_name, full_name, company_name, display_name ON public.users
  FOR EACH ROW EXECUTE FUNCTION private.zz_users_deleted_user_label();

-- 7) who is due
CREATE OR REPLACE FUNCTION public.accounts_due_for_purge(p_limit integer DEFAULT 20)
RETURNS TABLE (user_id uuid, deleted_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT u.id, u.deleted_at
    FROM public.users u
   WHERE private.account_purge_enabled()
     AND u.is_deleted = true
     AND u.deleted_at IS NOT NULL
     AND u.purged_at IS NULL
     AND (u.deleted_at < now() - interval '30 days'
          OR u.under_13
          OR u.birthday > (current_date - interval '13 years')::date)
     AND NOT private.purge_blocked_by_paid_plan(u.id)
     AND NOT private.on_legal_hold(u.id)
   ORDER BY u.deleted_at
   LIMIT least(greatest(coalesce(p_limit, 20), 1), 100);
$$;
REVOKE ALL ON FUNCTION public.accounts_due_for_purge(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accounts_due_for_purge(integer) TO service_role;

-- dry-run listing that ignores the flag, so a dry run can report what WOULD be due once armed (read-only)
CREATE OR REPLACE FUNCTION public.accounts_due_for_purge_preview(p_limit integer DEFAULT 100)
RETURNS TABLE (user_id uuid, deleted_at timestamptz, under_13 boolean, legal_hold boolean, paid_plan boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT u.id, u.deleted_at, coalesce(u.under_13, false), private.on_legal_hold(u.id), private.purge_blocked_by_paid_plan(u.id)
    FROM public.users u
   WHERE u.is_deleted = true AND u.deleted_at IS NOT NULL AND u.purged_at IS NULL
     AND (u.deleted_at < now() - interval '30 days' OR u.under_13 OR u.birthday > (current_date - interval '13 years')::date)
   ORDER BY u.deleted_at
   LIMIT least(greatest(coalesce(p_limit, 100), 1), 500);
$$;
REVOKE ALL ON FUNCTION public.accounts_due_for_purge_preview(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accounts_due_for_purge_preview(integer) TO service_role;

-- 8) purge one account: retain minimal records, strip personal data, keep the "Deleted User" shell, disable the login.
CREATE OR REPLACE FUNCTION public.purge_account(p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  u public.users;
  v_hash text;
  v_email text;
  v_phone text;
  v_immediate boolean;
  v_n bigint;
  v_report jsonb := '{}'::jsonb;
  c record;
BEGIN
  IF NOT private.account_purge_enabled() THEN
    RAISE EXCEPTION 'purge disabled: app_config account_purge_enabled is off' USING errcode = '22023';
  END IF;
  SELECT * INTO u FROM public.users WHERE id = p_user_id FOR UPDATE;
  IF u.id IS NULL THEN RAISE EXCEPTION 'user not found' USING errcode = 'P0002'; END IF;
  IF u.purged_at IS NOT NULL THEN RETURN jsonb_build_object('user_id', p_user_id, 'already_purged', true); END IF;
  IF u.is_deleted IS DISTINCT FROM true OR u.deleted_at IS NULL THEN
    RAISE EXCEPTION 'not eligible: account is not deleted' USING errcode = '22023';
  END IF;
  v_immediate := coalesce(u.under_13, false) OR u.birthday > (current_date - interval '13 years')::date;
  IF NOT v_immediate AND u.deleted_at >= now() - interval '30 days' THEN
    RAISE EXCEPTION 'not eligible: account is not past the 30-day recovery window' USING errcode = '22023';
  END IF;
  IF private.on_legal_hold(p_user_id) THEN
    INSERT INTO private.account_deletion_audit (user_hash, event) VALUES (private.deletion_hash(p_user_id::text), 'purge_skipped_legal_hold');
    RETURN jsonb_build_object('user_id', p_user_id, 'skipped', 'legal_hold');
  END IF;
  IF private.purge_blocked_by_paid_plan(p_user_id) THEN
    INSERT INTO private.account_deletion_audit (user_hash, event) VALUES (private.deletion_hash(p_user_id::text), 'purge_skipped_paid_plan');
    RETURN jsonb_build_object('user_id', p_user_id, 'skipped', 'paid_plan');
  END IF;

  SELECT a.email, a.phone INTO v_email, v_phone FROM auth.users a WHERE a.id = p_user_id;
  v_email := coalesce(v_email, u.email);
  v_hash := private.deletion_hash(p_user_id::text);

  -- retain: minimal billing / tax
  INSERT INTO private.retained_billing_records (user_hash, source, record)
  SELECT v_hash, 'subscriptions', jsonb_build_object('plan', s.plan, 'status', s.status, 'billing_cycle', s.billing_cycle,
           'stripe_customer_id', s.stripe_customer_id, 'stripe_subscription_id', s.stripe_subscription_id,
           'current_period_end', s.current_period_end, 'created_at', s.created_at)
    FROM public.subscriptions s WHERE s.user_id = p_user_id AND (s.stripe_subscription_id IS NOT NULL OR s.stripe_customer_id IS NOT NULL);
  INSERT INTO private.retained_billing_records (user_hash, source, record)
  SELECT v_hash, 'host_subscriptions', jsonb_build_object('plan', h.plan, 'status', h.status, 'provider', h.provider, 'expires_at', h.expires_at, 'created_at', h.created_at)
    FROM public.host_subscriptions h WHERE h.user_id = p_user_id AND h.plan NOT IN ('free', 'host_free', 'none');
  INSERT INTO private.retained_billing_records (user_hash, source, record)
  SELECT v_hash, 'host_transactions', jsonb_build_object('type', t.type, 'amount_cents', t.amount_cents, 'created_at', t.created_at)
    FROM public.host_transactions t WHERE t.host_id = p_user_id;
  GET DIAGNOSTICS v_n = ROW_COUNT;

  -- retain: consent records
  INSERT INTO private.retained_consent_records (user_hash, kind, version, accepted_at)
  SELECT v_hash, 'terms', u.terms_version, u.terms_accepted_at WHERE u.terms_accepted_at IS NOT NULL;
  INSERT INTO private.retained_consent_records (user_hash, kind, version, accepted_at)
  SELECT v_hash, 'state_terms:' || t.state_code, t.terms_version, t.accepted_at FROM public.user_state_terms_acceptances t WHERE t.user_id = p_user_id;
  INSERT INTO private.retained_consent_records (user_hash, kind, version, accepted_at)
  SELECT v_hash, 'verification:' || v.kind, v.copy_version, v.accepted_at FROM private.verification_consents v WHERE v.user_id = p_user_id;

  -- retain: hashed ban tombstone (only for banned / restricted accounts)
  IF coalesce(u.account_restricted, false) OR EXISTS (SELECT 1 FROM public.group_member_bans g WHERE g.user_id = p_user_id) THEN
    INSERT INTO private.ban_tombstones (email_hash, phone_hash, reason)
    VALUES (private.deletion_hash(v_email), private.deletion_hash(v_phone), coalesce(u.restricted_reason, 'banned'));
  END IF;

  -- personal data: profile answers and photos
  UPDATE public.profiles SET photos = NULL, space_photos = NULL, cover_photo_url = NULL, ideal_roommate_text = NULL,
         pi_parsed_preferences = NULL, commute_address = NULL, instagram_handle = NULL, interests = NULL,
         search_paused = true, search_paused_reason = 'account_deleted'
   WHERE user_id = p_user_id;
  UPDATE public.listings SET photos = NULL, description = NULL, address = NULL, unit_number = NULL, host_name = 'Deleted User'
   WHERE host_id = p_user_id;

  -- NO ACTION references: same catalog walk as draft 84, but chat/match rows are never touched (they stay, shown as "Deleted User")
  FOR c IN
    SELECT con.conrelid::regclass::text AS tbl, a.attname AS col, a.attnotnull AS notnull
      FROM pg_constraint con
      JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = con.conkey[1]
     WHERE con.contype = 'f' AND con.confdeltype = 'a' AND array_length(con.conkey, 1) = 1
       AND con.confrelid IN ('public.users'::regclass, 'auth.users'::regclass)
       AND con.conrelid::regclass::text NOT IN ('public.messages', 'public.group_messages', 'public.matches')
  LOOP
    IF c.notnull THEN
      EXECUTE format('DELETE FROM %s WHERE %I = $1', c.tbl, c.col) USING p_user_id;
    ELSE
      EXECUTE format('UPDATE %s SET %I = NULL WHERE %I = $1', c.tbl, c.col, c.col) USING p_user_id;
    END IF;
  END LOOP;

  -- strip the shell row (kept so chats/matches keep working and show "Deleted User")
  UPDATE public.users SET
    email = 'deleted+' || replace(p_user_id::text, '-', '') || '@deleted.invalid',
    first_name = 'Deleted User', last_name = NULL, full_name = 'Deleted User', display_name = 'Deleted User', avatar_url = NULL,
    company_name = CASE WHEN host_type = 'company' THEN 'Deleted User' ELSE NULL END,
    bio = NULL, birthday = NULL, age = NULL, occupation = NULL, gender = NULL, gender_self_description = NULL,
    zodiac_sign = NULL, neighborhood = NULL, city = NULL, location = NULL, zip_code = NULL, profile_tagline = NULL,
    what_i_do = NULL, agency_name = NULL, brokerage_name = NULL, license_number = NULL, license_document_url = NULL,
    notification_preferences = NULL, privacy_settings = NULL, amenity_preferences = NULL, profile_stats = NULL,
    purged_at = now(), is_deleted = true
  WHERE id = p_user_id;
  DELETE FROM private.deleted_account_name_backup WHERE user_id = p_user_id;

  -- disable the login and free the email; auth row stays so the shell row (FK cascade) stays
  UPDATE auth.users SET
    email = 'deleted+' || replace(p_user_id::text, '-', '') || '@deleted.invalid',
    phone = NULL,
    banned_until = 'infinity'::timestamptz,
    raw_user_meta_data = '{}'::jsonb
  WHERE id = p_user_id;
  DELETE FROM auth.identities WHERE user_id = p_user_id;
  DELETE FROM auth.sessions WHERE user_id = p_user_id;
  DELETE FROM auth.refresh_tokens WHERE user_id = p_user_id::text;

  INSERT INTO private.account_deletion_audit (user_hash, event, detail)
  VALUES (v_hash, CASE WHEN v_immediate THEN 'immediate_purge_under_13' ELSE 'purged' END, jsonb_build_object('deleted_at', u.deleted_at));
  RETURN jsonb_build_object('user_id', p_user_id, 'purged', true, 'immediate', v_immediate);
END $$;
REVOKE ALL ON FUNCTION public.purge_account(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_account(uuid) TO service_role;

-- purge_prepare_user (draft 84) is kept for compatibility but refuses while the flag is off and otherwise defers to purge_account.
CREATE OR REPLACE FUNCTION public.purge_prepare_user(p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  RETURN public.purge_account(p_user_id);
END $$;
REVOKE ALL ON FUNCTION public.purge_prepare_user(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_prepare_user(uuid) TO service_role;

COMMIT;
