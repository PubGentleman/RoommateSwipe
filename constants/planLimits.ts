/**
 * Client plan limits — GENERATED from the single source of truth,
 * supabase/functions/_shared/pricing.ts (Errol, Nov 30 2026 6:05 PM ET: "one source of truth").
 * No literal limit numbers live here any more. The old hand-written PLAN_LIMITS /
 * AGENT_PLAN_LIMITS / COMPANY_PI_LIMITS tables disagreed with each other, with
 * utils/hostPricing.ts and with the Edge Functions; see build-report.md "Plan-limit conflicts removed".
 * Exported names are unchanged so callers keep working. tests/planConsistency.test.ts fails
 * if any value here, in hostPricing, in purchaseConfig, on the pricing screen or in a server
 * copy disagrees with pricing.ts.
 */
import { BETA_MODE } from './betaConfig';
import { PLANS, priceLabel, type PlanDef, type PlanId } from '../supabase/functions/_shared/pricing.ts';

export type HostPlan = 'free' | 'none' | 'starter' | 'pro' | 'business'
  | 'agent_free' | 'agent_solo' | 'agent_starter' | 'agent_pro' | 'agent_business'
  | 'company_starter' | 'company_pro' | 'company_enterprise'
  | 'host_free' | 'host_starter' | 'host_pro' | 'host_business';

export interface PlanLimits {
  plan: HostPlan;
  planId: PlanId;
  label: string;
  price: string;
  maxListings: number;
  proactiveOutreachPerDay: number;
  proactiveOutreachPerHour: number;
  groupCooldownDays: number;
  canPayToUnlock: boolean;
  groupProfileAccess: 'preview' | 'full';
  listingPosition: 'standard' | 'priority' | 'top' | 'featured';
  hasAnalytics: boolean;
  analyticsLevel: 'none' | 'basic' | 'advanced';
  hasCompanyBranding: boolean;
  hasDedicatedSupport: boolean;
  hasVerifiedBadge: boolean;
  hasBoosts: boolean;
  freeBoostsPerMonth: number;
  simultaneousBoosts: number;
  piCallsPerMonth: number;
  freeAutoClaimsPerMonth: number;
  activeGroupsLimit: number;
  teamSeats: number;
  extraClaimPriceCents: number;
}

/** Legacy key → plan id, for every key that callers/DB rows use. */
export const PLAN_KEY_TO_ID: Record<string, PlanId> = {
  free: 'host_free', none: 'host_free', starter: 'host_starter', pro: 'host_pro', business: 'host_business',
  host_free: 'host_free', host_starter: 'host_starter', host_pro: 'host_pro', host_business: 'host_business',
  agent_free: 'agent_free', agent_pay_per_use: 'agent_free', agent_solo: 'agent_solo', agent_starter: 'agent_solo', agent_pro: 'agent_pro', agent_business: 'agent_business',
  company_starter: 'company_starter', company_pro: 'company_pro', company_enterprise: 'company_enterprise',
};

// No per-claim fee (Errol, 6:54 PM ET): extraClaimPriceCents is always 0. Field kept for old callers.

function toPlanLimits(key: string, d: PlanDef): PlanLimits {
  return {
    plan: key as HostPlan,
    planId: d.id,
    label: d.label,
    price: priceLabel(d),
    maxListings: d.listings,
    proactiveOutreachPerDay: d.outreachPerDay,
    proactiveOutreachPerHour: d.outreachPerHour,
    groupCooldownDays: d.outreachPerDay === 0 ? 0 : 30,
    canPayToUnlock: false, // chat packs are sold separately (non-expiring); no pay-per-claim unlock
    groupProfileAccess: d.groupProfileAccess,
    listingPosition: d.listingPosition,
    hasAnalytics: d.analyticsLevel !== 'none',
    analyticsLevel: d.analyticsLevel,
    hasCompanyBranding: d.branding,
    hasDedicatedSupport: d.dedicatedSupport,
    hasVerifiedBadge: false, // never a plan perk (Legal, Nov 30 2026); pricing.ts verifiedBadge is ignored
    hasBoosts: d.freeBoostsPerMonth > 0 || d.simultaneousBoosts !== 0,
    freeBoostsPerMonth: d.freeBoostsPerMonth,
    simultaneousBoosts: d.simultaneousBoosts,
    piCallsPerMonth: d.piCallsPerMonth,
    freeAutoClaimsPerMonth: d.claimsPerMonth,
    activeGroupsLimit: d.activeGroups,
    teamSeats: d.seats,
    extraClaimPriceCents: 0,
  };
}

export const PLAN_LIMITS: Record<string, PlanLimits> = Object.fromEntries(
  Object.entries(PLAN_KEY_TO_ID).map(([k, id]) => [k, toPlanLimits(k, PLANS[id])]),
);

