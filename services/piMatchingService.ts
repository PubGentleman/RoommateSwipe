import { supabase } from '../lib/supabase';
import { getCompanyPiMonthlyLimit, AGENT_PLAN_LIMITS, PLAN_LIMITS } from '../constants/planLimits';
import { RENTER_PLAN_LIMITS, isRenterBillingOff } from '../constants/renterPlanLimits';
import { RENTER_PI_PLUS_UNBILLED_PER_DAY } from '../supabase/functions/_shared/pricing.ts';
import type { HostPlan } from '../constants/planLimits';
import type { RenterPlan } from '../constants/renterPlanLimits';
import { shouldLoadMockData } from '../utils/dataUtils';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  PiMatchInsight,
  PiDeckRanking,
  PiHostRecommendation,
  PiFeature,
  PiParsedPreferences,
} from '../types/models';
import { isRenterFeatureLocked } from './renterPaywallService';
import { humanizePiInsight, hasPiRefToken } from '../utils/piRefTokens';
import { displayNameOf } from '../utils/displayName';

const DECK_SWIPED_INVALIDATION_RATIO = 0.5;

function isExpired(expiresAt: string): boolean {
  return new Date(expiresAt) <= new Date();
}

/**
 * Pi copy can echo the model's per-request refs ("[c2]"). Swap them for the peer's display name the viewer already sees.
 * The name lookup only runs when a token is actually present, and only reads public display_name columns.
 */
async function cleanInsightRefs<T extends PiMatchInsight | null>(insight: T, targetUserId: string): Promise<T> {
  if (!insight) return insight;
  const texts: string[] = [
    typeof insight.summary === 'string' ? insight.summary : '',
    ...(Array.isArray(insight.highlights) ? insight.highlights.filter((h) => typeof h === 'string') : []),
    ...(Array.isArray(insight.warnings) ? insight.warnings.filter((w) => typeof w === 'string') : []),
  ];
  if (!texts.some((t) => hasPiRefToken(t))) return insight;
  let peerName: string | null = null;
  try {
    const { data } = await supabase.from('users').select('display_name, first_name, host_type, company_name').eq('id', targetUserId).maybeSingle();
    peerName = data ? displayNameOf(data as any, '') || null : null;
  } catch {
    peerName = null;
  }
  return humanizePiInsight(insight as any, peerName) as T;
}

export async function getCachedOrGenerateInsight(
  userId: string,
  targetUserId: string,
  matchScore?: number
): Promise<PiMatchInsight | null> {
  try {
    if (!userId) return null;
    if (await isRenterFeatureLocked(userId, 'pi')) return null;   // paid renter plans: the screen shows the lock (no call, no charge)

    const { data: cached } = await supabase
      .from('pi_match_insights')
      .select('*')
      .eq('user_id', userId)
      .eq('target_user_id', targetUserId)
      .single();

    if (cached && !isExpired(cached.expires_at)) {
      return cleanInsightRefs(cached as PiMatchInsight, targetUserId);
    }

    const quotaOk = await checkAIQuota(userId, 'match_insight');
    if (!quotaOk) return cleanInsightRefs(cached as PiMatchInsight | null, targetUserId);

    const { data, error } = await withTimeout(
    supabase.functions.invoke('pi-match-insight', {
      body: { user_id: userId, target_user_id: targetUserId, match_score: matchScore },
    }),
    30000,
    'pi-match-insight'
  );

    if (error || !data) return cleanInsightRefs(cached as PiMatchInsight | null, targetUserId);
    logAIUsage(userId, 'match_insight', 0, data.model_used).catch(createErrorHandler('piMatchingService', 'logAIUsage'));
    return cleanInsightRefs(data as PiMatchInsight, targetUserId);
  } catch {
    return null;
  }
}

export async function getCachedInsight(
  userId: string,
  targetUserId: string
): Promise<PiMatchInsight | null> {
  try {
    if (!userId) return null;

    const { data } = await supabase
      .from('pi_match_insights')
      .select('*')
      .eq('user_id', userId)
      .eq('target_user_id', targetUserId)
      .single();

    if (data && !isExpired(data.expires_at)) {
      return cleanInsightRefs(data as PiMatchInsight, targetUserId);
    }
    return null;
  } catch {
    return null;
  }
}

