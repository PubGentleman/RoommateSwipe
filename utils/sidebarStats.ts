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

/* -------------------------------------------------------------------------------------------------------------
 * Renter "This week" box (Dec 15 2026, approved by Errol). Pure mapping + counting, unit tested in
 * tests/renterWeekSidebar1215.test.ts. Same rules as the host box: a source that failed or is still loading is null and
 * shows a dash, never a made-up number.
 */

export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export interface RenterWeekInput {
  newMatches: number | null;
  likedYou: number | null;
  unreadMessages: number | null;
  hostReplies: number | null;
}

export type RenterWeekKey = 'matches' | 'likedYou' | 'messages' | 'hostReplies';

export interface RenterWeekStat {
  key: RenterWeekKey;
  label: string;
  value: string;
  route: string;
  params?: Record<string, any>;
  /** Destination is locked for this plan (the count itself is always shown). */
  locked?: boolean;
}

export function weekAgoIso(now: number = Date.now()): string {
  return new Date(now - WEEK_MS).toISOString();
}

function withinWeek(iso: string | null | undefined, now: number): boolean {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  return Number.isFinite(t) && t >= now - WEEK_MS && t <= now + 60_000;
}

/**
 * New roommate matches in the last 7 days. A roommate match is match_type 'mutual' or 'super_interest' (a live-in host
 * who opted into a roommate profile matches the same way). 'cold' rows are renter -> host contact threads, not matches.
 */
export function countNewRoommateMatches(
  rows: readonly { match_type?: string | null; status?: string | null; created_at?: string | null; is_support_thread?: boolean | null }[] | null | undefined,
  now: number = Date.now(),
): number {
  return (rows || []).filter((m) => {
    if (!m || m.is_support_thread) return false;
    if (m.status && m.status !== 'matched') return false;
    const t = m.match_type || 'mutual';
    if (t !== 'mutual' && t !== 'super_interest') return false;
    return withinWeek(m.created_at, now);
  }).length;
}

/** Shared action filter for both THIS WEEK "People who liked you" and /WebWhoLikedMe. */
export const RECEIVED_INTEREST_ACTIONS = ['like', 'super_interest'] as const;

/** People who liked you: the same received cards the "Who liked you" page lists (likes and Super Interests sent to me). */
export function countLikedYou(rows: readonly { action?: string | null }[] | null | undefined): number {
  return (rows || []).filter((c) => c && (c.action === 'like' || c.action === 'super_interest')).length;
}

export interface SentInterestCard { id?: string; recipient_id?: string | null; listing_id?: string | null; status?: string | null; action?: string | null; responded_at?: string | null }
export interface InquiryThread { id: string; host_id?: string | null; listing_id?: string | null }
export interface HostThreadMessage { group_id: string; sender_id?: string | null; created_at?: string | null }
export interface ColdHostThread { id: string; hostId: string; listingId?: string | null }
export interface ThreadMessage { match_id: string; sender_id?: string | null; created_at?: string | null }
export interface ApartmentInquiryLike { id?: string; listing_id?: string | null; listingId?: string | null; host_id?: string | null; other_id?: string | null; otherId?: string | null; status?: string | null; replied_at?: string | null; repliedAt?: string | null; updated_at?: string | null; updatedAt?: string | null }

export interface HostReplySources {
  /** interest_cards I sent ("I'm Interested" on a listing writes one with listing_id). */
  sentCards?: readonly SentInterestCard[] | null;
  /** recipient ids (from sentCards) whose account is a host / agent / company. */
  hostRecipientIds?: readonly string[] | null;
  /** listing_inquiry groups I belong to (group inquiries to a listing). */
  inquiryThreads?: readonly InquiryThread[] | null;
  groupMessages?: readonly HostThreadMessage[] | null;
  /** 1:1 "Contact host" threads (matches.match_type = 'cold' with a listing). */
  coldThreads?: readonly ColdHostThread[] | null;
  coldMessages?: readonly ThreadMessage[] | null;
  /** Whole-apartment inquiries (list_my_apartment_inquiries, draft 161). */
  apartmentInquiries?: readonly ApartmentInquiryLike[] | null;
}