export function planIdForKey(plan: string | null | undefined, hostType?: string | null): PlanId {
  const k = (plan ?? '').toLowerCase();
  if (hostType === 'agent') return AGENT_KEY_TO_ID[k] ?? PLAN_KEY_TO_ID[k] ?? 'agent_free';
  if (hostType === 'company') return COMPANY_KEY_TO_ID[k] ?? PLAN_KEY_TO_ID[k] ?? 'company_starter';
  return PLAN_KEY_TO_ID[k] ?? 'host_free';
}

export function getPlanLimits(plan: HostPlan | string): PlanLimits {
  const original = PLAN_LIMITS[plan] ?? PLAN_LIMITS.free;
  // Beta no longer silently grants Business: own tier's limits, shown at $0, no per-event charges.
  if (BETA_MODE) return { ...original, price: '$0 (Beta)', extraClaimPriceCents: 0 };
  return original;
}

export function canAddListing(plan: HostPlan, currentListingCount: number): boolean {
  const limits = getPlanLimits(plan);
  if (limits.maxListings === -1) return true;
  return currentListingCount < limits.maxListings;
}

export function canUseProactiveOutreach(plan: HostPlan): boolean {
  return getPlanLimits(plan).proactiveOutreachPerDay !== 0;
}

/** 'pay_per_use' is removed (maps to Agent Free); 'starter' is Agent Solo. */
export type AgentPlan = 'free' | 'pay_per_use' | 'solo' | 'starter' | 'pro' | 'business';

export interface AgentPlanLimits {
  plan: AgentPlan;
  planId: PlanId;
  label: string;
  monthlyPrice: string;
  accessFeeCents: number;
  shortlistLimit: number;
  activeGroupsLimit: number;
  monthlyCompletionLimit: number;
  listingLimit: number;
  hasAISuggestions: boolean;
  hasAIGroupSuggestions: boolean;
  hasCompatibilityMatrix: boolean;
  compatibilityMatrixLimit: number;
  hasAIChat: boolean;
  hasPriorityVisibility: boolean;
  hasAdvancedAnalytics: boolean;
  hasClientManagement: boolean;
  teamSeats: number;
  piCallsPerMonth: number;
  freeAutoClaimsPerMonth: number;
  extraClaimPriceCents: number;
}

const AGENT_KEY_TO_ID: Record<string, PlanId> = {
  free: 'agent_free', pay_per_use: 'agent_free', solo: 'agent_solo', starter: 'agent_solo', pro: 'agent_pro', business: 'agent_business',
  agent_free: 'agent_free', agent_pay_per_use: 'agent_free', agent_solo: 'agent_solo', agent_starter: 'agent_solo', agent_pro: 'agent_pro', agent_business: 'agent_business',
};

// No fee tied to a completed group / placement / rental (Errol, 6:54 PM ET). accessFeeCents is always 0.

function toAgentLimits(key: string, d: PlanDef): AgentPlanLimits {
  return {
    plan: key.replace(/^agent_/, '') as AgentPlan,
    planId: d.id,
    label: d.label,
    monthlyPrice: priceLabel(d),
    accessFeeCents: 0,
    shortlistLimit: d.shortlist,
    activeGroupsLimit: d.activeGroups,
    monthlyCompletionLimit: -1, // no gate counted in completed rentals (§B6 #4)
    listingLimit: d.listings,
    hasAISuggestions: d.aiGroupSuggestions,
    hasAIGroupSuggestions: d.aiGroupSuggestions,
    hasCompatibilityMatrix: d.compatibilityMatrix !== 0,
    compatibilityMatrixLimit: d.compatibilityMatrix,
    hasAIChat: d.aiChat,
    hasPriorityVisibility: d.priorityVisibility,
    hasAdvancedAnalytics: d.analyticsLevel === 'advanced',
    hasClientManagement: d.clientManagement,
    teamSeats: d.seats,
    piCallsPerMonth: d.piCallsPerMonth,
    freeAutoClaimsPerMonth: d.claimsPerMonth,
    extraClaimPriceCents: 0,
  };
}

export const AGENT_PLAN_LIMITS: Record<string, AgentPlanLimits> = Object.fromEntries(
  Object.entries(AGENT_KEY_TO_ID).map(([k, id]) => [k, toAgentLimits(k, PLANS[id])]),
);

export function getAgentPlanLimits(plan: string): AgentPlanLimits {
  const original = AGENT_PLAN_LIMITS[plan] ?? AGENT_PLAN_LIMITS.free;
  // Was: {...agent_business} (incl. a $25 per-group fee) for everyone. Now: own tier, $0, no fees.
  if (BETA_MODE) return { ...original, monthlyPrice: '$0 (Beta)', accessFeeCents: 0, extraClaimPriceCents: 0 };
  return original;
}

