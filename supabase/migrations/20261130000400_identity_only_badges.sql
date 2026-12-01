-- Legal Addendum A3 (Errol, Nov 30 2026 5:39 PM ET: keep the A3 badge fix exactly as instructed).
-- The Plaid flow is identity verification only. Clear the "criminal clear" and credit values that
-- were derived from it, and stop exposing them to hosts. FILE ONLY — not run.

-- 0) Record counts first (for the data log).
SELECT count(*) FILTER (WHERE criminal_clear IS NOT NULL)     AS criminal_clear_rows,
       count(*) FILTER (WHERE credit_score_range IS NOT NULL) AS credit_rows
  FROM public.background_checks;

-- 1) Clear existing values.
UPDATE public.background_checks SET criminal_clear = NULL     WHERE criminal_clear IS NOT NULL;
UPDATE public.background_checks SET credit_score_range = NULL WHERE credit_score_range IS NOT NULL;

-- 2) Block future writes from any path (webhook, sandbox, client).
CREATE OR REPLACE FUNCTION public.background_checks_identity_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.criminal_clear := NULL;
  NEW.credit_score_range := NULL;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_background_checks_identity_only ON public.background_checks;
CREATE TRIGGER trg_background_checks_identity_only BEFORE INSERT OR UPDATE ON public.background_checks
  FOR EACH ROW EXECUTE FUNCTION public.background_checks_identity_only();

-- 3) Users: an identity check is not a background "clear".
UPDATE public.users SET background_check_status = NULL WHERE background_check_status = 'clear';

-- 4) Host-readable view without criminal/credit columns.
-- !! Compare with the current definition first:  SELECT pg_get_viewdef('public.public_background_badges', true);
-- and keep its WHERE clause / grants. Draft below assumes the latest approved check per user.
DROP VIEW IF EXISTS public.public_background_badges;
CREATE VIEW public.public_background_badges AS
SELECT DISTINCT ON (bc.user_id)
       bc.id, bc.user_id, bc.status, bc.identity_verified, bc.check_type, bc.expires_at, bc.created_at
  FROM public.background_checks bc
 WHERE bc.status = 'approved'
 ORDER BY bc.user_id, bc.created_at DESC;
GRANT SELECT ON public.public_background_badges TO authenticated;
