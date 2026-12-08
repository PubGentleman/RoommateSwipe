-- Draft 86: host_type is set the moment someone becomes a host (fix list Dec 7 2026, item 14).
-- Finding: feature-regression-1202-final.md I1.1 "host_type is null right after sign-up". The sign-up trigger (handle_auth_user_created)
-- copies role but not host_type; the app then calls set_my_host_setup, which needs a session, so with email confirmation on the call
-- fails silently and host_type stays NULL until the host finishes a setup step.
-- Agent and company accounts are on Legal hold (set_my_host_setup refuses them), so 'individual' is the only host type today.
--   * BEFORE INSERT OR UPDATE OF role trigger users_default_host_type: role = 'host' and host_type IS NULL -> host_type = 'individual'.
--     host_type_locked_at is NOT set, so set_my_host_setup can still change the type later under its own rules.
--     Named to sort before users_sync_display_name (which reads host_type).
--   * Backfill: hosts with NULL host_type -> 'individual' (production today: 0 rows; all 45 hosts are 'individual').
BEGIN;

CREATE OR REPLACE FUNCTION private.users_default_host_type()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.role = 'host' AND NEW.host_type IS NULL THEN
    NEW.host_type := 'individual';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.users_default_host_type() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER users_default_host_type
  BEFORE INSERT OR UPDATE OF role ON public.users
  FOR EACH ROW EXECUTE FUNCTION private.users_default_host_type();

UPDATE public.users SET host_type = 'individual' WHERE role = 'host' AND host_type IS NULL;

COMMIT;
