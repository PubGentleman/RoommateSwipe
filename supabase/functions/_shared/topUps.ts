/**
 * Top-ups for agents and companies (flag topUps.enabled — default ON in this build only).
 * Runtime-agnostic (app + Edge Functions), unit-tested.
 *
 * Follows Legal Addendum B §B6 conditions:
 *  1. Fixed price, paid up front, owed whether or not any lease is signed. Nothing is per claim,
 *     per group, per renter or per lease, and nothing depends on rent level.
 *  2. No refunds or credits tied to any deal outcome. Refunds: unused balance or billing error only.
 *  3. Claims are never sold as a top-up (Errol 7:02 PM ET); they rise only with a plan upgrade.
 *  4. Buying never gives Rhome a role in negotiation and never feeds "placed" tracking.
 *  5. Never sold to renters or sharers (role/host_type guard, client and server).
 *  6. No "placement", "commission", "success" or "finder" wording (checked by forbiddenTopUpWording + tests).
 *  7. Terms state Rhome is not a licensed real estate broker and does not act as one, represents no party, and gets nothing contingent on a rental.
 *  8. Agents are told to buy from brokerage operating funds and check with their broker.
 * Hard caps and daily rate limits below cannot be raised by any purchase.
 */
export const TOP_UP_FLAGS = {
  enabled: true, // topUps.enabled — build default ON (not shipped)
} as const;

export function topUpsEnabled(envValue?: string | null): boolean {
  if (typeof envValue === 'string' && envValue.trim().toLowerCase() === 'false') return false;
  return TOP_UP_FLAGS.enabled;
}

export type LimitKey = 'listings' | 'piCalls' | 'shortlist' | 'teamSeats' | 'claims';
export type TopUpKind = 'month_bundle' | 'access_pass';

export interface TopUpBundle {
  id: string;
  kind: TopUpKind;
  label: string;
  description: string;
  priceCents: number;          // fixed; PRICING DECISION FOR ERROL (placeholders)
  grants: Partial<Record<LimitKey, number>>;
  passDays?: number;           // access_pass only
}

/**
 * Errol, Nov 30 2026 7:02 PM ET: claims are NOT sold as top-ups. `claims_5` ($29 / 5 group requests) and the
 * +5 claims in `pass_7d` are removed; claim limits rise only with a plan upgrade. Non-claim top-ups stay.
 */
export const TOP_UP_BUNDLES: readonly TopUpBundle[] = [
  { id: 'listings_5', kind: 'month_bundle', label: '+5 listings', description: '5 more active listings for the rest of this billing month.', priceCents: 1900, grants: { listings: 5 } },
  { id: 'pi_100', kind: 'month_bundle', label: '+100 Pi requests', description: '100 more Pi assistant requests for the rest of this billing month.', priceCents: 1500, grants: { piCalls: 100 } },
  { id: 'shortlist_50', kind: 'month_bundle', label: '+50 shortlist spots', description: '50 more shortlist spots for the rest of this billing month.', priceCents: 900, grants: { shortlist: 50 } },
  { id: 'seat_1', kind: 'month_bundle', label: '+1 team seat', description: 'One more team seat for the rest of this billing month.', priceCents: 1200, grants: { teamSeats: 1 } },
  { id: 'pass_7d', kind: 'access_pass', label: '7-day access pass', description: 'Raises every allowance by the amounts shown for 7 days from purchase.', priceCents: 3900, passDays: 7, grants: { listings: 10, piCalls: 200, shortlist: 100, teamSeats: 2 } },
];

export function bundleById(id: string): TopUpBundle | undefined {
  return TOP_UP_BUNDLES.find((b) => b.id === id);
}

/** Hard caps on extra allowance from ALL active top-ups combined, per billing month. */
export const TOP_UP_HARD_CAPS: Record<LimitKey, number> = { listings: 50, piCalls: 1000, shortlist: 500, teamSeats: 10, claims: 0 } // claims: no top-up can raise them (plan upgrade only);
export const MAX_TOP_UP_PURCHASES_PER_MONTH = 10;
export const MAX_TOP_UP_PURCHASES_PER_DAY = 3;

/** Per-day action limits (abuse protection). NOT raised by any top-up or plan. */
export const DAILY_ACTION_LIMITS = { claims: 10, outreach: 40 } as const;
export type DailyAction = keyof typeof DAILY_ACTION_LIMITS;

export function dailyActionAllowed(kind: DailyAction, usedToday: number): { allowed: boolean; remaining: number; limit: number } {
  const limit = DAILY_ACTION_LIMITS[kind];
  const remaining = Math.max(0, limit - Math.max(0, usedToday));
  return { allowed: remaining > 0, remaining, limit };
}

/** Expiry: month bundles end with the current billing period; passes end passDays after purchase. */
export function topUpExpiry(bundle: TopUpBundle, purchasedAt: Date, billingPeriodEnd: Date): Date {
  if (bundle.kind === 'access_pass') return new Date(purchasedAt.getTime() + (bundle.passDays ?? 7) * 86400_000);
  return billingPeriodEnd;
}

