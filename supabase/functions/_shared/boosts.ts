/**
 * Listing boost catalog — the ONE source of truth for boost durations, prices and copy.
 * Imported by the web/native client (utils/hostPricing.ts, web boost screens) and the edge functions
 * (create-checkout-session, stripe-webhook via _shared/stripeEvents.ts). The database functions in
 * supabase/drafts/fixes/72_listing_boost_server_functions.sql hard-code the same hours (24 / 72 / 168).
 *
 * Errol's decision, Dec 7 2026: 24 hours $2.99, 3 days $4.99, 7 days $7.99. Any host can buy (free plan too).
 * Renter profile boosts: see renterMonetization.ts. Must stay plain TypeScript (no Deno / RN imports) so both sides can import it.
 */
export type BoostType = 'quick' | 'standard' | 'extended';
export const BOOST_TYPES: BoostType[] = ['quick', 'standard', 'extended'];

export interface BoostTier {
  type: BoostType;
  hours: number;
  cents: number;
  /** Value stored in listings.boost_duration and ListingBoost.duration. */
  duration: '24h' | '72h' | '7d';
  /** Short UI label. */
  label: string;
  /** Plain duration text, e.g. "3 days". */
  durationText: string;
  /** Stripe Checkout line item name. */
  stripeName: string;
  includesFeaturedBadge: boolean;
}

export const BOOST_TIERS: Record<BoostType, BoostTier> = {
  quick:    { type: 'quick',    hours: 24,  cents: 299, duration: '24h', label: '24-hour boost', durationText: '24 hours', stripeName: '24-hour Listing Boost', includesFeaturedBadge: false },
  standard: { type: 'standard', hours: 72,  cents: 499, duration: '72h', label: '3-day boost',   durationText: '3 days', stripeName: '3-day Listing Boost',   includesFeaturedBadge: true },
  extended: { type: 'extended', hours: 168, cents: 799, duration: '7d',  label: '7-day boost',   durationText: '7 days', stripeName: '7-day Listing Boost',   includesFeaturedBadge: true },
};

export interface BoostPack { id: string; boostType: BoostType; quantity: number; totalCents: number; label: string }

const pack = (id: string, boostType: BoostType, quantity: number, totalCents: number): BoostPack => ({
  id, boostType, quantity, totalCents,
  label: `${quantity} × ${BOOST_TIERS[boostType].label}${quantity === 1 ? '' : 's'}`,
});

/** Prices unchanged from the live catalog; only the durations behind them were aligned. */
export const BOOST_PACK_CATALOG: Record<string, BoostPack> = {
  quick_1: pack('quick_1', 'quick', 1, 299),
  quick_3: pack('quick_3', 'quick', 3, 747),
  quick_5: pack('quick_5', 'quick', 5, 995),
  quick_10: pack('quick_10', 'quick', 10, 1490),
  std_1: pack('std_1', 'standard', 1, 499),
  std_3: pack('std_3', 'standard', 3, 1197),
  std_5: pack('std_5', 'standard', 5, 1745),
  std_10: pack('std_10', 'standard', 10, 2990),
  ext_1: pack('ext_1', 'extended', 1, 799),
  ext_3: pack('ext_3', 'extended', 3, 1947),
  ext_5: pack('ext_5', 'extended', 5, 2995),
  ext_10: pack('ext_10', 'extended', 10, 4990),
};

export function isBoostType(v: unknown): v is BoostType {
  return typeof v === 'string' && (BOOST_TYPES as string[]).includes(v);
}

export function boostTypeForDuration(d: string | null | undefined): BoostType | null {
  const t = BOOST_TYPES.find((k) => BOOST_TIERS[k].duration === d);
  return t ?? null;
}

export const formatCents = (c: number) => `$${(c / 100).toFixed(2)}`;

/** Live boost = boost_active AND boost_expires_at in the future. Expiry needs no cron. */
export function isListingBoostActive(
  row: { boost_active?: boolean | null; boost_expires_at?: string | null } | null | undefined,
  now: number = Date.now(),
): boolean {
  if (!row || !row.boost_active || !row.boost_expires_at) return false;
  const t = Date.parse(row.boost_expires_at);
  return Number.isFinite(t) && t > now;
}

/** Stable sort: live boosts first (soonest-started not tracked, so keep the incoming order inside each group). */
export function orderBoostedFirst<T>(items: T[], isBoosted: (item: T) => boolean): T[] {
  const boosted: T[] = []; const rest: T[] = [];
  for (const i of items) (isBoosted(i) ? boosted : rest).push(i);
  return [...boosted, ...rest];
}