export function canAgentAddListing(plan: string, currentCount: number): boolean {
  const { listingLimit } = getAgentPlanLimits(plan);
  if (listingLimit === -1) return true;
  return currentCount < listingLimit;
}

export function getAgentListingLimitMessage(plan: string): string {
  const limits = getAgentPlanLimits(plan);
  if (limits.listingLimit === -1) return '';
  const nextPlan = limits.planId === 'agent_free' ? PLANS.agent_solo.label : PLANS.agent_pro.label;
  return `Your ${limits.label} plan allows up to ${limits.listingLimit} active listing${limits.listingLimit > 1 ? 's' : ''}. Upgrade to ${nextPlan} to add more.`;
}

export function canAgentShortlist(plan: string, currentCount: number): boolean {
  const { shortlistLimit } = getAgentPlanLimits(plan);
  if (shortlistLimit === -1) return true;
  return currentCount < shortlistLimit;
}

export function canAgentCreateGroup(plan: string, activeGroupCount: number): boolean {
  const { activeGroupsLimit } = getAgentPlanLimits(plan);
  if (activeGroupsLimit === -1) return true;
  return activeGroupCount < activeGroupsLimit;
}

/** No plan gate counted in completed rentals (pricing §1.1 / Legal §B6 #4). Kept for callers. */
export function canAgentPlace(_plan: string, _monthlyCount: number): boolean {
  return true;
}

export type CompanyPlan = 'starter' | 'pro' | 'enterprise';

export interface CompanyPlanLimits {
  plan: CompanyPlan;
  planId: PlanId;
  label: string;
  maxListings: number;
  piCallsPerMonth: number;
  freeAutoClaimsPerMonth: number;
  extraClaimPriceCents: number;
  maxTeamMembers: number;
  shortlistLimit: number;
  hasCompatibilityMatrix: boolean;
  compatibilityMatrixLimit: number;
}

const COMPANY_KEY_TO_ID: Record<string, PlanId> = {
  starter: 'company_starter', pro: 'company_pro', enterprise: 'company_enterprise',
  company_starter: 'company_starter', company_pro: 'company_pro', company_enterprise: 'company_enterprise',
};

function toCompanyLimits(key: CompanyPlan, d: PlanDef): CompanyPlanLimits {
  return {
    plan: key, planId: d.id, label: d.label, maxListings: d.listings, piCallsPerMonth: d.piCallsPerMonth,
    freeAutoClaimsPerMonth: d.claimsPerMonth,
    extraClaimPriceCents: 0,
    maxTeamMembers: d.seats, shortlistLimit: d.shortlist,
    hasCompatibilityMatrix: d.compatibilityMatrix !== 0, compatibilityMatrixLimit: d.compatibilityMatrix,
  };
}

export const COMPANY_PI_LIMITS: Record<CompanyPlan, CompanyPlanLimits> = {
  starter: toCompanyLimits('starter', PLANS.company_starter),
  pro: toCompanyLimits('pro', PLANS.company_pro),
  enterprise: toCompanyLimits('enterprise', PLANS.company_enterprise),
};

export function getCompanyPiMonthlyLimit(plan: string): number {
  return PLANS[COMPANY_KEY_TO_ID[plan] ?? 'company_starter'].piCallsPerMonth;
}

export function getAutoClaimLimits(plan: string, hostType?: string): { freePerMonth: number; extraPriceCents: number } {
  const d = PLANS[planIdForKey(plan, hostType)];
  return { freePerMonth: d.claimsPerMonth, extraPriceCents: 0 };
}

export function getCompatibilityMatrixAccess(plan: string, hostType?: string): { hasAccess: boolean; limit: number } {
  const d = PLANS[planIdForKey(plan, hostType ?? 'agent')];
  return { hasAccess: d.compatibilityMatrix !== 0, limit: d.compatibilityMatrix };
}

/** Chat packs: purchased messages never expire (Apple 3.1.1; pricing §6). Daily outreach caps still apply. */
export const UNLOCK_PACKAGES = [
  { id: 'small', label: '+3 messages (never expire)',  credits: 3,  priceCents: 499,  expires: false },
  { id: 'large', label: '+10 messages (never expire)', credits: 10, priceCents: 1299, expires: false },
];

export const PI_CALL_PACKAGES = [
  { id: 'pi_5',  label: '+5 Pi calls',  calls: 5,  priceCents: 499  },
  { id: 'pi_15', label: '+15 Pi calls', calls: 15, priceCents: 1199 },
  { id: 'pi_50', label: '+50 Pi calls', calls: 50, priceCents: 2999 },
];