export async function generateDeckReranking(
  userId: string,
  candidateIds: string[]
): Promise<PiDeckRanking | null> {
  try {
    if (!userId) return null;
    if (await isRenterFeatureLocked(userId, 'pi')) return null;   // paid renter plans: the screen shows the lock (no call, no charge)

    const quotaOk = await checkAIQuota(userId, 'deck_rerank');
    if (!quotaOk) return null;

    const { data, error } = await withTimeout(
    supabase.functions.invoke('pi-rerank-deck', {
      body: { user_id: userId, candidate_ids: candidateIds.slice(0, 30) },
    }),
    30000,
    'pi-rerank-deck'
  );

    if (error || !data) return null;
    logAIUsage(userId, 'deck_rerank', 0, data.model_used).catch(createErrorHandler('piMatchingService', 'logAIUsage'));
    return data as PiDeckRanking;
  } catch {
    return null;
  }
}

export async function getCachedDeckRanking(userId: string): Promise<PiDeckRanking | null> {
  try {
    if (!userId) return null;

    const { data } = await supabase
      .from('pi_deck_rankings')
      .select('*')
      .eq('user_id', userId)
      .order('generated_at', { ascending: false })
      .limit(1)
      .single();

    if (!data) return null;
    if (isExpired(data.expires_at)) return null;

    const rankedIds = data.ranked_user_ids as string[];
    const swipedRatio = data.swiped_count / Math.max(rankedIds.length, 1);
    if (swipedRatio >= DECK_SWIPED_INVALIDATION_RATIO) return null;

    return data as PiDeckRanking;
  } catch {
    return null;
  }
}

export async function incrementDeckSwipedCount(rankingId: string): Promise<void> {
  try {
    const { data } = await supabase
      .from('pi_deck_rankings')
      .select('swiped_count')
      .eq('id', rankingId)
      .single();

    if (data) {
      await supabase
        .from('pi_deck_rankings')
        .update({ swiped_count: (data.swiped_count || 0) + 1 })
        .eq('id', rankingId);
    }
  } catch {
  }
}

export async function parseIdealRoommateText(
  userId: string,
  text: string
): Promise<PiParsedPreferences | null> {
  try {
    if (!userId) return null;
    if (await isRenterFeatureLocked(userId, 'pi')) return null;   // paid renter plans: the screen shows the lock (no call, no charge)
    if (!text || text.trim().length < 20) return null;

    const quotaOk = await checkAIQuota(userId, 'parse_preferences');
    if (!quotaOk) return null;

    const { data, error } = await withTimeout(
    supabase.functions.invoke('pi-parse-preferences', {
      body: { user_id: userId, text: text.trim().slice(0, 500) },
    }),
    30000,
    'pi-parse-preferences'
  );

    if (error || !data) return null;
    logAIUsage(userId, 'parse_preferences').catch(createErrorHandler('piMatchingService', 'logAIUsage'));
    return data as PiParsedPreferences;
  } catch {
    return null;
  }
}

