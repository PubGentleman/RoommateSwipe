/** CTO-245 Offer links: formatting helpers shared by admin, landing and Account. */
import { OFFER_PLAN_LABELS } from '../constants/offerLinksCopy';

export type DurUnit = 'day' | 'week' | 'month';

export function unitWord(unit: DurUnit | string, n: number): string {
  const u = unit === 'day' ? 'day' : unit === 'week' ? 'week' : 'month';
  return n === 1 ? u : u + 's';
}

/** "3 months", "1 week" */
export function durationText(n: number, unit: DurUnit | string): string {
  return `${n} ${unitWord(unit, n)}`;
}

/** "3 free months", "1 free month" */
export function freeDurationText(n: number, unit: DurUnit | string): string {
  return `${n} free ${unitWord(unit, n)}`;
}

export function planLabel(plan: string | undefined, kind: 'admin' | 'public' | 'short' = 'admin'): string {
  return (plan && OFFER_PLAN_LABELS[plan]?.[kind]) || plan || '';
}

/** "3 months of Renter Plus" */
export function givesText(n: number, unit: string, plan: string): string {
  return `${durationText(n, unit)} of ${planLabel(plan, 'admin')}`;
}

export function formatDate(iso: string | null | undefined, withYear = true): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'America/New_York' });
}

export type OfferStatus = 'active' | 'used_up' | 'expired' | 'off';

export function linkStatus(l: { is_active: boolean; expires_at?: string | null; max_uses?: number | null; current_uses?: number; state?: string }): OfferStatus {
  if (!l.is_active) return 'off';
  if (l.expires_at && new Date(l.expires_at).getTime() <= Date.now()) return 'expired';
  if (l.max_uses != null && (l.current_uses ?? 0) >= l.max_uses) return 'used_up';
  return 'active';
}

export function whoText(maxUses: number | null | undefined): string {
  if (maxUses == null) return 'Unlimited';
  if (maxUses === 1) return 'One person';
  return `Up to ${maxUses} people`;
}

export function usesText(used: number, max: number | null | undefined): string {
  return max == null ? `${used} used` : `${used} of ${max} used`;
}

export function shortCode(code: string): string {
  return code.length > 14 ? `${code.slice(0, 6)}…${code.slice(-4)}` : code;
}

export const ALIAS_INPUT_RE = /^[A-Za-z0-9][A-Za-z0-9-]{2,23}$/;

export function displayUrl(path: string): string {
  return 'rhomeapp.io' + path;
}
