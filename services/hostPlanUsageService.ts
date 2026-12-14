/**
 * Loads the real numbers for the host plan usage card. Each source is independent: one that fails comes back null and its
 * row is hidden. Sources: pi_group_claims this month (same as the Pi matched groups screens), plan claim limit
 * (getAutoClaimLimits), get_my_boost_balance (same as ListingBoostScreen), live listing count (countActiveListings) and
 * the plan's listing limit (shared pricing table).
 */
import { supabase } from '../lib/supabase';
import { getAutoClaimLimits, planIdForKey } from '../constants/planLimits';
import { PLANS } from '../supabase/functions/_shared/pricing.ts';
import { countActiveListings } from './listingService';
import { resolveEffectiveAgentPlan } from '../utils/planResolver';
import type { PlanUsage } from '../utils/hostPlanUsage';

export function planKeyFor(user: any): { planKey: string; hostType: string } {
  const hostType = user?.hostType || 'individual';
  const planKey = hostType === 'agent' ? resolveEffectiveAgentPlan(user) : (user?.hostSubscription?.plan || 'free');
  return { planKey, hostType };
}

/** Claims this calendar month, or null if the read failed (getClaimsUsedThisMonth reports 0 on errors). */
export async function claimsUsedThisMonthOrNull(hostId: string, now: Date = new Date()): Promise<number | null> {
  try {
    const monthStart = new Date(now); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
    const { count, error } = await supabase
      .from('pi_group_claims')
      .select('*', { count: 'exact', head: true })
      .eq('host_id', hostId)
      .gte('created_at', monthStart.toISOString());
    if (error) return null;
    return count ?? 0;
  } catch { return null; }
}

/** Free boosts left, or null if the balance RPC failed (getMyBoostBalance reports 0 on errors). */
export async function freeBoostsRemainingOrNull(): Promise<number | null> {
  try {
    const { data, error } = await supabase.rpc('get_my_boost_balance');
    if (error) return null;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) return null;
    return Number(row.free_boosts_remaining) || 0;
  } catch { return null; }
}

export async function loadHostPlanUsage(user: any): Promise<PlanUsage> {
  if (!user?.id) return { claims: null, boosts: null, listings: null };
  const { planKey, hostType } = planKeyFor(user);
  const plan = PLANS[planIdForKey(planKey, hostType)];
  const [used, freeLeft, active] = await Promise.all([
    claimsUsedThisMonthOrNull(user.id),
    freeBoostsRemainingOrNull(),
    countActiveListings(user.id),
  ]);
  return {
    claims: used == null ? null : { used, total: getAutoClaimLimits(planKey, hostType).freePerMonth },
    boosts: freeLeft == null ? null : { remaining: freeLeft, perMonth: plan?.freeBoostsPerMonth ?? 0 },
    listings: active == null || !plan ? null : { active, limit: plan.listings },
  };
}
