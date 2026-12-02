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

/**
 * Gender-PREFERENCE features (household gender preference, the roommate gender filter opt-in, the host listing tenant-gender preference).
 * Default OFF (Elon, Dec 2 2026) while a New York attorney reviews them. OFF means: the settings are hidden, no filter or gate is applied anywhere
 * (deck, group assembly, host matching, listing browse) and no screen writes these fields. Values already stored in profiles.household_gender_preference,
 * profiles.gender_filter_opt_in and listings.preferred_tenant_gender are left exactly as they are (never deleted, never overwritten); they take effect
 * again only if this is turned on. Edge Functions and the app both read this one constant (client: constants/featureFlags.ts).
 */
export const GENDER_PREFERENCES_ENABLED = false;
