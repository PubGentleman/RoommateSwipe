/**
 * Data for the website sidebar (Dec 14 2026). Read-only; every source fails to null on its own so one broken read
 * never breaks the sidebar.
 */
import { supabase } from '../lib/supabase';
import { getAuthUser } from '../lib/authUser';
import { countActiveListings } from './listingService';
import { getHostConversations, getConversations, getGroupConversations } from './messageService';
import { loadHostAnalytics } from './hostAnalyticsService';
import { planIdForKey } from '../constants/planLimits';
import { PLANS } from '../supabase/functions/_shared/pricing.ts';
import { planKeyFor } from './hostPlanUsageService';
import { getRenterAccess } from './renterPaywallService';
import { canUseEliteExtra } from '../supabase/functions/_shared/renterPaywall.ts';
import { RENTER_PAYWALL_ENABLED } from '../constants/renterPaywall';
import { countNewApplications, sumUnread, viewsFromAnalytics } from '../utils/sidebarStats';

export interface HostWeekData {
  activeListings: number | null;
  listingLimit: number | null;
  newApplications: number | null;
  unreadMessages: number | null;
  listingViews: number | null;
  viewsDays: number | null;
}

async function orNull<T>(p: Promise<T>): Promise<T | null> {
  try { return await p; } catch { return null; }
}

export function hostListingLimit(user: any): number | null {
  try {
    const { planKey, hostType } = planKeyFor(user);
    const plan = PLANS[planIdForKey(planKey, hostType)];
    return plan ? plan.listings : null;
  } catch { return null; }
}

export function canLoadHostAnalytics(user: any): boolean {
  if (!user?.id) return false;
  const role = String(user.role || '');
  const hostType = String(user.hostType || user.host_type || '');
  const hasServerHostRole = role === 'host' || role === 'agent' || role === 'company';
  if (!hasServerHostRole) return false;
  if (hostType === 'agent' || hostType === 'company' || role === 'agent' || role === 'company') return true;
  return user.activeMode !== 'renter';
}

export async function loadHostWeek(user: any): Promise<HostWeekData> {
  if (!user?.id) return { activeListings: null, listingLimit: null, newApplications: null, unreadMessages: null, listingViews: null, viewsDays: null };
  const allowAnalytics = canLoadHostAnalytics(user);
  const [active, apps, convs, analytics] = await Promise.all([
    orNull(countActiveListings(user.id)),
    orNull(interestCardsForHost(user.id).then((c) => countNewApplications(c as any[]))),
    // fixes-1215b: host unread = listing-inquiry group threads + 1:1 "Contact host" threads (matches).
    orNull(unreadAcrossInbox(user.id, true)),
    allowAnalytics ? orNull(loadHostAnalytics(7)) : Promise.resolve(null),
  ]);
  return {
    activeListings: active,
    listingLimit: hostListingLimit(user),
    newApplications: apps,
    unreadMessages: convs,
    listingViews: viewsFromAnalytics(analytics),
    viewsDays: analytics?.days ?? null,
  };
}

/** Same query as getInterestCardsForHost (services/discoverService), without importing that heavy module. */
async function interestCardsForHost(userId: string): Promise<any[]> {
  const { data, error } = await supabase
    .from('interest_cards')
    .select('*')
    .eq('recipient_id', userId)
    .in('action', ['like', 'super_interest']);
  if (error) throw error;
  return data || [];
}

/**
 * qa12: unread MESSAGES across the same conversations the Messages page lists (1:1 threads + roommate group chats).
 * Before, group chats were left out. The badge counts unread messages (not unread threads), same as "Unread messages".
 */
async function unreadAcrossInbox(userId: string, host: boolean): Promise<number> {
  const [direct, groups, hostGroups] = await Promise.all([
    getConversations(userId),
    getGroupConversations(userId).catch(() => [] as any[]),
    host ? getHostConversations(userId).catch(() => [] as any[]) : Promise.resolve([] as any[]),
  ]);
  return sumUnread(direct as any[]) + sumUnread(groups as any[]) + sumUnread(hostGroups as any[]);
}

/** Host unread: the same conversations the host Messages page lists (independent of analytics). */
export async function loadHostUnread(userId: string): Promise<number | null> {
  return orNull(unreadAcrossInbox(userId, true));
}

