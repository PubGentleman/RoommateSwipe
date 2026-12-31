export type RenterPlan = 'free' | 'plus' | 'elite';

/**
 * Paid renter plans (Plus $14.99 / Elite $29.99) are DISABLED: renters stay free
 * (pricing change Nov 30 2026 ~5:59 PM ET; Legal Art. 12-C / FARE Act). The tiers remain only
 * so existing rows still load; nothing renter-facing can be bought (checkout rejects it).
 */
export { RENTER_PAID_PLANS_ENABLED } from '../supabase/functions/_shared/pricing.ts';
import { RENTER_PI_PER_DAY, RENTER_PAID_PLANS, RENTER_PAYMENTS_ENABLED, RENTER_PAID_PLANS_ENABLED } from '../supabase/functions/_shared/pricing.ts';

// Listed prices only. Actual charging is controlled by the beta and billing switches below.
const renterPrice = (cents: number) => '$' + (cents / 100).toFixed(2);

/** Free beta access and disabled renter purchases use the existing switches, never the listed price. */
export function isRenterBillingOff(): boolean {
  const { BETA_MODE } = require('./betaConfig');
  return BETA_MODE || !RENTER_PAYMENTS_ENABLED || !RENTER_PAID_PLANS_ENABLED;
}

export type AutoMatchPriority = 'standard' | 'priority' | 'highest';

export interface RenterPlanLimits {
  plan: RenterPlan;
  label: string;
  price: string;
  dailySwipes: number;
  maxGroups: number;
  hasAdvancedFilters: boolean;
  canSeeWhoLiked: boolean;
  hasVerifiedBadge: boolean;
  hasMatchBreakdown: boolean;
  hasProfileBoost: boolean;
  hasPriorityInSearch: boolean;
  hasReadReceipts: boolean;
  hasDedicatedSupport: boolean;
  hasApartmentPreferences: boolean;
  hasTransitFiltering: boolean;
  hasAIGroupSuggestions: boolean;
  hasAIApartmentSuggestions: boolean;
  hasGroupVoting: boolean;
  apartmentSuggestionCount: number;
  hasConflictDetection: boolean;
  hasCompatibilityBreakdown: boolean;
  canSeeContactInfo: boolean;
  piMessagesPerDay: number;
  piInsightLevel: 'summary' | 'highlights' | 'full';
  hasPiDeckReranking: boolean;
  maxPendingAutoGroups: number;
  autoMatchPriority: AutoMatchPriority;
  savedSearchLimit: number;
  savedSearchFrequencies: string[];
}

export const RENTER_PLAN_LIMITS: Record<RenterPlan, RenterPlanLimits> = {
  free: {
    plan: 'free',
    label: 'Free',
    price: '$0',
    dailySwipes: 10,
    maxGroups: 1,
    hasAdvancedFilters: false,
    canSeeWhoLiked: false,
    hasVerifiedBadge: false,
    hasMatchBreakdown: false,
    hasProfileBoost: false,
    hasPriorityInSearch: false,
    hasReadReceipts: false,
    hasDedicatedSupport: false,
    hasApartmentPreferences: true,
    hasTransitFiltering: false,
    hasAIGroupSuggestions: false,
    hasAIApartmentSuggestions: false,
    hasGroupVoting: false,
    apartmentSuggestionCount: 0,
    hasConflictDetection: false,
    hasCompatibilityBreakdown: false,
    canSeeContactInfo: false,
    piMessagesPerDay: RENTER_PI_PER_DAY.free,
    piInsightLevel: 'summary',
    hasPiDeckReranking: false,
    maxPendingAutoGroups: 1,
    autoMatchPriority: 'standard',
    savedSearchLimit: 1,
    savedSearchFrequencies: ['daily'],
  },
  plus: {
    plan: 'plus',
    label: 'Plus',
    price: renterPrice(RENTER_PAID_PLANS.renter_plus.monthlyCents),
    dailySwipes: 50,   // FINAL Plus / Elite split (Dec 14 2026 11:31 PM ET)
    maxGroups: 1,
    hasAdvancedFilters: false,
    canSeeWhoLiked: false,
    hasVerifiedBadge: false,
    hasMatchBreakdown: false,
    hasProfileBoost: false,
    hasPriorityInSearch: false,
    hasReadReceipts: false,
    hasDedicatedSupport: false,
    hasApartmentPreferences: true,
    hasTransitFiltering: true,
    hasAIGroupSuggestions: true,
    hasAIApartmentSuggestions: true,
    hasGroupVoting: true,
    apartmentSuggestionCount: 3,
    hasConflictDetection: false,
    hasCompatibilityBreakdown: false,
    canSeeContactInfo: true,
    piMessagesPerDay: RENTER_PAID_PLANS.renter_plus.piPerDay,
    piInsightLevel: 'highlights',
    hasPiDeckReranking: true,
    maxPendingAutoGroups: 2,
    autoMatchPriority: 'priority',
    savedSearchLimit: 5,
    savedSearchFrequencies: ['daily', 'weekly'],
  },
  elite: {
    plan: 'elite',
    label: 'Elite',
    price: renterPrice(RENTER_PAID_PLANS.renter_elite.monthlyCents),
    dailySwipes: -1,
    maxGroups: -1,
    hasAdvancedFilters: true,
    canSeeWhoLiked: true,
    hasVerifiedBadge: false,
    hasMatchBreakdown: true,
    hasProfileBoost: true,
    hasPriorityInSearch: true,
    hasReadReceipts: true,
    hasDedicatedSupport: true,
    hasApartmentPreferences: true,
    hasTransitFiltering: true,
    hasAIGroupSuggestions: true,
    hasAIApartmentSuggestions: true,
    hasGroupVoting: true,
    apartmentSuggestionCount: -1,
    hasConflictDetection: true,
    hasCompatibilityBreakdown: true,
    canSeeContactInfo: true,
    piMessagesPerDay: RENTER_PI_PER_DAY.elite,
    piInsightLevel: 'full',
    hasPiDeckReranking: true,
    maxPendingAutoGroups: 3,
    autoMatchPriority: 'highest',
    savedSearchLimit: 20,
    savedSearchFrequencies: ['instant', 'daily', 'weekly'],
  },
};

/**
 * Normalizes legacy plan values from the database.
 * 'basic' was used in older webhook versions — now the webhook uses 'free'.
 * Keep this function to handle any existing 'basic' rows in the subscriptions table.
 */
export function normalizeRenterPlan(plan: string | null | undefined): RenterPlan {
  if (!plan || plan === 'basic') return 'free';
  if (plan === 'plus' || plan === 'elite') return plan;
  return 'free';
}

export function getRenterPlanLimits(plan: RenterPlan): RenterPlanLimits {
  const { BETA_MODE } = require('./betaConfig');
  if (BETA_MODE) return { ...RENTER_PLAN_LIMITS.elite, plan, label: RENTER_PLAN_LIMITS[plan]?.label ?? 'Free', price: '$0 (Beta)' };
  return RENTER_PLAN_LIMITS[plan] ?? RENTER_PLAN_LIMITS.free;
}

export function canSwipe(plan: RenterPlan, swipesToday: number): boolean {
  const { dailySwipes } = getRenterPlanLimits(plan);
  if (dailySwipes === -1) return true;
  return swipesToday < dailySwipes;
}

export function canJoinGroup(plan: RenterPlan, currentGroupCount: number): boolean {
  const { maxGroups } = getRenterPlanLimits(plan);
  if (maxGroups === -1) return true;
  return currentGroupCount < maxGroups;
}
