/**
 * Boost vs Super distinction (Designer spec boost-vs-super-1231) with Legal's final copy (Dec 31, 2026).
 * Every Boost / Super explainer and status string for this change lives here so Legal can swap wording in one place.
 * Do not hard-code these strings in screens or components.
 */

import { SUPER_MESSAGE_DAILY_LIMIT } from '../supabase/functions/_shared/superMessageCatalog.ts';

/** Legal final: profile Boost explainer. */
export const BOOST_EXPLAINER_PROFILE =
  'Boost shows your profile higher in search and decks for a set time, with a "Boosted" label. It doesn\'t message anyone or change your match score.';

/** Legal final: listing Boost explainer ("your listing" in place of "your profile"). */
export const BOOST_EXPLAINER_LISTING =
  'Boost shows your listing higher in search and decks for a set time, with a "Boosted" label. It doesn\'t message anyone or change your match score.';

/** Legal final: Super explainer. */
export const SUPER_EXPLAINER =
  "A Super is a standout like with an optional note, sent to one person. It uses 1 Super, and they don't have to reply.";

/** Legal final: paid Boost packs, which nobody can buy yet. */
export const PAID_BOOST_PACKS_NOTE = 'Coming soon. Not available to buy yet.';

/** Boost status pill label, e.g. "Boosted · 18h left". Legal: OK as is. */
export const BOOSTED_LABEL = 'Boosted';
export function boostedPillLabel(remaining: string | null | undefined): string {
  return remaining ? `${BOOSTED_LABEL} · ${remaining}` : BOOSTED_LABEL;
}

/**
 * Remaining time for the Boost pill (spec section 2):
 * days for 24 hours or more ("2d left"), hours below 24 hours ("18h left"), minutes below one hour ("42m left").
 * Returns null when the boost has ended (the pill is removed).
 */
export function boostRemainingLabel(msLeft: number): string | null {
  if (!Number.isFinite(msLeft) || msLeft <= 0) return null;
  const minutes = Math.ceil(msLeft / 60000);
  if (minutes < 60) return `${minutes}m left`;
  const hours = Math.floor(msLeft / 3600000);
  if (hours < 24) return `${Math.max(1, hours)}h left`;
  return `${Math.floor(hours / 24)}d left`;
}

export function boostedPillFromMs(msLeft: number): string | null {
  const r = boostRemainingLabel(msLeft);
  return r ? boostedPillLabel(r) : null;
}

/** Settings rows and destinations. */
export const BOOST_SUPER_NAV_COPY = {
  boostsRow: 'Boosts',
  superRow: 'Super messages',
  superDestinationTitle: 'Super messages',
  superLeftThisWeek: 'Left this week',
  superPacksTitle: 'Super message packs',
  viewSuperMessages: 'View Super messages',
  viewBoosts: 'View Boosts',
} as const;

/** Entry actions. */
export const BOOST_ACTION_PROFILE = 'Boost your profile';
export const BOOST_ACTION_LISTING = 'Boost this listing';
export const SUPER_ACTION_LABEL = 'Super';
export const SUPER_SENT_LABEL = 'Super sent';

/** Spec colours. */
export const SUPER_STAR_COLOR = '#C62F28';
export const SUPER_BORDER_COLOR = '#FF5A4A';
export const SUPER_SENT_BG = '#FFF1EF';
export const BOOST_INK = '#111111';
export const EXPLAINER_COLOR = '#4B5563';

/** Copy that must never appear for these two features (case-insensitive), plus Legal's banned list additions. */
export const BOOST_SUPER_BANNED_COPY: readonly string[] = [
  'super like',
  'super boost',
  'boost message',
  'super interest',
  'guaranteed matches',
  'more matches',
];

/** Plan cards and Manage subscription (spec section 6). */
export const BOOST_SUPER_PLAN_COPY = {
  renterWeekly: '1 free profile boost a week, plus boosts earned through invites',
  renterMonthly: (n: number) => '1 free profile boost a week, plus ' + n + ' free ' + (n === 1 ? 'boost' : 'boosts') + ' a month',
  hostBoost: (n: number) => n === 0 ? 'No monthly listing boost included' : n < 0 ? 'Unlimited listing boosts' : n + ' free ' + (n === 1 ? 'boost' : 'boosts') + ' a month',
  superWeek: (n: number) => n + ' Super ' + (n === 1 ? 'message' : 'messages') + ' a week',
  superBeta: 'Super messages free during beta (' + SUPER_MESSAGE_DAILY_LIMIT + '/day)',
  balanceUnavailable: "Your Super message balance isn't available right now.",
};
