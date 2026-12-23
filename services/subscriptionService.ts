import { monthlyDollars, annualDollars } from '../utils/planPrice';
import { supabase } from '../lib/supabase';
import { SUBSCRIPTION_READ_COLUMNS } from '../lib/lockedColumns';
// NOTE: No automatic retry for payment operations — user should explicitly retry

export type RenterPlan = 'basic' | 'plus' | 'elite';
export type HostPlan = 'starter' | 'pro' | 'business';
export type BillingCycle = 'monthly' | '3month' | 'annual';

export async function getSubscription(userId: string) {
  if (!userId) return null;

  const { data, error } = await supabase
    .from('subscriptions')
    .select(SUBSCRIPTION_READ_COLUMNS)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) return null;
  return data;
}

/**
 * Plans are applied by the server only (payment webhooks -> apply_provider_subscription). The browser can no
 * longer write public.subscriptions, so there is nothing to "update" from the client. Kept as a clear error for
 * any stray caller instead of silently doing nothing.
 */
export async function updateSubscription(_userId: string, _plan: string, _billingCycle: BillingCycle): Promise<never> {
  throw new Error('Plan changes are applied after payment is confirmed; they cannot be set from the app.');
}

export async function cancelSubscription(userId: string) {
  if (!userId) throw new Error('Not authenticated');
  const { error } = await supabase.rpc('cancel_my_subscription_at_period_end');
  if (error) throw new Error(friendlySubscriptionError(error.message));
  return getSubscription(userId);
}

export async function reactivateSubscription(userId: string) {
  if (!userId) throw new Error('Not authenticated');
  const { error } = await supabase.rpc('reactivate_my_subscription');
  if (error) throw new Error(friendlySubscriptionError(error.message));
  return getSubscription(userId);
}

function friendlySubscriptionError(message: string): string {
  if (message.startsWith('PROVIDER_MANAGED')) {
    return 'This subscription is billed through your payment provider. Use Manage billing to change or cancel it.';
  }
  return message;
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
    rewindsPerDay: 0,            // FINAL split (Dec 14 2026): undo, See who liked you and the free boost are Elite
    canSeeWhoLikedYou: false,
    canUseAdvancedFilters: false,
    boostDurationHours: 24,
    freeBoostsPerWeek: 0,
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
