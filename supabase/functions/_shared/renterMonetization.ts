/**
 * Renter paid upgrades: renter profile boosts and Super Interests.
 * ONE catalog shared by the app and the Edge Functions (create-checkout-session, stripe-webhook).
 *
 * Errol, Dec 7 2026:
 *  - 6:07 PM ET: renter profile boosts 24 hours $1.99, 3 days $3.99, 7 days $5.99.
 *  - 6:09 PM ET: "make renters live" -> renter profile boosts ON in production.
 *  - 6:18 PM ET: Super Interests 1 $0.99, 3 $1.99, 10 $4.99, ON.
 *  - Dec 14-15 2026 (final pricing): included Super Interests are Free 0/month, Plus 2/month, Elite 5/month;
 *    monthly reset, no rollover; paid packs never expire.
 *  - 9:02 PM ET: 24-Hour Pass $2.99 and message credits (1 $0.99, 3 $1.99, 10 $4.99), ON. See RENTER_DAY_PASS below.
 *  - Dec 24 2026: 24-Hour Pass and message credits OFF by default for the beta.
 * Plain TypeScript only (no Deno / RN imports) so both sides can import it.
 */
import type { BoostType } from './boosts.ts';


/** Reads Deno.env (Edge Functions) or process.env (Expo web, inlined at build time). Never throws. */
function readEnv(names: string[]): string | undefined {
  const g = globalThis as any;
  for (const n of names) {
    try { const v = g.Deno?.env?.get?.(n); if (typeof v === 'string' && v !== '') return v; } catch { /* no permission / not Deno */ }
  }
  for (const n of names) {
    try { const v = g.process?.env?.[n]; if (typeof v === 'string' && v !== '') return v; } catch { /* ignore */ }
  }
  return undefined;
}

function flag(envValue: string | undefined, dflt: boolean): boolean {
  const v = typeof envValue === 'string' ? envValue.trim().toLowerCase() : '';
  if (v === 'true') return true;
  if (v === 'false') return false;
  return dflt;
}

/** Production switch for renter profile boosts. OFF for free invite-only beta (QA Pass 14 Bug #2; matches /terms & app_feature_flags). Set env var to 'true' to enable. */
export const RENTER_PROFILE_BOOST_PRODUCTION_DEFAULT = false;
/** Production switch for Super Interests. OFF for free invite-only beta (QA Pass 14 Bug #2; matches /terms & app_feature_flags). Set env var to 'true' to enable. */
export const SUPER_INTEREST_PRODUCTION_DEFAULT = false;

export function renterProfileBoostEnabled(envValue?: string | null): boolean {
  const v = envValue ?? readEnv(['RENTER_PROFILE_BOOST_ENABLED', 'EXPO_PUBLIC_RENTER_PROFILE_BOOST_ENABLED']);
  return flag(v, RENTER_PROFILE_BOOST_PRODUCTION_DEFAULT);
}

export function superInterestEnabled(envValue?: string | null): boolean {
  const v = envValue ?? readEnv(['SUPER_INTEREST_ENABLED', 'EXPO_PUBLIC_SUPER_INTEREST_ENABLED']);
  return flag(v, SUPER_INTEREST_PRODUCTION_DEFAULT);
}

export const RENTER_PROFILE_BOOST_ENABLED: boolean = renterProfileBoostEnabled();
export const SUPER_INTEREST_ENABLED: boolean = superInterestEnabled();

export interface ProfileBoostTier {
  type: BoostType;
  hours: number;
  cents: number;
  duration: '24h' | '72h' | '7d';
  durationText: string;
  stripeName: string;
}

export const PROFILE_BOOST_TIERS: Record<BoostType, ProfileBoostTier> = {
  quick:    { type: 'quick',    hours: 24,  cents: 199, duration: '24h', durationText: '24 hours', stripeName: '24-hour Profile Boost' },
  standard: { type: 'standard', hours: 72,  cents: 399, duration: '72h', durationText: '3 days',   stripeName: '3-day Profile Boost' },
  extended: { type: 'extended', hours: 168, cents: 599, duration: '7d',  durationText: '7 days',   stripeName: '7-day Profile Boost' },
};

export const PROFILE_BOOST_COPY =
  "Puts your profile first in hosts' decks, and in roommate decks, with a \"Boosted\" label for the time you choose.";

export interface SuperInterestPack { id: string; quantity: number; cents: number; stripeName: string }

export const SUPER_INTEREST_PACKS: Record<string, SuperInterestPack> = {
  si_1:  { id: 'si_1',  quantity: 1,  cents: 99,  stripeName: '1 Super Interest' },
  si_3:  { id: 'si_3',  quantity: 3,  cents: 199, stripeName: '3 Super Interests' },
  si_10: { id: 'si_10', quantity: 10, cents: 499, stripeName: '10 Super Interests' },
};

