/**
 * Website sidebar "This week" box for hosts (Dec 14 2026). Pure mapping, unit tested in tests/webSidebar1214.test.ts.
 * Four numbers, no charts. A source that failed or is still loading is null; the box shows a dash for it, never a
 * made-up number, and never an error.
 */
import { rollup, type HostAnalyticsPayload } from './hostAnalyticsTiers';

export interface ThisWeekInput {
  activeListings: number | null;
  /** Plan listing limit; -1 = unlimited. */
  listingLimit: number | null;
  newApplications: number | null;
  unreadMessages: number | null;
  listingViews: number | null;
  /** Days the analytics window actually covered (server clamps Free to 7). */
  viewsDays?: number | null;
}

export interface ThisWeekStat {
  key: 'listings' | 'applications' | 'messages' | 'views';
  label: string;
  value: string;
  route: string;
}

/** Same rule as the Applications page: not accepted/declined and not replied to yet. */
export function isNewApplication(c: { status?: string | null; action?: string | null; responded_at?: string | null }): boolean {
  const a = c.status || c.action;
  if (a === 'accepted' || a === 'matched') return false;
  if (a === 'declined' || a === 'passed' || a === 'rejected') return false;
  return !c.responded_at;
}

export function countNewApplications(cards: readonly any[] | null | undefined): number {
  return (cards || []).filter((c) => isNewApplication(c || {})).length;
}

/** Listing views in the analytics window, from get_host_analytics. Prefers the Pro totals block, else sums listings. */
export function viewsFromAnalytics(p: HostAnalyticsPayload | null | undefined): number | null {
  if (!p) return null;
  if (p.pro?.totals && typeof p.pro.totals.views === 'number') return p.pro.totals.views;
  if (Array.isArray(p.listings)) return rollup(p.listings).views;
  return 0;
}

export function sumUnread(convs: readonly { unread?: number | null; unreadCount?: number | null }[] | null | undefined): number {
  return (convs || []).reduce((s, c) => s + (Number(c?.unread ?? c?.unreadCount) || 0), 0);
}

const fmt = (n: number | null) => (n == null || !Number.isFinite(n) ? '\u2013' : String(Math.max(0, Math.round(n))));

export function activeListingsValue(active: number | null, limit: number | null): string {
  if (active == null) return '–';
  if (limit == null || limit < 0) return String(active);
  return `${active} of ${limit}`;
}

export function thisWeekStats(i: ThisWeekInput): ThisWeekStat[] {
  const days = i.viewsDays && i.viewsDays > 0 ? i.viewsDays : 7;
  return [
    { key: 'listings', label: 'Active listings', value: activeListingsValue(i.activeListings, i.listingLimit), route: 'WebMyListings' },
    { key: 'applications', label: 'New applications', value: fmt(i.newApplications), route: 'WebApplications' },
    { key: 'messages', label: 'Unread messages', value: fmt(i.unreadMessages), route: 'WebMessages' },
    { key: 'views', label: days === 7 ? 'Listing views (7 days)' : `Listing views (${days} days)`, value: fmt(i.listingViews), route: 'WebHostAnalytics' },
  ];
}

/** Host plan badge for the account card. */
export function hostPlanBadge(plan: string | null | undefined): string {
  const p = String(plan || 'free').toLowerCase().replace(/^host_/, '');
  return p === 'starter' ? 'Starter' : p === 'pro' ? 'Pro' : p === 'business' ? 'Business' : 'Free';
}

/** Upgrade box: same rule as the old host sidebar (screens/web/host/_shell before Dec 14): Free and Starter hosts only, not Pro or Business. */
export function showHostUpgrade(plan: string | null | undefined): boolean {
  const b = hostPlanBadge(plan);
  return b === 'Free' || b === 'Starter';
}

/** Middle-truncate a long email so both the start and the domain stay visible. */
export function shortEmail(email: string | null | undefined, max = 26): string {
  const e = String(email || '');
  if (e.length <= max) return e;
  const at = e.lastIndexOf('@');
  if (at <= 0) return e.slice(0, max - 1) + '…';
  const domain = e.slice(at);
  const head = Math.max(3, max - domain.length - 1);
  if (domain.length > max - 4) return e.slice(0, max - 1) + '…';
  return e.slice(0, head) + '…' + domain;
}
