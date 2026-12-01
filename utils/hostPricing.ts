// Prices: approved pricing (Nov 30 2026 ~5:59 PM ET). Source of truth: supabase/functions/_shared/pricing.ts
import { HostPlanType, HostSubscriptionData, ListingBoost, Property } from '../types/models';

import { PLANS, type PlanDef, type PlanId } from '../supabase/functions/_shared/pricing.ts';

type HostPlanRow = {
  label: string;
  price: number;
  listingsIncluded: number;
  overagePerListing: number;
  freeBoosts: number;
  freeBoostDuration: '6h' | '12h' | '24h' | '72h' | '7d' | null;
  simultaneousBoosts: number;
  features: { included: string[]; locked: string[] };
};

const HOURS_TO_DURATION = { 24: '24h', 72: '72h', 168: '7d' } as const;

/** Generated from pricing.ts — no literal prices or limits here (one source of truth). */
function hostRow(d: PlanDef): HostPlanRow {
  const listings = d.listings === -1 ? 'Unlimited active listings' : `${d.listings} active listing${d.listings === 1 ? '' : 's'}`;
  const included = [listings, ...d.features.filter((f) => !/listings?$/i.test(f))];
  if (d.claimsPerMonth > 0) included.push(`${d.claimsPerMonth} group claims a month`);
  if (d.freeBoostsPerMonth > 0) included.push(`${d.freeBoostsPerMonth} free boost${d.freeBoostsPerMonth > 1 ? 's' : ''} a month`);
  const locked: string[] = [];
  if (d.groupProfileAccess === 'preview') locked.push('Full renter group profiles');
  if (d.simultaneousBoosts === 0) locked.push('Listing boosts');
  // No plan includes a "verified" badge (Legal, Nov 30 2026) — badges only reflect real checks.
  if (d.analyticsLevel === 'none') locked.push('Analytics');
  return {
    label: d.label,
    price: (d.monthlyCents ?? 0) / 100,
    listingsIncluded: d.listings === -1 ? Infinity : d.listings,
    overagePerListing: 0,
    freeBoosts: d.freeBoostsPerMonth,
    freeBoostDuration: d.freeBoostHours ? HOURS_TO_DURATION[d.freeBoostHours] : null,
    simultaneousBoosts: d.simultaneousBoosts,
    features: { included, locked },
  };
}

export const HOST_PLAN_KEY_TO_ID: Record<HostPlanType, PlanId> = {
  free: 'host_free', none: 'host_free', starter: 'host_starter', pro: 'host_pro', business: 'host_business',
  enterprise: 'company_enterprise',
  agent_free: 'agent_free', agent_solo: 'agent_solo', agent_starter: 'agent_solo', agent_pro: 'agent_pro', agent_business: 'agent_business',
  company_starter: 'company_starter', company_pro: 'company_pro', company_enterprise: 'company_enterprise',
};

export const HOST_PLANS = Object.fromEntries(
  Object.entries(HOST_PLAN_KEY_TO_ID).map(([k, id]) => [k, hostRow(PLANS[id])]),
) as Record<HostPlanType, HostPlanRow>;

export const BOOST_OPTIONS = [
  {
    id: 'quick' as const,
    // Labels now match what Stripe activates (duration_hours 24 / 72 / 168). PRICING: flag for Errol.
    duration: '24h' as const,
    label: 'Quick Boost',
    price: 2.99,
    description: 'Jump to the top of search in your city for 24 hours',
    includesFeaturedBadge: false,
    badgeLabel: null as string | null,
    highlight: false,
    popularBadge: null as string | null,
    includesTopPicks: false,
    includesAnalytics: false,
  },
  {
    id: 'standard' as const,
    duration: '72h' as const,
    label: 'Standard Boost',
    price: 4.99,
    description: 'Top placement, Featured badge & impression tracking for 3 days',
    includesFeaturedBadge: true,
    badgeLabel: 'Featured' as string | null,
    highlight: true,
    popularBadge: 'Most Popular' as string | null,
    includesTopPicks: false,
    includesAnalytics: true,
  },
  {
    id: 'extended' as const,
    duration: '7d' as const,
    label: 'Extended Boost',
    price: 7.99,
    description: 'All Standard perks + Top Picks position & full analytics dashboard for 7 days',
    includesFeaturedBadge: true,
    badgeLabel: 'Featured' as string | null,
    highlight: false,
    popularBadge: 'Best Value' as string | null,
    includesTopPicks: true,
    includesAnalytics: true,
  },
];