export async function getHostRecommendations(
  userId: string,
  listingId: string
): Promise<PiHostRecommendation | null> {
  try {
    if (!userId) return null;

    if (shouldLoadMockData()) {
      const { StorageService } = await import('../utils/storage');
      const { calculateRenterRelevance, mapToAgentRenter } = await import('./agentMatchmakerService');
      const allUsers = await StorageService.getUsers();
      const { acceptsAgentOffers } = await import('../utils/agentOffers');
      const renters = allUsers.filter(u => u.role === 'renter' && u.id !== userId && acceptsAgentOffers((u as any).acceptAgentOffers ?? (u as any).accept_agent_offers));
      const listings = await StorageService.getProperties();
      const listing = listings.find(l => l.id === listingId) || listings[0];
      const listingIsRoom = listing && (listing.roomType !== 'entire' && listing.listing_type !== 'entire_apartment');
      const scored = renters.map(r => {
        const profile = r.profileData || {};
        const mapped = mapToAgentRenter(
          { id: r.id, full_name: r.name, city: r.profileData?.city, neighborhood: profile.neighborhood, last_active_at: r.lastActive || new Date().toISOString(), accept_agent_offers: acceptsAgentOffers((r as any).acceptAgentOffers ?? (r as any).accept_agent_offers), avatar_url: r.profilePicture, commute_address: (r as any).commute_address },
          { bio: profile.bio, budget_max: profile.budget, budget_per_person_max: profile.budget, move_in_date: profile.moveInDate || profile.preferences?.moveInDate, preferred_neighborhoods: profile.preferredNeighborhoods || (profile.neighborhood ? [profile.neighborhood] : []), room_type: r.lookingFor || profile.lookingFor, neighborhood: profile.neighborhood, cleanliness: typeof profile.preferences?.cleanliness === 'string' ? (profile.preferences.cleanliness === 'very_tidy' ? 9 : profile.preferences.cleanliness === 'moderately_tidy' ? 7 : 5) : profile.preferences?.cleanliness, sleep_schedule: profile.preferences?.sleepSchedule, smoking: profile.preferences?.smoking, guest_policy: profile.preferences?.guestPolicy, work_location: profile.preferences?.workLocation, commute_address: (r as any).commute_address, interests: profile.interests, photos: r.photos }
        );
        const score = listing ? calculateRenterRelevance(mapped, listing) : 50;
        const reasons: string[] = [];
        const perPersonRent = listingIsRoom ? (listing?.price ?? 0) / ((listing?.bedrooms ?? 1) || 1) : (listing?.price ?? 0);
        if ((mapped.budgetMax ?? 0) >= perPersonRent) reasons.push('Strong budget fit');
        if (mapped.preferred_neighborhoods?.includes(listing?.neighborhood ?? '')) reasons.push('preferred neighborhood');
        if (mapped.commuteAddress) reasons.push(`commutes to ${mapped.commuteAddress}`);
        else if (mapped.workLocation === 'wfh_fulltime') reasons.push('works from home');
        if (listingIsRoom && mapped.cleanliness != null && mapped.cleanliness >= 7) reasons.push('very clean');
        if (mapped.bio && mapped.bio.length > 40) reasons.push('detailed profile');
        return { user: r, mapped, score, reason: reasons.length > 0 ? reasons.join(', ') : 'Good overall match' };
      });
      scored.sort((a, b) => b.score - a.score);
      const picked = scored.slice(0, Math.min(5, scored.length));
      return {
        host_id: userId,
        listing_id: listingId,
        recommendations: picked.map(p => ({
          type: 'renter' as const,
          target_id: p.user.id,
          score: Math.min(99, Math.max(40, p.score)),
          reason: p.reason,
        })),
        expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      } as any;
    }

    const { data: cached } = await supabase
      .from('pi_host_recommendations')
      .select('*')
      .eq('host_id', userId)
      .eq('listing_id', listingId)
      .maybeSingle();

    if (cached && !isExpired(cached.expires_at)) {
      return cached as PiHostRecommendation;
    }

    const quotaOk = await checkAIQuota(userId, 'host_matchmaker');
    if (!quotaOk) return cached as PiHostRecommendation | null;

    const { data, error } = await withTimeout(
    supabase.functions.invoke('pi-host-matchmaker', {
      body: { host_id: userId, listing_id: listingId },
    }),
    30000,
    'pi-host-matchmaker'
  );

    if (error || !data) return cached as PiHostRecommendation | null;
    logAIUsage(userId, 'host_matchmaker', 0, data.model_used).catch(createErrorHandler('piMatchingService', 'logAIUsage'));
    return data as PiHostRecommendation;
  } catch {
    return null;
  }
}

export async function logAIUsage(
  userId: string,
  feature: PiFeature,
  tokensUsed: number = 0,
  modelUsed?: string
): Promise<void> {
  try {
    await supabase.from('pi_usage_log').insert({
      user_id: userId,
      feature,
      tokens_used: tokensUsed,
      model_used: modelUsed,
    });
  } catch {
  }
}

export async function getDailyUsageCount(
  userId: string
): Promise<number> {
  try {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const { count } = await supabase
      .from('pi_usage_log')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId)
      .gte('created_at', todayStart.toISOString());

    return count ?? 0;
  } catch {
    return 0;
  }
}

export async function getMonthlyUsageCount(
  userId: string,
  feature?: PiFeature
): Promise<number> {
  try {
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);

    let query = supabase
      .from('pi_usage_log')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId)
      .gte('created_at', monthStart.toISOString());

    if (feature) {
      query = query.eq('feature', feature);
    }

    const { count } = await query;
    return count ?? 0;
  } catch {
    return 0;
  }
}

const PI_BONUS_KEY = (userId: string) => `@pi_bonus_calls_${userId}`;

export async function getPiBonusCalls(userId: string): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(PI_BONUS_KEY(userId));
    return raw ? parseInt(raw, 10) || 0 : 0;
  } catch {
    return 0;
  }
}

export async function addPiBonusCalls(userId: string, calls: number): Promise<number> {
  const current = await getPiBonusCalls(userId);
  const updated = current + calls;
  await AsyncStorage.setItem(PI_BONUS_KEY(userId), String(updated));
  return updated;
}

export async function consumePiBonusCall(userId: string): Promise<boolean> {
  const current = await getPiBonusCalls(userId);
  if (current <= 0) return false;
  await AsyncStorage.setItem(PI_BONUS_KEY(userId), String(current - 1));
  return true;
}

