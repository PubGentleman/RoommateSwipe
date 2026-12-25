-- Real estate license verification (Errol, Nov 30 2026 6:01 PM ET). FILES ONLY — not applied.
-- Minimum storage: number, status, expiry, checked-at (+ state/type, needed to re-check with the
-- right state's records). No legal name, no sponsor, no raw state rows. Audit log is append-only.

CREATE TABLE IF NOT EXISTS public.license_records (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  state char(2) NOT NULL,
  license_type text NOT NULL CHECK (license_type IN ('salesperson','associate_broker','broker','brokerage')),
  license_number text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','manual_review','rejected','suspended')),
  expires_on date,
  checked_at timestamptz NOT NULL DEFAULT now(),
  provider text NOT NULL DEFAULT 'manual_review'
);
CREATE UNIQUE INDEX IF NOT EXISTS license_records_state_number ON public.license_records (state, license_type, upper(license_number));
ALTER TABLE public.license_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS license_records_select_own ON public.license_records;
CREATE POLICY license_records_select_own ON public.license_records FOR SELECT USING (auth.uid() = user_id);
-- No client writes: verify-license / reverify-licenses / admin review (service role) only.

-- Mirror for cheap reads (checkout, UI). Kept in sync by trigger.
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS license_verification_status text;
CREATE OR REPLACE FUNCTION public.sync_license_status() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.users SET license_verification_status = NEW.status WHERE id = NEW.user_id;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_sync_license_status ON public.license_records;
CREATE TRIGGER trg_sync_license_status AFTER INSERT OR UPDATE OF status ON public.license_records
  FOR EACH ROW EXECUTE FUNCTION public.sync_license_status();

-- Manual-review queue. The legal name / sponsor / representative broker are kept ONLY while a
-- case is open (a reviewer needs them) and are wiped when it is resolved.
CREATE TABLE IF NOT EXISTS public.license_review_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  state char(2) NOT NULL,
  license_type text NOT NULL,
  license_number text NOT NULL,
  legal_name text,
  sponsoring_brokerage text,
  representative_broker text,
  reason text,
  failed_checks text[] NOT NULL DEFAULT '{}',
  lookup_url text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','approved','rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid
);
CREATE INDEX IF NOT EXISTS license_review_open ON public.license_review_queue (created_at) WHERE status = 'open';
ALTER TABLE public.license_review_queue ENABLE ROW LEVEL SECURITY; -- no policies: admins via service role
CREATE OR REPLACE FUNCTION public.wipe_review_pii() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status <> 'open' THEN
    NEW.legal_name := NULL; NEW.sponsoring_brokerage := NULL; NEW.representative_broker := NULL;
    NEW.resolved_at := coalesce(NEW.resolved_at, now());
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_wipe_review_pii ON public.license_review_queue;
CREATE TRIGGER trg_wipe_review_pii BEFORE UPDATE ON public.license_review_queue
  FOR EACH ROW EXECUTE FUNCTION public.wipe_review_pii();

-- Append-only audit log (no names; failed check field names, source URL and freshness only).
CREATE TABLE IF NOT EXISTS public.license_audit_log (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL,
  event text NOT NULL CHECK (event IN ('signup_check','nightly_check','admin_approve','admin_reject','suspend','restore')),
  provider text NOT NULL,
  outcome text,
  failed_checks text[] NOT NULL DEFAULT '{}',
  source_url text,
  source_updated_at timestamptz,
  actor_id uuid,
  from_status text,
  to_status text,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.license_audit_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS license_audit_select_own ON public.license_audit_log;
CREATE POLICY license_audit_select_own ON public.license_audit_log FOR SELECT USING (auth.uid() = user_id);
CREATE OR REPLACE FUNCTION public.license_audit_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'license_audit_log is append-only'; END $$;
DROP TRIGGER IF EXISTS trg_license_audit_append_only ON public.license_audit_log;
CREATE TRIGGER trg_license_audit_append_only BEFORE UPDATE OR DELETE ON public.license_audit_log
  FOR EACH ROW EXECUTE FUNCTION public.license_audit_append_only();

-- Gate: agents/companies need a verified, unexpired license.
CREATE OR REPLACE FUNCTION public.license_is_active(p_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN (SELECT host_type FROM public.users WHERE id = p_user) NOT IN ('agent','company') THEN true
    ELSE EXISTS (SELECT 1 FROM public.license_records lr WHERE lr.user_id = p_user AND lr.status = 'verified'
                 AND (lr.expires_on IS NULL OR lr.expires_on >= (now() AT TIME ZONE 'America/New_York')::date))
  END
$$;
GRANT EXECUTE ON FUNCTION public.license_is_active(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.require_active_license() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE who uuid;
BEGIN
  who := CASE TG_TABLE_NAME
           WHEN 'listings' THEN NEW.host_id
           WHEN 'agent_group_invites' THEN NEW.agent_id
           WHEN 'group_listing_matches' THEN (SELECT l.host_id FROM public.listings l WHERE l.id = NEW.listing_id)
         END;
  IF who IS NOT NULL AND NOT public.license_is_active(who) THEN
    RAISE EXCEPTION 'A verified, active real estate license is required' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

-- listings: new listings, and re-activating an old one
DROP TRIGGER IF EXISTS trg_listing_license ON public.listings;
CREATE TRIGGER trg_listing_license BEFORE INSERT OR UPDATE OF is_active ON public.listings
  FOR EACH ROW WHEN (NEW.is_active IS DISTINCT FROM false) EXECUTE FUNCTION public.require_active_license();
-- outreach
DROP TRIGGER IF EXISTS trg_invite_license ON public.agent_group_invites;
CREATE TRIGGER trg_invite_license BEFORE INSERT ON public.agent_group_invites
  FOR EACH ROW EXECUTE FUNCTION public.require_active_license();
-- group claims (unlock)
DROP TRIGGER IF EXISTS trg_claim_license ON public.group_listing_matches;
CREATE TRIGGER trg_claim_license BEFORE UPDATE OF unlock_status ON public.group_listing_matches
  FOR EACH ROW WHEN (NEW.unlock_status = 'unlocked' AND OLD.unlock_status IS DISTINCT FROM 'unlocked')
  EXECUTE FUNCTION public.require_active_license();

-- Daily claim/outreach counters (from 0500) also refuse unlicensed agents/companies.
CREATE OR REPLACE FUNCTION public.consume_daily_action(p_kind text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE lim int := CASE p_kind WHEN 'claims' THEN 10 WHEN 'outreach' THEN 40 ELSE 0 END; c int;
BEGIN
  IF auth.uid() IS NULL OR lim = 0 THEN RETURN false; END IF;
  IF NOT public.license_is_active(auth.uid()) THEN RETURN false; END IF;
  INSERT INTO daily_action_counters (user_id, kind, count) VALUES (auth.uid(), p_kind, 1)
  ON CONFLICT (user_id, day, kind) DO UPDATE SET count = daily_action_counters.count + 1
    WHERE daily_action_counters.count < lim
  RETURNING count INTO c;
  RETURN c IS NOT NULL;
END $$;

-- Nightly re-verification schedule (pg_cron + pg_net). COMMENTED: enabling needs Errol's OK and
-- the CRON_SECRET in Vault. 06:15 UTC = 1:15 AM ET (EST) / 2:15 AM ET (EDT).
-- SELECT cron.schedule('reverify-licenses-nightly', '15 6 * * *', $$
--   SELECT net.http_post(
--     url := 'https://<project-ref>.functions.supabase.co/reverify-licenses',
--     headers := jsonb_build_object('Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
--     body := '{}'::jsonb);
-- $$);
