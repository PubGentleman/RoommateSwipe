-- background_checks + identity-only badge view.
-- Differs from 027_safety_background.sql:
--   * user_id references public.users(id) (the app writes auth user ids), not profiles(id)
--   * no USING (true) UPDATE policy
--   * view matches 20261130000400 (identity columns only, no criminal/credit)
--   * identity-only trigger so those columns cannot be stored
-- GRANT SELECT on the view to authenticated only, not anon.

CREATE TABLE IF NOT EXISTS public.background_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'persona',
  provider_inquiry_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  check_type TEXT NOT NULL DEFAULT 'standard',
  identity_verified BOOLEAN DEFAULT FALSE,
  criminal_clear BOOLEAN,
  credit_score_range TEXT,
  report_url TEXT,
  expires_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '12 months'),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_background_checks_user_id ON public.background_checks(user_id);
CREATE INDEX IF NOT EXISTS idx_background_checks_status ON public.background_checks(status);
CREATE INDEX IF NOT EXISTS idx_background_checks_provider_inquiry_id ON public.background_checks(provider_inquiry_id);

ALTER TABLE public.background_checks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users see own checks"
  ON public.background_checks FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users insert own checks"
  ON public.background_checks FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.background_checks_identity_only() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.criminal_clear := NULL;
  NEW.credit_score_range := NULL;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_background_checks_identity_only ON public.background_checks;
CREATE TRIGGER trg_background_checks_identity_only
  BEFORE INSERT OR UPDATE ON public.background_checks
  FOR EACH ROW EXECUTE FUNCTION public.background_checks_identity_only();

CREATE OR REPLACE VIEW public.public_background_badges AS
SELECT DISTINCT ON (bc.user_id)
       bc.id, bc.user_id, bc.status, bc.identity_verified, bc.check_type, bc.expires_at, bc.created_at
  FROM public.background_checks bc
 WHERE bc.status = 'approved'
 ORDER BY bc.user_id, bc.created_at DESC;

GRANT SELECT ON public.public_background_badges TO authenticated;
REVOKE ALL ON public.public_background_badges FROM anon;
