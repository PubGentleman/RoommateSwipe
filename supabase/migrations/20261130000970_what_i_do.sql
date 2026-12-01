-- 20261130000970_what_i_do.sql  (FILE ONLY — not run against hosted Supabase)
-- Legal review (legal-fees-and-claims-review.md §2, ~6:59 PM ET): occupation is never shown to hosts;
-- renter-to-renter cards may show an optional "What I do" line the renter writes and controls.
-- Not scored, not searched, not sent to Pi. Not prefilled from `occupation` (the renter must write it).
-- Position to be reviewed by Legal/counsel.
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS what_i_do text
  CHECK (what_i_do IS NULL OR char_length(what_i_do) <= 80);
COMMENT ON COLUMN public.users.what_i_do IS
  'Optional renter-written line for PEER cards only. Never host-visible, scored, searched or sent to Pi.';
COMMENT ON COLUMN public.users.occupation IS
  'Deprecated for display: not shown on any card or host surface; not scored; not sent to Pi. Candidate to drop after Legal sign-off.';
-- Host-visible views must not select what_i_do / occupation / age (public_background_badges and host loaders do not).
