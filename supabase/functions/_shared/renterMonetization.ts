/**
 * Renter paid upgrades: renter profile boosts and Super Interests.
 * ONE catalog shared by the app and the Edge Functions (create-checkout-session, stripe-webhook).
 *
 * Errol, Dec 7 2026:
 *  - 6:07 PM ET: renter profile boosts 24 hours $1.99, 3 days $3.99, 7 days $5.99.
 *  - 6:09 PM ET: "make renters live" -> renter profile boosts ON in production.
 *  - 6:18 PM ET: Super Interests 1 $0.99, 3 $1.99, 10 $4.99, ON. Every renter gets 1 free per week;
 *    Plus keeps 5 free per month; Elite stays unlimited.
 * The 24hr (undo) pass and message credits stay OFF and refused by the server (RENTER_PAYMENTS_ENABLED = false).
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

/** Production switch for renter profile boosts. ON (Errol, Dec 7 2026 6:09 PM ET). Kill switch: set the env var to 'false'. */
export const RENTER_PROFILE_BOOST_PRODUCTION_DEFAULT = true;
/** Production switch for Super Interests. ON (Errol, Dec 7 2026 6:18 PM ET). Kill switch: set the env var to 'false'. */
export const SUPER_INTEREST_PRODUCTION_DEFAULT = true;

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

/** Free Super Interests. Must match private.super_interest_free_allowance in draft 75. */
export const SUPER_INTEREST_FREE = { renterPerWeek: 1, plusPerMonth: 5, eliteUnlimited: true } as const;

export const formatUsd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

/** Copy for renter upgrade mentions once profile boosts / Super Interests are live. */
export const RENTER_UPGRADES_LIVE_COPY =
  'Renters can buy optional upgrades such as Super Interests and boosts. Every renter also gets 1 free Super Interest each week. Prices are shown before you buy.';
export const RENTER_UPGRADES_LIVE_SHORT = 'Profile boosts available';