/** Renter unread: the same conversations the renter Messages page lists. */
export async function loadRenterUnread(userId: string): Promise<number | null> {
  return orNull(unreadAcrossInbox(userId, false));
}

/** Every listing this host ever created (any status), for "Publish your first listing". */
export async function countAllListings(hostId: string): Promise<number | null> {
  if (!hostId) return null;
  try {
    const { count, error } = await supabase.from('listings').select('id', { count: 'exact', head: true }).eq('host_id', hostId);
    if (error) return null;
    return count ?? 0;
  } catch { return null; }
}

/** Fresh email-verified state from the auth server (the cached user can default emailVerified to true). */
export async function fetchEmailVerified(): Promise<boolean | null> {
  try {
    const { data, error } = await getAuthUser();
    if (error || !data?.user) return null;
    return !!data.user.email_confirmed_at;
  } catch { return null; }
}

/**
 * Last "This week" values per host, kept across sidebar remounts (each web page mounts its own sidebar),
 * so navigation doesn't flash the loading placeholder or dashes. Memory only.
 */
const hostWeekCache = new Map<string, HostWeekData>();
export function peekHostWeekCache(userId: string | undefined | null): HostWeekData | null {
  return (userId && hostWeekCache.get(userId)) || null;
}
export function rememberHostWeek(userId: string | undefined | null, data: HostWeekData): void {
  if (userId) hostWeekCache.set(userId, data);
}

/** Drop cached sidebar "This week" values (called on sign-out so the next account never sees them). */
export function clearSidebarWeekCaches(): void {
  hostWeekCache.clear();
  renterWeekCache.clear();
}


/** Immediately update cached active listings count in host sidebar cache (keeps sidebar in sync with My Listings & Dashboard). */
export function applyActiveListingsToSidebarCache(userId: string | undefined | null, nextActive: number): void {
  if (!userId) return;
  const safe = Math.max(0, Math.round(Number(nextActive) || 0));
  const h = hostWeekCache.get(userId);
  if (h) hostWeekCache.set(userId, { ...h, activeListings: safe });
}

/** Immediately update cached unread count across host & renter sidebar caches (before server refetch settles). */
export function applyUnreadToSidebarCache(userId: string | undefined | null, nextUnread: number): void {
  if (!userId) return;
  const safe = Math.max(0, Math.round(Number(nextUnread) || 0));
  const h = hostWeekCache.get(userId);
  if (h) hostWeekCache.set(userId, { ...h, unreadMessages: safe });
  const r = renterWeekCache.get(userId);
  if (r) renterWeekCache.set(userId, { ...r, unreadMessages: safe });
}

/** Decrement cached unread count immediately (e.g. right after PATCH messages 204 clears a thread). */
export function decrementSidebarUnreadCache(userId: string | undefined | null, delta: number): number | null {
  if (!userId || !(delta > 0)) return null;
  const h = hostWeekCache.get(userId);
  const r = renterWeekCache.get(userId);
  let nextVal: number | null = null;
  if (h && typeof h.unreadMessages === 'number') {
    nextVal = Math.max(0, h.unreadMessages - delta);
    hostWeekCache.set(userId, { ...h, unreadMessages: nextVal });
  }
  if (r && typeof r.unreadMessages === 'number') {
    nextVal = Math.max(0, r.unreadMessages - delta);
    renterWeekCache.set(userId, { ...r, unreadMessages: nextVal });
  }
  return nextVal;
}

/* -------------------------------------------------------------------------------------------------------------
 * Renter "This week" (Dec 15 2026). Read-only, RLS-safe reads of rows the renter can already see:
 *  - matches the renter is part of (policy "Users can view own matches")
 *  - interest_cards sent to / by the renter (policy "Users can view received interest cards": sender or recipient)
 *  - listing_inquiry groups the renter belongs to + their group_messages (members only)
 *  - messages in the renter's own 1:1 threads
 *  - list_my_apartment_inquiries() (draft 161; missing RPC = no whole-apartment inquiries)
 * Each source fails on its own; a stat is null only when every source it needs failed.
 */
import {
  countHostReplies, countLikedYou, countNewRoommateMatches, weekAgoIso, RECEIVED_INTEREST_ACTIONS,
  type ApartmentInquiryLike, type ColdHostThread, type HostThreadMessage, type InquiryThread, type SentInterestCard, type ThreadMessage,
} from '../utils/sidebarStats';