/** Included Super Interests per month (Dec 14-15 2026 final pricing). Must match the draft migration
 *  supabase/migrations/20261225010000_super_interest_monthly_allowance_NOT_APPLIED.sql (not applied yet). */
export const SUPER_INTEREST_FREE = { freePerMonth: 0, plusPerMonth: 2, elitePerMonth: 5, reset: 'monthly', rollover: false } as const;

export const formatUsd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

/** Copy for renter upgrade mentions once profile boosts / Super Interests are live. */
export const RENTER_UPGRADES_LIVE_COPY =
  'Free includes 0 Super Interests a month. Plus ($14.99/mo) includes 2 Super Interests a month, and Elite ($29.99/mo) includes 5 Super Interests a month. Included Super Interests reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99.';
export const RENTER_UPGRADES_LIVE_SHORT = 'Profile boosts available';

/** Production switches for the 24-Hour Pass and message credits. Went ON Dec 7 2026 9:02 PM ET.
 *  Dec 24 2026 (Errol): OFF by default for the beta. The catalog and backend plumbing stay in place; each can be
 *  turned back on with env 'true' (RENTER_DAY_PASS_ENABLED / MESSAGE_CREDITS_ENABLED, or the EXPO_PUBLIC_ variants
 *  for app builds), and later from the planned /admin per-product switches. */
export const RENTER_DAY_PASS_PRODUCTION_DEFAULT = false;
export const MESSAGE_CREDITS_PRODUCTION_DEFAULT = false;

export function renterDayPassEnabled(envValue?: string | null): boolean {
  const v = envValue ?? readEnv(['RENTER_DAY_PASS_ENABLED', 'EXPO_PUBLIC_RENTER_DAY_PASS_ENABLED']);
  return flag(v, RENTER_DAY_PASS_PRODUCTION_DEFAULT);
}
export function messageCreditsEnabled(envValue?: string | null): boolean {
  const v = envValue ?? readEnv(['MESSAGE_CREDITS_ENABLED', 'EXPO_PUBLIC_MESSAGE_CREDITS_ENABLED']);
  return flag(v, MESSAGE_CREDITS_PRODUCTION_DEFAULT);
}

/**
 * 24-Hour Pass (Errol, Dec 7 2026 9:02 PM ET). One-time, $2.99. For 24 hours from purchase: unlimited undos,
 * 5 Super Interests credited at purchase (unused ones expire with the pass), and messaging people you haven't matched
 * with, up to 20 new conversations during the pass. A pass bought while one is active adds 24 hours, 5 Super Interests
 * and 20 conversations. The CONTENTS are enforced by the database from private.renter_addon_config (draft 98); keep
 * these numbers equal to that row. The price is charged from here.
 */
export const RENTER_DAY_PASS = {
  id: 'day_pass_24h',
  cents: 299,
  hours: 24,
  superInterests: 5,
  conversationCap: 20,
  unlimitedUndo: true,
  stripeName: '24-Hour Pass',
} as const;

export const RENTER_DAY_PASS_INCLUDES: readonly string[] = [
  `Unlimited undos for ${RENTER_DAY_PASS.hours} hours`,
  `${RENTER_DAY_PASS.superInterests} Super Interests (unused ones expire with the pass)`,
  `Message people you haven't matched with: up to ${RENTER_DAY_PASS.conversationCap} new conversations`,
];

export const RENTER_DAY_PASS_SUMMARY =
  `For ${RENTER_DAY_PASS.hours} hours from purchase: unlimited undos, ${RENTER_DAY_PASS.superInterests} Super Interests, and messaging people you haven't matched with (up to ${RENTER_DAY_PASS.conversationCap} new conversations). Block and report rules still apply.`;

export interface MessageCreditPack { id: string; quantity: number; cents: number; stripeName: string }

/** Message credits (Errol, Dec 7 2026 9:02 PM ET). 1 credit = 1 new conversation with someone you haven't matched with. Never expire. */
export const MESSAGE_CREDIT_PACKS: Record<string, MessageCreditPack> = {
  mc_1:  { id: 'mc_1',  quantity: 1,  cents: 99,  stripeName: '1 message credit' },
  mc_3:  { id: 'mc_3',  quantity: 3,  cents: 199, stripeName: '3 message credits' },
  mc_10: { id: 'mc_10', quantity: 10, cents: 499, stripeName: '10 message credits' },
};

export const MESSAGE_CREDIT_SUMMARY =
  "Each credit opens one new conversation with someone you haven't matched with. Credits don't expire.";

export const ONE_TIME_CHARGE_LABEL = 'One-time charge, not a subscription';

/** Legal's full renter line (Dec 7 2026), now that every item in it can be bought. */
export const RENTER_UPGRADES_FULL_COPY =
  'Free includes 0 Super Interests a month. Plus ($14.99/mo) includes 2 Super Interests a month, and Elite ($29.99/mo) includes 5 Super Interests a month. Included Super Interests reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99.';

