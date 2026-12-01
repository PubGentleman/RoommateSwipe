import { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { PLANS, resolveAccountPlan, type PlanId } from './pricing.ts';

/**
 * Server plan enforcement — reads the single source of truth (./pricing.ts). The old literal
 * PLAN_LIMITS table here disagreed with the client (e.g. agent_pro listings 30 vs ∞, company
 * listings ∞ vs 25/100, Pi 15–200 vs 100–500); it is gone. See build-report "Plan-limit conflicts removed".
 */
interface PlanLimits {
  planId: PlanId;
  maxListings: number;
  outreachPerDay: number;
  piMatchesPerMonth: number;
  simultaneousBoosts: number;
  canAccessAnalytics: boolean;
  canAccessAIMatching: boolean;
  teamSeats: number;
  claimsPerMonth: number;
  activeGroups: number;
}

export async function getEffectivePlan(supabase: SupabaseClient, userId: string): Promise<PlanId> {
  const { data: user } = await supabase
    .from('users')
    .select('role, host_type, host_plan, agent_plan')
    .eq('id', userId)
    .single();
  if (!user) return 'host_free';
  return resolveAccountPlan({ role: user.role, hostType: user.host_type, agentPlan: user.agent_plan, subscriptionPlan: user.host_plan });
}

export async function verifyActiveSub(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const { data: sub } = await supabase
    .from('subscriptions')
    .select('status')
    .eq('user_id', userId)
    .in('status', ['active', 'trialing'])
    .limit(1)
    .maybeSingle();

  return !!sub;
}

export function getPlanLimits(plan: string): PlanLimits {
  const d = PLANS[plan as PlanId] ?? PLANS[resolveAccountPlan({ subscriptionPlan: plan })];
  return {
    planId: d.id,
    maxListings: d.listings,
    outreachPerDay: d.outreachPerDay,
    piMatchesPerMonth: d.piCallsPerMonth,
    simultaneousBoosts: d.simultaneousBoosts,
    canAccessAnalytics: d.analyticsLevel !== 'none',
    canAccessAIMatching: d.piCallsPerMonth !== 0,
    teamSeats: d.seats,
    claimsPerMonth: d.claimsPerMonth,
    activeGroups: d.activeGroups,
  };
}

export async function enforceListingLimit(supabase: SupabaseClient, userId: string): Promise<{ allowed: boolean; message?: string }> {
  const plan = await getEffectivePlan(supabase, userId);
  const limits = getPlanLimits(plan);

  if (limits.maxListings === -1) return { allowed: true };

  const { count } = await supabase
    .from('listings')
    .select('*', { count: 'exact', head: true })
    .eq('host_id', userId)
    .eq('is_active', true);

  if ((count ?? 0) >= limits.maxListings) {
    return { allowed: false, message: `Your ${PLANS[plan].label} plan allows ${limits.maxListings} active listing(s). Upgrade to add more.` };
  }
  return { allowed: true };
}
