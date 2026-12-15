/**
 * Data for the website sidebar (Dec 14 2026). Read-only; every source fails to null on its own so one broken read
 * never breaks the sidebar.
 */
import { supabase } from '../lib/supabase';
import { countActiveListings } from './listingService';
import { getHostConversations, getConversations } from './messageService';
import { loadHostAnalytics } from './hostAnalyticsService';
import { planIdForKey } from '../constants/planLimits';
import { PLANS } from '../supabase/functions/_shared/pricing.ts';
import { planKeyFor } from './hostPlanUsageService';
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

export async function loadHostWeek(user: any): Promise<HostWeekData> {
  if (!user?.id) return { activeListings: null, listingLimit: null, newApplications: null, unreadMessages: null, listingViews: null, viewsDays: null };
  const [active, apps, convs, analytics] = await Promise.all([
    orNull(countActiveListings(user.id)),
    orNull(interestCardsForHost(user.id).then((c) => countNewApplications(c as any[]))),
    orNull(getHostConversations(user.id).then((c) => sumUnread(c as any[]))),
    orNull(loadHostAnalytics(7)),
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

/** Renter unread: the same conversations the renter Messages page lists. */
export async function loadRenterUnread(userId: string): Promise<number | null> {
  return orNull(getConversations(userId).then((c) => sumUnread(c as any[])));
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
    const { data, error } = await supabase.auth.getUser();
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