export interface RenterWeekData {
  newMatches: number | null;
  likedYou: number | null;
  unreadMessages: number | null;
  hostReplies: number | null;
}

const HOST_ROLES = new Set(['host', 'agent', 'company']);

async function renterNewMatches(userId: string): Promise<number> {
  const { data, error } = await supabase
    .from('matches')
    .select('id, match_type, status, created_at, is_support_thread')
    .eq('status', 'matched')
    .or(`user_id_1.eq.${userId},user_id_2.eq.${userId}`)
    .gte('created_at', weekAgoIso())
    .limit(500);
  if (error) throw error;
  return countNewRoommateMatches(data as any[]);
}

async function renterLikedYou(userId: string): Promise<number> {
  const [cardsRes, matchesRes] = await Promise.all([
    supabase
      .from('interest_cards')
      .select('id, action, sender_id')
      .eq('recipient_id', userId)
      .in('action', [...RECEIVED_INTEREST_ACTIONS])
      .limit(1000),
    supabase
      .from('matches')
      .select('user_id_1, user_id_2')
      .or(`user_id_1.eq.${userId},user_id_2.eq.${userId}`)
      .eq('status', 'matched')
      .limit(500),
  ]);
  if (cardsRes.error) throw cardsRes.error;
  const matchedIds = new Set<string>();
  for (const m of (matchesRes.data || []) as any[]) {
    if (m.user_id_1 === userId && m.user_id_2) matchedIds.add(String(m.user_id_2));
    else if (m.user_id_2 === userId && m.user_id_1) matchedIds.add(String(m.user_id_1));
  }
  const unmatched = ((cardsRes.data || []) as any[]).filter((c) => !c.sender_id || !matchedIds.has(String(c.sender_id)));
  return countLikedYou(unmatched);
}

async function hostRepliesFromCards(userId: string): Promise<{ sentCards: SentInterestCard[]; hostRecipientIds: string[] }> {
  const { data, error } = await supabase
    .from('interest_cards')
    .select('id, recipient_id, listing_id, status, action, responded_at')
    .eq('sender_id', userId)
    .in('action', ['like', 'super_interest'])
    .limit(500);
  if (error) throw error;
  const sentCards = (data || []) as SentInterestCard[];
  // Cards without a listing may still be "I'm Interested" to a host; check the recipient's role (public column).
  const ids = Array.from(new Set(sentCards.filter((c) => !c.listing_id && c.recipient_id).map((c) => c.recipient_id as string)));
  let hostRecipientIds: string[] = [];
  if (ids.length) {
    const { data: users } = await supabase.from('users').select('id, role').in('id', ids);
    hostRecipientIds = (users || []).filter((u: any) => HOST_ROLES.has(String(u.role))).map((u: any) => u.id);
  }
  return { sentCards, hostRecipientIds };
}

async function hostRepliesFromInquiryGroups(userId: string): Promise<{ inquiryThreads: InquiryThread[]; groupMessages: HostThreadMessage[] }> {
  const { data: memberships, error: mErr } = await supabase
    .from('group_members')
    .select('group_id')
    .eq('user_id', userId)
    .limit(200);
  if (mErr) throw mErr;
  const ids = (memberships || []).map((m: any) => m.group_id).filter(Boolean);
  if (!ids.length) return { inquiryThreads: [], groupMessages: [] };
  const { data: groups, error: gErr } = await supabase
    .from('groups')
    .select('id, host_id, listing_id')
    .in('id', ids)
    .eq('type', 'listing_inquiry');
  if (gErr) throw gErr;
  const inquiryThreads = ((groups || []) as any[]).filter((g) => g.host_id && g.host_id !== userId) as InquiryThread[];
  if (!inquiryThreads.length) return { inquiryThreads: [], groupMessages: [] };
  const { data: msgs, error: msgErr } = await supabase
    .from('group_messages')
    .select('group_id, sender_id, created_at')
    .in('group_id', inquiryThreads.map((g) => g.id))
    .gte('created_at', weekAgoIso())
    .limit(2000);
  if (msgErr) throw msgErr;
  return { inquiryThreads, groupMessages: (msgs || []) as HostThreadMessage[] };
}