export const BOOST_PACKS = {
  quick: [
    { id: 'quick_1', quantity: 1, pricePerBoost: 2.99, totalPrice: 2.99, discount: 0, label: '1 Quick Boost', badge: null as string | null },
    { id: 'quick_3', quantity: 3, pricePerBoost: 2.49, totalPrice: 7.47, discount: 17, label: '3 Quick Boosts', badge: null as string | null },
    { id: 'quick_5', quantity: 5, pricePerBoost: 1.99, totalPrice: 9.95, discount: 33, label: '5 Quick Boosts', badge: 'Popular' as string | null },
    { id: 'quick_10', quantity: 10, pricePerBoost: 1.49, totalPrice: 14.90, discount: 50, label: '10 Quick Boosts', badge: 'Best Value' as string | null },
  ],
  standard: [
    { id: 'std_1', quantity: 1, pricePerBoost: 4.99, totalPrice: 4.99, discount: 0, label: '1 Standard Boost', badge: null as string | null },
    { id: 'std_3', quantity: 3, pricePerBoost: 3.99, totalPrice: 11.97, discount: 20, label: '3 Standard Boosts', badge: null as string | null },
    { id: 'std_5', quantity: 5, pricePerBoost: 3.49, totalPrice: 17.45, discount: 30, label: '5 Standard Boosts', badge: 'Popular' as string | null },
    { id: 'std_10', quantity: 10, pricePerBoost: 2.99, totalPrice: 29.90, discount: 40, label: '10 Standard Boosts', badge: 'Best Value' as string | null },
  ],
  extended: [
    { id: 'ext_1', quantity: 1, pricePerBoost: 7.99, totalPrice: 7.99, discount: 0, label: '1 Extended Boost', badge: null as string | null },
    { id: 'ext_3', quantity: 3, pricePerBoost: 6.49, totalPrice: 19.47, discount: 19, label: '3 Extended Boosts', badge: null as string | null },
    { id: 'ext_5', quantity: 5, pricePerBoost: 5.99, totalPrice: 29.95, discount: 25, label: '5 Extended Boosts', badge: 'Popular' as string | null },
    { id: 'ext_10', quantity: 10, pricePerBoost: 4.99, totalPrice: 49.90, discount: 38, label: '10 Extended Boosts', badge: 'Best Value' as string | null },
  ],
};

export const AGENT_VERIFICATION_FEE = 9.99;

export function isFreePlan(plan: HostPlanType | string): boolean {
  const base = (plan || '').replace(/^(agent_|company_)/, '');
  return base === 'free' || base === 'none' || base === 'pay_per_use' || !base;
}

export function calculateHostMonthlyCost(plan: HostPlanType, activeListings: number): number {
  if (isFreePlan(plan)) return 0;
  const p = HOST_PLANS[plan];
  if (!p) return 0;
  const base = p.price;
  const overage = Math.max(0, activeListings - p.listingsIncluded) * p.overagePerListing;
  return base + overage;
}

