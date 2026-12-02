import { monthlyDollars, annualDollars } from '../utils/planPrice';
import { supabase } from '../lib/supabase';
// NOTE: No automatic retry for payment operations — user should explicitly retry

export type RenterPlan = 'basic' | 'plus' | 'elite';
export type HostPlan = 'starter' | 'pro' | 'business';
export type BillingCycle = 'monthly' | '3month' | 'annual';

export async function getSubscription(userId: string) {
  if (!userId) return null;

  const { data, error } = await supabase
    .from('subscriptions')
    .select('*')
    .eq('user_id', userId)
    .single();

  if (error) return null;
  return data;
}

export async function updateSubscription(userId: string, plan: string, billingCycle: BillingCycle) {
  if (!userId) throw new Error('Not authenticated');

  const periodEnd = calculatePeriodEnd(billingCycle);

  const { data, error } = await supabase
    .from('subscriptions')
    .update({
      plan,
      billing_cycle: billingCycle,
      status: 'active',
      current_period_end: periodEnd,
      cancel_at_period_end: false,
    })
    .eq('user_id', userId)
    .select()
    .single();

  if (error) throw error;

  // Canonical prices (pricing.ts) — the old 1999/4999/9999, 4900/9900/14900, 19900/39900 table was stale.
  const monthlyPrice = Math.round(monthlyDollars(plan) * 100);
  // Annual = 10× monthly (pricing.ts), not 12×.
  const priceCents = billingCycle === 'annual' ? Math.round(annualDollars(plan) * 100)
    : billingCycle === '3month' ? monthlyPrice * 3 : monthlyPrice;
  if (priceCents > 0) {
    const { error: txErr } = await supabase.from('host_transactions').insert({
      host_id: userId,
      type: 'subscription_payment',
      amount_cents: priceCents,
      description: `${plan} plan - ${billingCycle}`,
      metadata: { plan, billingCycle, monthlyPrice },
    });
    if (txErr) console.error('[RevenueService] Failed to record subscription tx:', txErr.message);
  }

  const agentPlans = ['pay_per_use', 'starter', 'pro', 'business'];
  if (agentPlans.includes(plan)) {
    // agent_plan is a locked column; the RPC checks for a matching active subscription.
    const { error: planError } = await supabase.rpc('set_my_agent_plan', { p_plan: plan });
    if (planError) console.warn('[RevenueService] agent plan not applied:', planError.message);
  }

  return data;
}

export async function cancelSubscription(userId: string) {
  if (!userId) throw new Error('Not authenticated');

  const { data, error } = await supabase
    .from('subscriptions')
    .update({
      status: 'cancelling',
      cancel_at_period_end: true,
    })
    .eq('user_id', userId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function reactivateSubscription(userId: string) {
  if (!userId) throw new Error('Not authenticated');

  const { data, error } = await supabase
    .from('subscriptions')
    .update({
      status: 'active',
      cancel_at_period_end: false,
    })
    .eq('user_id', userId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

function calculatePeriodEnd(cycle: BillingCycle): string {
  const now = new Date();
  switch (cycle) {
    case 'monthly':
      now.setMonth(now.getMonth() + 1);
      break;
    case '3month':
      now.setMonth(now.getMonth() + 3);
      break;
    case 'annual':
      now.setFullYear(now.getFullYear() + 1);
      break;
  }
  return now.toISOString();
}

export const PLAN_LIMITS = {
  basic: {
    interestCardsPerDay: 5,
    messagesPerMonth: 50,
    superInterestsPerMonth: 0,
    coldMessagesPerMonth: 0,
    rewindsPerDay: 0,
    canSeeWhoLikedYou: false,
    canUseAdvancedFilters: false,
    boostDurationHours: 12,
    freeBoostsPerWeek: 0,
  },
  plus: {
    interestCardsPerDay: 15,
    messagesPerMonth: Infinity,
    superInterestsPerMonth: 5,
    coldMessagesPerMonth: 0,
    rewindsPerDay: 3,
    canSeeWhoLikedYou: true,
    canUseAdvancedFilters: false,
    boostDurationHours: 24,
    freeBoostsPerWeek: 1,
  },
  elite: {
    interestCardsPerDay: Infinity,
    messagesPerMonth: Infinity,
    superInterestsPerMonth: Infinity,
    coldMessagesPerMonth: 3,
    rewindsPerDay: Infinity,
    canSeeWhoLikedYou: true,
    canUseAdvancedFilters: true,
    boostDurationHours: 48,
    freeBoostsPerWeek: Infinity,
  },
  starter: {
    activeListings: 1,
    inquiryResponsesPerMonth: 5,
  },
  pro: {
    activeListings: 5,
    inquiryResponsesPerMonth: Infinity,
  },
  business: {
    activeListings: Infinity,
    inquiryResponsesPerMonth: Infinity,
  },
} as const;

export function getPlanLimits(plan: string) {
  return PLAN_LIMITS[plan as keyof typeof PLAN_LIMITS] || PLAN_LIMITS.basic;
}