export async function checkAIQuota(
  userId: string,
  feature: PiFeature
): Promise<boolean> {
  try {
    const { data: userData } = await supabase
      .from('users')
      .select('role, host_type')
      .eq('id', userId)
      .single();

    if (!userData) return false;

    const isHost = userData.role === 'host';

    if (isHost) {
      const { data: sub } = await supabase
        .from('subscriptions')
        .select('plan')
        .eq('user_id', userId)
        .maybeSingle();

      const rawPlan = sub?.plan || 'free';
      const normalizedPlan = normalizeHostPlan(rawPlan, userData.host_type);
      const monthlyLimit = getHostPiMonthlyLimit(normalizedPlan, userData.host_type);
      if (monthlyLimit === -1) return true;

      const used = await getMonthlyUsageCount(userId);
      return used < monthlyLimit;
    } else {
      const { data: sub } = await supabase
        .from('subscriptions')
        .select('plan')
        .eq('user_id', userId)
        .maybeSingle();

      const plan = sub?.plan || 'free';
      const dailyLimit = getRenterPiDailyLimit(plan);
      if (dailyLimit === -1) return true;

      const used = await getDailyUsageCount(userId);
      return used < dailyLimit;
    }
  } catch {
    return false;
  }
}

function normalizeHostPlan(rawPlan: string, hostType?: string): string {
  if (hostType === 'agent') {
    const prefixed: Record<string, string> = {
      agent_starter: 'starter',
      agent_pro: 'pro',
      agent_business: 'business',
      pay_per_use: 'free',
    };
    return prefixed[rawPlan] ?? rawPlan;
  }
  if (hostType === 'company') {
    const prefixed: Record<string, string> = {
      company_starter: 'starter',
      company_pro: 'pro',
      company_business: 'business',
      company_enterprise: 'enterprise',
    };
    return prefixed[rawPlan] ?? rawPlan;
  }
  return rawPlan;
}

export function getRenterPiDailyLimit(plan: string): number {
  const normalized = (plan === 'basic' ? 'free' : plan) as RenterPlan;
  // Keep existing Plus access during beta or while renter billing is off.
  if (normalized === 'plus' && isRenterBillingOff()) return RENTER_PI_PLUS_UNBILLED_PER_DAY;
  return RENTER_PLAN_LIMITS[normalized]?.piMessagesPerDay ?? RENTER_PLAN_LIMITS.free.piMessagesPerDay;
}

export function getHostPiMonthlyLimit(plan: string, hostType?: string): number {
  if (hostType === 'agent') {
    return (AGENT_PLAN_LIMITS[plan] ?? AGENT_PLAN_LIMITS.free).piCallsPerMonth;
  }

  if (hostType === 'company') {
    return getCompanyPiMonthlyLimit(plan);
  }

  const hostPlan = plan as HostPlan;
  return PLAN_LIMITS[hostPlan]?.piCallsPerMonth ?? PLAN_LIMITS.free.piCallsPerMonth;
}

export async function invalidateInsightsForUser(userId: string): Promise<void> {
  try {
    await supabase
      .from('pi_match_insights')
      .delete()
      .eq('user_id', userId);

    await supabase
      .from('pi_match_insights')
      .delete()
      .eq('target_user_id', userId);
  } catch {
  }
}

export async function invalidateDeckRankingForUser(userId: string): Promise<void> {
  try {
    await supabase
      .from('pi_deck_rankings')
      .delete()
      .eq('user_id', userId);
  } catch {
  }
}

export async function invalidateHostRecsForListing(listingId: string): Promise<void> {
  try {
    await supabase
      .from('pi_host_recommendations')
      .delete()
      .eq('listing_id', listingId);
  } catch {
  }
}

export async function invalidateAllCachesForUser(userId: string): Promise<void> {
  await Promise.all([
    invalidateInsightsForUser(userId),
    invalidateDeckRankingForUser(userId),
  ]);
}

export const getMonthlyAIUsage = getMonthlyUsageCount;

export {
  getUserAutoGroups,
  getAutoGroupMembers,
  respondToAutoGroupInvite,
  getGroupClaims,
  getClaimsUsedThisMonth as getHostClaimsThisMonth,
  getClaimAllowance as canHostClaimGroup,
  getPendingAutoGroupCount,
  canJoinAutoGroup,
} from './piAutoMatchService';
import { createErrorHandler } from '../utils/errorLogger';
import { withTimeout } from '../utils/asyncHelpers';
