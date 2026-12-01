-- 20261130000950_remove_outcome_fees.sql  (FILE ONLY — not run against hosted Supabase)
--
-- Errol's decision, Nov 30 2026 6:54 PM ET (final): flat subscription + fixed-price top-up bundles.
--   * No fee may depend on a placement, rental or lease outcome.
--   * No per-claim fee: claims come from the plan allowance plus flat top-up bundles / time-limited passes.
--   * Beta mode charges no placement fee.
-- Position to be reviewed by Legal/counsel. This file does not make any legal claim.
--
-- What was removed from the build (code):
--   * supabase/functions/platform-access-charge (formerly charge-placement-fee): deleted.
--   * placementFee.enabled / extraClaimCharges.enabled switches (env PLATFORM_ACCESS_FEE_ENABLED,
--     EXPO_PUBLIC_PLATFORM_ACCESS_FEE_ENABLED, EXTRA_CLAIM_CHARGES_ENABLED): deleted; replaced by
--     literal `false` constants OUTCOME_FEES_ENABLED / PER_CLAIM_CHARGES_ENABLED.
--   * chargePlatformAccessFee() client path and the "platform access fee" confirm copy: deleted.
--   * stripe-webhook no longer fulfils 'platform_access_fee' PaymentIntents (logs them for manual review).
--
-- Database guard (new rows only; existing history is left untouched for audit — NOT VALID):
ALTER TABLE public.agent_placements
  ADD CONSTRAINT agent_placements_no_outcome_fee
  CHECK (coalesce(placement_fee_cents, 0) = 0) NOT VALID;

COMMENT ON COLUMN public.agent_placements.placement_fee_cents IS
  'Deprecated 2026-11-30: outcome fees removed (flat subscription + top-ups). Must be 0 for new rows.';

-- Before running: Errol to approve a backup, and confirm no open 'platform_access_fee' PaymentIntents
-- in Stripe (refund or cancel any found). Then: ALTER TABLE ... VALIDATE CONSTRAINT only if history is cleared.
