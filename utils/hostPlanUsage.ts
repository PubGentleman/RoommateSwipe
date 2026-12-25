/**
 * Host plan usage card (Dec 14 2026, Errol approved): claims, free boosts, active listings and when they reset.
 * Pure formatting only, shared by the phone Dashboard and the web Dashboard so both read the same.
 * A source that failed is passed as null and its row is hidden (no made-up numbers).
 */
export interface ClaimsUsage { used: number; total: number }
export interface BoostUsage { remaining: number; perMonth: number }
export interface ListingUsage { active: number; limit: number }
export interface PlanUsage { claims: ClaimsUsage | null; boosts: BoostUsage | null; listings: ListingUsage | null }

export type UsageRowKey = 'claims' | 'boosts' | 'listings';
export interface UsageRow { key: UsageRowKey; label: string; value: string; detail: string; tappable: boolean }

export const isUnlimited = (n: number | null | undefined) => n === -1 || n === Infinity;

/** First day of next month in New York (the free-boost grant runs at 00:05 New York on the 1st; claims count by calendar month). */
export function nextMonthlyReset(now: Date = new Date()): { y: number; m: number } {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: 'numeric' }).formatToParts(now);
  const y = Number(parts.find((p) => p.type === 'year')?.value);
  const m = Number(parts.find((p) => p.type === 'month')?.value); // 1-12
  return m === 12 ? { y: y + 1, m: 1 } : { y, m: m + 1 };
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function resetLabel(now: Date = new Date()): string {
  const r = nextMonthlyReset(now);
  return MONTHS[r.m - 1] + ' 1';
}

export function claimsRow(c: ClaimsUsage): UsageRow {
  const used = Math.max(0, c.used | 0);
  if (isUnlimited(c.total)) return { key: 'claims', label: 'Group claims', value: 'Unlimited', detail: used + ' used this month', tappable: true };
  if (!c.total || c.total <= 0) return { key: 'claims', label: 'Group claims', value: 'Not on your plan', detail: 'Upgrade to claim Pi-matched groups', tappable: true };
  return {
    key: 'claims', label: 'Group claims', value: Math.min(used, c.total) + ' of ' + c.total,
    detail: used >= c.total ? 'All used this month. Upgrade for more.' : 'used this month', tappable: true,
  };
}

export function boostsRow(b: BoostUsage, opts?: { paidBoostsEnabled?: boolean }): UsageRow {
  const paidOn = opts?.paidBoostsEnabled ?? (typeof process !== 'undefined' && process?.env?.EXPO_PUBLIC_TOP_UPS_ENABLED === 'true');
  const left = Math.max(0, b.remaining | 0);
  if (isUnlimited(b.perMonth) || isUnlimited(b.remaining)) return { key: 'boosts', label: 'Free boosts', value: 'Unlimited', detail: 'this month', tappable: true };
  if ((!b.perMonth || b.perMonth <= 0) && left === 0) {
    if (!paidOn) return { key: 'boosts', label: 'Boosts', value: 'Off during beta', detail: 'Paid boosts are turned off during beta', tappable: false };
    return { key: 'boosts', label: 'Free boosts', value: 'None on your plan', detail: 'You can still buy a boost', tappable: true };
  }
  return { key: 'boosts', label: 'Free boosts', value: left + ' left', detail: b.perMonth > 0 ? 'of ' + b.perMonth + ' this month' : 'this month', tappable: true };
}

export function listingsRow(l: ListingUsage): UsageRow {
  const active = Math.max(0, l.active | 0);
  if (isUnlimited(l.limit)) return { key: 'listings', label: 'Active listings', value: active + ' active', detail: 'Unlimited on your plan', tappable: false };
  return { key: 'listings', label: 'Active listings', value: active + ' of ' + l.limit, detail: active >= l.limit ? 'At your plan limit' : 'active', tappable: false };
}

export function usageRows(u: PlanUsage): UsageRow[] {
  const rows: UsageRow[] = [];
  if (u.claims) rows.push(claimsRow(u.claims));
  if (u.boosts) rows.push(boostsRow(u.boosts));
  if (u.listings) rows.push(listingsRow(u.listings));
  return rows;
}

/** Reset line, only when a monthly row is shown. */
export function resetLine(u: PlanUsage, now: Date = new Date()): string | null {
  const monthly = [u.claims ? 'claims' : null, u.boosts ? 'free boosts' : null].filter(Boolean) as string[];
  if (!monthly.length) return null;
  const what = monthly.length === 2 ? 'Claims and free boosts reset' : (monthly[0] === 'claims' ? 'Claims reset' : 'Free boosts reset');
  return what + ' on ' + resetLabel(now) + '.';
}

/** Honest copy when the monthly claims are used up (there are no paid extra claims). */
export function claimsExhaustedText(total: number, now: Date = new Date()): string {
  return 'All ' + total + ' claims used this month. They reset on ' + resetLabel(now) + '. Upgrade for more.';
}

/** "3 / 5", "Unlimited" or "Not on your plan" for compact pills. */
export function claimsPill(used: number, total: number): string {
  if (isUnlimited(total)) return 'Unlimited';
  if (!total || total <= 0) return 'Not on your plan';
  return Math.min(used, total) + ' / ' + total;
}