async function hostRepliesFromColdThreads(userId: string): Promise<{ coldThreads: ColdHostThread[]; coldMessages: ThreadMessage[] }> {
  const { data, error } = await supabase
    .from('matches')
    .select('id, user_id_1, user_id_2, listing_id')
    .eq('match_type', 'cold')
    .not('listing_id', 'is', null)
    .or(`user_id_1.eq.${userId},user_id_2.eq.${userId}`)
    .limit(200);
  if (error) throw error;
  const coldThreads: ColdHostThread[] = ((data || []) as any[]).map((m) => ({
    id: m.id, hostId: m.user_id_1 === userId ? m.user_id_2 : m.user_id_1, listingId: m.listing_id,
  }));
  if (!coldThreads.length) return { coldThreads, coldMessages: [] };
  const { data: msgs, error: msgErr } = await supabase
    .from('messages')
    .select('match_id, sender_id, created_at')
    .in('match_id', coldThreads.map((t) => t.id))
    .gte('created_at', weekAgoIso())
    .limit(2000);
  if (msgErr) throw msgErr;
  return { coldThreads, coldMessages: (msgs || []) as ThreadMessage[] };
}

async function hostRepliesFromApartmentInquiries(): Promise<ApartmentInquiryLike[]> {
  const { data, error } = await supabase.rpc('list_my_apartment_inquiries');
  if (error) {
    if ((error as any).code === 'PGRST202' || (error as any).code === '42883') return [];
    throw error;
  }
  return (Array.isArray(data) ? data : []) as ApartmentInquiryLike[];
}

export async function renterHostReplies(userId: string): Promise<number | null> {
  const [cards, groups, cold, apt] = await Promise.all([
    orNull(hostRepliesFromCards(userId)),
    orNull(hostRepliesFromInquiryGroups(userId)),
    orNull(hostRepliesFromColdThreads(userId)),
    orNull(hostRepliesFromApartmentInquiries()),
  ]);
  if (!cards && !groups && !cold && !apt) return null;
  return countHostReplies({
    sentCards: cards?.sentCards ?? [],
    hostRecipientIds: cards?.hostRecipientIds ?? [],
    inquiryThreads: groups?.inquiryThreads ?? [],
    groupMessages: groups?.groupMessages ?? [],
    coldThreads: cold?.coldThreads ?? [],
    coldMessages: cold?.coldMessages ?? [],
    apartmentInquiries: apt ?? [],
  });
}

export async function loadRenterWeek(userId: string): Promise<RenterWeekData> {
  if (!userId) return { newMatches: null, likedYou: null, unreadMessages: null, hostReplies: null };
  const [newMatches, likedYou, unreadMessages, hostReplies] = await Promise.all([
    orNull(renterNewMatches(userId)),
    orNull(renterLikedYou(userId)),
    loadRenterUnread(userId),
    orNull(renterHostReplies(userId)),
  ]);
  return { newMatches, likedYou, unreadMessages, hostReplies };
}

/** Same no-flash cache as the host box, per renter. Memory only. */
const renterWeekCache = new Map<string, RenterWeekData>();
export function peekRenterWeekCache(userId: string | undefined | null): RenterWeekData | null {
  return (userId && renterWeekCache.get(userId)) || null;
}
export function rememberRenterWeek(userId: string | undefined | null, data: RenterWeekData): void {
  if (userId) renterWeekCache.set(userId, data);
}

/**
 * Liked-you gating hook. The renter paywall lives on branch renter-plans-1214/1215 (services/renterPaywallService
 * getRenterAccess -> my_renter_access). Until that is merged this branch has no paywall, so nothing is locked. Once merged,
 * point this at getRenterAccess(userId); the count stays visible either way, only the destination page gates names.
 */
export async function loadLikedYouLocked(userId: string | undefined | null): Promise<boolean> {
  // Now wired to renter plans: locked only when the paywall is ON and this renter's plan lacks "see who liked you" (Elite).
  // While RENTER_PAYWALL_ENABLED is OFF, getRenterAccess returns NOT_GATED, so nothing is locked.
  if (!userId || !RENTER_PAYWALL_ENABLED) return false;
  try {
    const access = await getRenterAccess(userId);
    return !canUseEliteExtra(access, 'see_who_liked');
  } catch {
    return false;
  }
}
