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
 * ROOMMATE gender preference (the household gender preference, the roommate gender filter opt-in, the roommate deck / group suggestion filter and
 * pi-auto-assemble group assembly). ON (Forever, Dec 2 2026, 3:09 PM ET). PRODUCT RULES that are built in, not switchable by this flag:
 *  - gender is self-declared and private to the person; no screen shows it to other people;
 *  - it applies ONLY to live-in ROOMMATE matching (roommate deck, group suggestions, group assembly), only for people who opted in, on both sides;
 *  - it NEVER applies to whole-unit listings or host decks: there is no listing tenant-gender field, badge, filter, group gate or host Browse / host deck filter,
 *    and pi-host-matchmaker never reads it. tests/genderGuardrails.test.ts fails if any of that comes back.
 * Edge Functions and the app both read this one constant (client: constants/featureFlags.ts).
 */
export const GENDER_PREFERENCES_ENABLED = true;

/**
 * Host roommate profile ("Show my roommate profile" for hosts in renter mode; Errol, Dec 14 2026). Default FALSE until draft 191
 * (users.roommate_profile_visible + RPCs) is applied in production; flip to true in the same release as that migration.
 * While false: the switch is hidden, every roommate query keeps role = 'renter', and no query touches the new column.
 * The app can also be turned on per build with EXPO_PUBLIC_HOST_ROOMMATE_PROFILE_ENABLED=true (constants/hostRoommateFlag.ts).
 */
export const HOST_ROOMMATE_PROFILE_ENABLED = false;