export function canAddListingCheck(subscription: HostSubscriptionData): { allowed: boolean; message: string; upgradeRequired?: boolean } {
  const plan = HOST_PLANS[subscription.plan as HostPlanType] || HOST_PLANS.free;
  if (plan.listingsIncluded === Infinity) {
    return { allowed: true, message: '' };
  }
  if (subscription.activeListingCount >= plan.listingsIncluded) {
    const isAgentPlan = subscription.plan.startsWith('agent_');
    const isCompanyPlan = subscription.plan.startsWith('company_');
    const upgradeTo = isAgentPlan
      ? (subscription.plan === 'agent_free' ? PLANS.agent_solo.label : (subscription.plan === 'agent_starter' || subscription.plan === 'agent_solo') ? PLANS.agent_pro.label : PLANS.agent_business.label)
      : isCompanyPlan
      ? (subscription.plan === 'company_starter' ? PLANS.company_pro.label : PLANS.company_enterprise.label)
      : (isFreePlan(subscription.plan) ? PLANS.host_starter.label : PLANS.host_pro.label);
    return {
      allowed: false,
      message: `Your ${plan.label} plan allows up to ${plan.listingsIncluded} active listing${plan.listingsIncluded > 1 ? 's' : ''}. Upgrade to ${upgradeTo} to add more listings.`,
      upgradeRequired: true,
    };
  }
  return { allowed: true, message: '' };
}

export function calculateBoostExpiry(duration: '6h' | '12h' | '24h' | '72h' | '7d'): string {
  const hoursMap: Record<string, number> = {
    '6h': 6,
    '12h': 12,
    '24h': 24,
    '72h': 72,
    '7d': 168,
  };
  const hours = hoursMap[duration] ?? 24;
  return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
}

export function isListingBoosted(listing: Property): boolean {
  if (!listing.listingBoost?.isActive) return false;
  return new Date(listing.listingBoost.expiresAt) > new Date();
}

export function createBoostRecord(
  listingId: string,
  option: typeof BOOST_OPTIONS[0],
  usedFreeBoost: boolean
): ListingBoost {
  return {
    listingId,
    duration: option.duration,
    price: usedFreeBoost ? 0 : option.price,
    startedAt: new Date().toISOString(),
    expiresAt: calculateBoostExpiry(option.duration),
    isActive: true,
    usedFreeboost: usedFreeBoost,
    includesFeaturedBadge: option.includesFeaturedBadge,
    badgeLabel: option.badgeLabel,
    includesTopPicks: option.includesTopPicks,
    includesAnalytics: option.includesAnalytics,
  };
}

export function getDefaultHostSubscription(): HostSubscriptionData {
  return {
    plan: 'free',
    listingsIncluded: HOST_PLANS.free.listingsIncluded,
    activeListingCount: 0,
    overagePerListing: 0,
    monthlyPrice: 0,
    freeBoostsRemaining: HOST_PLANS.free.freeBoosts,
    freeBoostDuration: HOST_PLANS.free.freeBoostDuration,
    isVerifiedAgent: false,
    agentVerificationPaid: false,
    boostCredits: { quick: 0, standard: 0, extended: 0 },
  };
}

export function subscriptionFromPlan(plan: HostPlanType, existing?: Partial<HostSubscriptionData>): HostSubscriptionData {
  const planData = HOST_PLANS[plan];
  return {
    plan,
    listingsIncluded: planData.listingsIncluded,
    activeListingCount: existing?.activeListingCount || 0,
    overagePerListing: planData.overagePerListing,
    monthlyPrice: planData.price,
    freeBoostsRemaining: planData.freeBoosts,
    freeBoostDuration: (planData.freeBoostDuration || null) as '6h' | '12h' | '24h' | '72h' | '7d' | null,
    isVerifiedAgent: existing?.isVerifiedAgent || false,
    agentVerificationPaid: existing?.agentVerificationPaid || false,
    renewalDate: isFreePlan(plan) ? undefined : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    boostCredits: existing?.boostCredits || { quick: 0, standard: 0, extended: 0 },
  };
}

export function getBoostTimeRemaining(boost: ListingBoost): string {
  const now = Date.now();
  const expires = new Date(boost.expiresAt).getTime();
  const diff = expires - now;
  if (diff <= 0) return 'Expired';
  const hours = Math.floor(diff / (1000 * 60 * 60));
  const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  if (hours > 24) {
    const days = Math.floor(hours / 24);
    return `${days}d ${hours % 24}h remaining`;
  }
  if (hours > 0) return `${hours}h ${minutes}m remaining`;
  return `${minutes}m remaining`;
}