/** Calendar-month fallback when the plan has no Stripe period end: first instant of next month (UTC). */
export function calendarMonthEnd(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

export interface TopUpPurchase {
  id: string;
  bundleId: string;
  grants: Partial<Record<LimitKey, number>>;
  purchasedAt: string;
  expiresAt: string;
  status: 'active' | 'refunded' | 'pending';
  used?: Partial<Record<LimitKey, number>>;
}

export function activeTopUps(purchases: TopUpPurchase[], now: Date): TopUpPurchase[] {
  return purchases.filter((p) => p.status === 'active' && new Date(p.expiresAt).getTime() > now.getTime() && new Date(p.purchasedAt).getTime() <= now.getTime());
}

/** Extra allowance from active top-ups, clamped to hard caps. */
export function topUpExtras(purchases: TopUpPurchase[], now: Date): Record<LimitKey, number> {
  const out: Record<LimitKey, number> = { listings: 0, piCalls: 0, shortlist: 0, teamSeats: 0, claims: 0 };
  for (const p of activeTopUps(purchases, now)) for (const [k, v] of Object.entries(p.grants)) out[k as LimitKey] += Math.max(0, v ?? 0);
  for (const k of Object.keys(out) as LimitKey[]) out[k] = Math.min(out[k], TOP_UP_HARD_CAPS[k]);
  return out;
}

/** Plan limit + top-up extras. -1 (unlimited) stays unlimited. */
export function effectiveLimits(base: Record<LimitKey, number>, purchases: TopUpPurchase[], now: Date): Record<LimitKey, number> {
  const extra = topUpExtras(purchases, now);
  const out = { ...base };
  for (const k of Object.keys(extra) as LimitKey[]) out[k] = base[k] === -1 ? -1 : (base[k] ?? 0) + extra[k];
  return out;
}

export interface PurchaseCheckInput {
  bundleId: string;
  buyerRole?: string | null;      // users.role
  buyerHostType?: string | null;  // users.host_type
  purchases: TopUpPurchase[];
  now: Date;
  flagEnabled?: boolean;
}

/** Who may buy and whether caps allow it. Renters/sharers and individual live-in hosts can't buy (§B6 #5). */
export function canPurchaseTopUp(i: PurchaseCheckInput): { ok: true; bundle: TopUpBundle } | { ok: false; reason: string } {
  if (i.flagEnabled === false || !TOP_UP_FLAGS.enabled) return { ok: false, reason: 'disabled' };
  const bundle = bundleById(i.bundleId);
  if (!bundle) return { ok: false, reason: 'unknown_bundle' };
  const ht = (i.buyerHostType ?? '').toLowerCase();
  if ((i.buyerRole ?? '').toLowerCase() !== 'host' || !['agent', 'company'].includes(ht)) return { ok: false, reason: 'not_agent_or_company' };
  const monthStart = new Date(Date.UTC(i.now.getUTCFullYear(), i.now.getUTCMonth(), 1)).getTime();
  const dayStart = i.now.getTime() - 86400_000;
  const paid = i.purchases.filter((p) => p.status !== 'refunded');
  if (paid.filter((p) => new Date(p.purchasedAt).getTime() >= monthStart).length >= MAX_TOP_UP_PURCHASES_PER_MONTH) return { ok: false, reason: 'monthly_purchase_cap' };
  if (paid.filter((p) => new Date(p.purchasedAt).getTime() >= dayStart).length >= MAX_TOP_UP_PURCHASES_PER_DAY) return { ok: false, reason: 'daily_purchase_cap' };
  const extras = topUpExtras(i.purchases, i.now);
  for (const [k, v] of Object.entries(bundle.grants)) {
    if (extras[k as LimitKey] + (v ?? 0) > TOP_UP_HARD_CAPS[k as LimitKey]) return { ok: false, reason: `hard_cap_${k}` };
  }
  return { ok: true, bundle };
}

export type RefundReason = 'unused_balance' | 'billing_error';

/**
 * Ordinary refund terms only. 'billing_error' → full refund. 'unused_balance' → only if nothing
 * from the top-up was used and it hasn't expired. Any other reason (e.g. "no lease signed",
 * "deal fell through") is rejected: refunds never depend on a rental outcome (§B6 #2).
 */
export function refundDecision(p: TopUpPurchase, reason: string, priceCents: number, now: Date): { refundCents: number; ok: boolean; why: string } {
  if (p.status !== 'active') return { ok: false, refundCents: 0, why: 'not_active' };
  if (reason === 'billing_error') return { ok: true, refundCents: priceCents, why: 'billing_error' };
  if (reason !== 'unused_balance') return { ok: false, refundCents: 0, why: 'reason_not_covered' };
  if (new Date(p.expiresAt).getTime() <= now.getTime()) return { ok: false, refundCents: 0, why: 'expired' };
  const usedAny = Object.values(p.used ?? {}).some((v) => (v ?? 0) > 0);
  return usedAny ? { ok: false, refundCents: 0, why: 'partly_used' } : { ok: true, refundCents: priceCents, why: 'unused_balance' };
}

export const TOP_UP_TERMS_TEXT = [
  'Top-ups are prepaid, fixed-price software and advertising access for agents and companies.',
  'Month bundles expire at the end of your current billing month. Access passes expire the number of days shown after purchase. Unused allowance does not roll over.',
  'The price is the same whether or not any listing is rented. Rhome (Always Rhome Inc) is not a licensed real estate broker and does not act as one. It represents no party and receives nothing that depends on any rental.',
  'Refunds: a full refund for a billing error, or for a top-up you have not used at all before it expires. No other refunds or credits.',
  'Daily limits on group requests and outreach messages still apply and are not raised by top-ups.',
  'If you are a licensed agent, pay from your brokerage\u2019s operating funds and confirm with your supervising broker.',
].join('\n\n');

const FORBIDDEN = /\b(placements?|placed|commissions?|success(ful)?|finder'?s?\s+fees?|per\s+lease|per\s+renter)\b/i;
/** Returns the offending phrase, or null. Used on catalog, terms, Stripe product names and UI copy. */
export function forbiddenTopUpWording(text: string): string | null {
  const m = FORBIDDEN.exec(text);
  return m ? m[0] : null;
}

export function formatExpiry(d: Date): string {
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' }) + ' (ET)';
}
