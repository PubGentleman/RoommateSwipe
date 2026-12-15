/**
 * Host analytics tiers (individual hosts). Pure helpers shared by the phone and web screens.
 * The server (get_host_analytics, draft 183) is the source of truth for tier and window;
 * these helpers only mirror it for labels, locked prompts and formatting.
 */
export type AnalyticsTier = 'free' | 'starter' | 'pro' | 'business';
export type AnalyticsFeature = 'daily' | 'weekly_email' | 'trends' | 'compare' | 'response' | 'funnel' | 'revenue' | 'csv' | 'rollup' | 'history';

export interface DailyPoint { day: string; views: number; saves: number; inquiries: number }
export interface ListingStats { id: string; title: string; status: string; views: number; saves: number; inquiries: number; matches?: number; daily?: DailyPoint[] }
export interface Counts { views: number; saves: number; inquiries: number; matches: number }
export interface ProBlock {
  totals: Counts; previous: Counts;
  funnel: { viewers: number; savers: number; inquirers: number; matched: number };
  response: { inquiries: number; answered: number; median_hours?: number; within_24h: number };
  revenue: { rented_listings: number; monthly_rent: number; rented_in_window: number };
  compare: { id: string; peers: number; peer_median_views?: number; peer_median_saves?: number; peer_median_inquiries?: number }[];
}
export interface HostAnalyticsPayload {
  tier: AnalyticsTier; days: number; max_days: number; from: string; to: string; events_since?: string;
  features: Partial<Record<AnalyticsFeature, boolean>>; listings?: ListingStats[]; pro?: ProBlock;
}

export const TIER_LABEL: Record<AnalyticsTier, string> = { free: 'Host Free', starter: 'Host Starter', pro: 'Host Pro', business: 'Host Business' };
export const RANGES = [7, 30, 90] as const;

const MIN_TIER: Record<AnalyticsFeature, AnalyticsTier> = {
  history: 'starter', daily: 'starter', weekly_email: 'starter',
  trends: 'pro', compare: 'pro', response: 'pro', funnel: 'pro', revenue: 'pro', csv: 'pro', rollup: 'pro',
};
const RANK: Record<AnalyticsTier, number> = { free: 0, starter: 1, pro: 2, business: 3 };

/** Tier for the tiered screen, or null when the user keeps the existing agent/company analytics. */
export function clientAnalyticsTier(user: { hostType?: string | null; hostSubscription?: { plan?: string | null } | null } | null | undefined): AnalyticsTier | null {
  if (!user) return null;
  if (user.hostType === 'agent' || user.hostType === 'company') return null;
  const plan = String(user.hostSubscription?.plan || 'free').replace(/^host_/, '');
  return plan === 'starter' || plan === 'pro' || plan === 'business' ? plan : 'free';
}

export function requiredTier(f: AnalyticsFeature): AnalyticsTier { return MIN_TIER[f]; }
export function hasFeature(tier: AnalyticsTier, f: AnalyticsFeature): boolean { return RANK[tier] >= RANK[MIN_TIER[f]]; }
export function maxDaysFor(tier: AnalyticsTier): number { return tier === 'free' ? 7 : 90; }
export function clampDays(tier: AnalyticsTier, days: number): number { return Math.max(1, Math.min(Math.floor(days) || 7, maxDaysFor(tier))); }

const FEATURE_NAME: Record<AnalyticsFeature, string> = {
  history: '30 and 90 day history', daily: 'Daily chart per listing', weekly_email: 'Weekly email summary',
  trends: 'Trends', compare: 'Similar-listing comparison', response: 'Response-time insights', funnel: 'View to match funnel',
  revenue: 'Revenue', csv: 'CSV export', rollup: 'All-listings rollup',
};

/**
 * Locked-feature prompt. Same copy on every platform and deliberately free of links, prices or
 * mentions of buying anywhere else (App Store guideline 3.1.1); the CTA opens the in-app plans screen.
 */
export function lockedPrompt(f: AnalyticsFeature): { title: string; body: string; cta: string } {
  const need = TIER_LABEL[MIN_TIER[f]];
  return { title: FEATURE_NAME[f], body: 'Included with ' + need + ' and above.', cta: 'See plans' };
}

/** Percent change; null when there is no previous data (we never invent a baseline). */
export function pctChange(cur: number, prev: number): number | null {
  if (!prev) return null;
  return Math.round(((cur - prev) / prev) * 100);
}

export function fmtDay(iso: string): string {
  const d = new Date(iso.length <= 10 ? iso + 'T12:00:00Z' : iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });
}

/** Honest note when the window starts before tracking began. */
export function collectingNote(p: Pick<HostAnalyticsPayload, 'events_since' | 'from'>): string | null {
  if (!p.events_since) return 'Collecting data. Numbers appear as renters view, save and contact your listings.';
  const since = p.events_since.slice(0, 10);
  if (since <= p.from) return null;
  return 'Collecting data since ' + fmtDay(p.events_since) + '. Earlier days have no data yet.';
}

export function rollup(ls: ListingStats[]): Counts {
  return ls.reduce((a, l) => ({ views: a.views + l.views, saves: a.saves + l.saves, inquiries: a.inquiries + l.inquiries, matches: a.matches + (l.matches || 0) }), { views: 0, saves: 0, inquiries: 0, matches: 0 });
}

export function rate(n: number, d: number): string { return d ? Math.round((n / d) * 100) + '%' : '-'; }
export function fmtHours(h?: number | null): string {
  if (h == null) return 'No replies yet';
  if (h < 1) return Math.max(1, Math.round(h * 60)) + ' min';
  if (h < 48) return (Math.round(h * 10) / 10) + ' h';
  return Math.round(h / 24) + ' days';
}
export function fmtMoney(n: number): string { return '$' + Math.round(n).toLocaleString('en-US'); }

function csvCell(v: unknown): string {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
/** CSV of the per-listing numbers exactly as returned by the server. No renter-level data. */
export function toCsv(p: HostAnalyticsPayload): string {
  const head = ['listing', 'status', 'from', 'to', 'views', 'saves', 'inquiries', 'matches', 'save_rate', 'inquiry_rate'];
  const rows = (p.listings || []).map((l) => [l.title, l.status, p.from, p.to, l.views, l.saves, l.inquiries, l.matches ?? '', rate(l.saves, l.views), rate(l.inquiries, l.views)]);
  return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\n') + '\n';
}

/** Subtitle for the Analytics row on the Dashboard usage card: what the host's plan includes. */
export function analyticsRowDetail(user: any): string {
  const t = clientAnalyticsTier(user);
  if (!t) return 'Your listing performance';
  if (t === 'free') return TIER_LABEL[t] + ': last 7 days';
  if (t === 'starter') return TIER_LABEL[t] + ': up to 90 days, daily chart';
  return TIER_LABEL[t] + ': trends, funnel, export';
}
