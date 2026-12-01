/**
 * Feature flags shared by the app (via constants/featureFlags.ts) and Edge Functions.
 *
 * Pricing (Errol, Nov 30 2026 6:54 PM ET, final): flat subscription + fixed-price top-up bundles.
 * There is no placement/rental-outcome fee and no per-claim fee, and no flag for either:
 * OUTCOME_FEES_ENABLED / PER_CLAIM_CHARGES_ENABLED are literal `false` constants (pricing.ts).
 * History: placementFee.enabled was default ON (5:39 PM ET), then default OFF but switchable
 * (~5:59 PM ET); both the switch and the charge path are now removed.
 */
import { PRICING_FLAG_DEFAULTS, OUTCOME_FEES_ENABLED, PER_CLAIM_CHARGES_ENABLED } from './pricing.ts';
export { OUTCOME_FEES_ENABLED, PER_CLAIM_CHARGES_ENABLED };

export const FEATURE_FLAG_DEFAULTS = {
  ...PRICING_FLAG_DEFAULTS,
  'topUps.enabled': true, // build only
} as const;