const CARD_REPLIED_STATUSES = new Set(['accepted', 'matched', 'passed', 'declined', 'rejected']);
const APT_REPLIED_STATUSES = new Set(['replied', 'tour_proposed', 'tour_scheduled', 'declined']);

/**
 * Host replies to my "I'm Interested" in the last 7 days, counted once per host + listing:
 *  - the host answered my interest card (responded_at, or accepted/passed) ;
 *  - the host wrote in the listing inquiry group thread;
 *  - the host wrote in the 1:1 contact thread for the listing;
 *  - a whole-apartment inquiry moved to replied / tour proposed / tour scheduled / declined by the host.
 */
export function countHostReplies(src: HostReplySources, now: number = Date.now()): number {
  const keys = new Set<string>();
  const hosts = new Set(src.hostRecipientIds || []);
  for (const c of src.sentCards || []) {
    if (!c) continue;
    const isListingInterest = !!c.listing_id || (!!c.recipient_id && hosts.has(c.recipient_id));
    if (!isListingInterest) continue;
    const st = String(c.status || c.action || '');
    const replied = !!c.responded_at || CARD_REPLIED_STATUSES.has(st);
    if (replied && (!c.responded_at || withinWeek(c.responded_at, now))) keys.add(`h:${c.recipient_id || ''}|l:${c.listing_id || ''}`);
  }
  const threads = new Map((src.inquiryThreads || []).map((g) => [g.id, g]));
  for (const m of src.groupMessages || []) {
    const g = m && threads.get(m.group_id);
    if (!g || !g.host_id || m.sender_id !== g.host_id) continue;
    if (withinWeek(m.created_at, now)) keys.add(`h:${g.host_id}|l:${g.listing_id || ''}`);
  }
  const cold = new Map((src.coldThreads || []).map((t) => [t.id, t]));
  for (const m of src.coldMessages || []) {
    const t = m && cold.get(m.match_id);
    if (!t || m.sender_id !== t.hostId) continue;
    if (withinWeek(m.created_at, now)) keys.add(`h:${t.hostId}|l:${t.listingId || ''}`);
  }
  for (const a of src.apartmentInquiries || []) {
    if (!a) continue;
    const repliedAt = a.replied_at ?? a.repliedAt ?? null;
    const status = String(a.status || '');
    const replied = !!repliedAt || APT_REPLIED_STATUSES.has(status);
    if (!replied) continue;
    const when = repliedAt ?? a.updated_at ?? a.updatedAt ?? null;
    if (!withinWeek(when, now)) continue;
    const host = a.host_id ?? a.other_id ?? a.otherId ?? '';
    const listing = a.listing_id ?? a.listingId ?? '';
    keys.add(`h:${host}|l:${listing}`);
  }
  return keys.size;
}

/**
 * "See who liked you" is Elite-only once the renter paywall is on. The count is shown to everyone; only the destination
 * (names) is gated, and that gating lives on the Who liked you page itself.
 */
export function likedYouLocked(access: { gated?: boolean; tier?: string | null } | null | undefined): boolean {
  if (!access || access.gated !== true) return false;
  return String(access.tier || 'free').toLowerCase() !== 'elite';
}

export function renterThisWeekStats(i: RenterWeekInput, opts: { likedYouLocked?: boolean } = {}): RenterWeekStat[] {
  return [
    { key: 'matches', label: 'New matches', value: fmt(i.newMatches), route: 'WebMatchesList' },
    { key: 'likedYou', label: 'People who liked you', value: fmt(i.likedYou), route: 'WebWhoLikedMe', locked: !!opts.likedYouLocked },
    { key: 'messages', label: 'Unread messages', value: fmt(i.unreadMessages), route: 'WebMessages' },
    { key: 'hostReplies', label: "Host replies to I'm Interested", value: fmt(i.hostReplies), route: 'WebMessages' },
  ];
}
