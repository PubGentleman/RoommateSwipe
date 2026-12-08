-- Draft 82: report and block guards (fix list Dec 7 2026, item 3 server side).
-- Findings: feature-verification-1202.md F1.11 (self-block accepted), G1.4 (a reporter can pre-set status / severity / moderator
-- fields on insert: stored status=resolved), G1.6 (200k-character report details accepted), X1 note (reporter could set moderator_id).
--   * CHECK blocked_users_not_self: blocker_id <> blocked_id.
--   * CHECK reports_details_length: details up to 2,000 characters; reports_reason_length: reason 1-200 characters.
--   * BEFORE INSERT trigger reports_insert_guard: for signed-in callers who are not staff (private.is_staff = public.admin_users), the moderation fields are set by the server:
--     status='pending', moderator_id / resolution_note / resolved_at = NULL, created_at = now(), and severity is worked out
--     from the reason with the same lists the app uses (services/moderationService.ts calculateSeverity).
--     Staff and server code (service role) are not changed.
-- The web chat "Report or block" button (this branch) uses the existing user report insert, so no new report type is needed.
BEGIN;

ALTER TABLE public.blocked_users ADD CONSTRAINT blocked_users_not_self CHECK (blocker_id <> blocked_id);
ALTER TABLE public.reports
  ADD CONSTRAINT reports_details_length CHECK (details IS NULL OR char_length(details) <= 2000),
  ADD CONSTRAINT reports_reason_length CHECK (char_length(btrim(reason)) BETWEEN 1 AND 200);

CREATE OR REPLACE FUNCTION private.reports_insert_guard()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN NEW; END IF;
  IF private.is_staff(v_uid) THEN RETURN NEW; END IF;  -- staff = public.admin_users
  NEW.status := 'pending';
  NEW.moderator_id := NULL;
  NEW.resolution_note := NULL;
  NEW.resolved_at := NULL;
  NEW.created_at := now();
  NEW.severity := CASE
    WHEN NEW.reason IN ('scam_fraud', 'scam', 'underage', 'Scam or fraud') THEN 'critical'
    WHEN NEW.reason IN ('harassment', 'discriminatory', 'impersonation', 'fake_listing', 'Harassment', 'Fake or misleading listing') THEN 'high'
    WHEN NEW.reason IN ('fake_profile', 'fake_photos', 'stolen_photos', 'inappropriate', 'Fake profile', 'Inappropriate content') THEN 'medium'
    ELSE 'low' END;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.reports_insert_guard() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER reports_insert_guard BEFORE INSERT ON public.reports
  FOR EACH ROW EXECUTE FUNCTION private.reports_insert_guard();

COMMIT;
