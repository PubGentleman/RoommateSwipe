/**
 * Single source of truth for plan prices and allowances (Brainstorm pricing, approved by Errol
 * Nov 30 2026 ~5:59 PM ET; /home/box/shared/roommateswipe/pricing-suggestion.md §1.2, §2, §6).
 * Flat monthly plans with a monthly claim allowance — nothing priced per claim, per group,
 * per renter or per lease (Legal Addendum B §B6). Annual = 2 months free (10 × monthly).
 * Renter payments stay off: optional paid renter upgrades are not for sale yet. FILES ONLY: no live Stripe/RevenueCat products are created.
 */
export type AccountType = 'renter' | 'host' | 'agent' | 'company';
export type PlanId =
  | 'agent_free' | 'agent_solo' | 'agent_pro' | 'agent_business'
  | 'company_starter' | 'company_pro' | 'company_enterprise'
  | 'host_free' | 'host_starter' | 'host_pro' | 'host_business'
  | 'renter_free';

export type BoostHours = 24 | 72 | 168;

export interface PlanDef {
  id: PlanId;
  accountType: AccountType;
  label: string;
  monthlyCents: number | null;   // null = quoted contract (Enterprise)
  annualCents: number | null;    // 10 × monthly (2 months free)
  // Allowances (−1 = unlimited / contract fair-use cap)
  claimsPerMonth: number;
  activeGroups: number;
  listings: number;
  seats: number;
  outreachPerDay: number;
  outreachPerHour: number;
  piCallsPerMonth: number;
  aiChatPerDay: number;          // ai-match-assistant messages per day
  shortlist: number;
  // Boosts
  freeBoostsPerMonth: number;
  freeBoostHours: BoostHours | null;
  simultaneousBoosts: number;
  // Entitlements
  groupProfileAccess: 'preview' | 'full';
  listingPosition: 'standard' | 'priority' | 'top' | 'featured';
  analyticsLevel: 'none' | 'basic' | 'advanced';
  branding: boolean;
  dedicatedSupport: boolean;
  verifiedBadge: boolean;
  compatibilityMatrix: number;   // 0 = none, −1 = unlimited, N = up to N
  aiGroupSuggestions: boolean;
  aiChat: boolean;
  priorityVisibility: boolean;
  clientManagement: boolean;
  features: string[];
  contractOnly?: boolean;
}

const annual = (m: number) => m * 10;
type Row = Omit<PlanDef, 'id' | 'accountType' | 'annualCents'>;
const def = (id: PlanId, accountType: AccountType, r: Row): PlanDef =>
  ({ id, accountType, ...r, annualCents: r.monthlyCents === null ? null : annual(r.monthlyCents) });

const NONE = { groupProfileAccess: 'preview', listingPosition: 'standard', analyticsLevel: 'none', branding: false, dedicatedSupport: false, verifiedBadge: false, compatibilityMatrix: 0, aiGroupSuggestions: false, aiChat: false, priorityVisibility: false, clientManagement: false } as const;

/**
 * THE single table. Agents/companies: Brainstorm §1.2 (claims, groups, listings, seats,
 * outreach/day, Pi/mo). Hosts: §2/§6 (Free, $19.99, $39.99, $79.99; updated Dec 27 2026 from $24.99/$54.99/$109.99; listings 1/5/∞/∞).
 * Boosts/entitlements: carried over from the old client tables where they agreed; conflicts
 * resolved as listed in build-report.md "Plan-limit conflicts removed".
 */
export const PLANS: Record<PlanId, PlanDef> = {
  agent_free: def('agent_free', 'agent', { ...NONE, label: 'Agent Free (listings only)', monthlyCents: 0, claimsPerMonth: 0, activeGroups: 0, listings: 1, seats: 1, outreachPerDay: 0, outreachPerHour: 0, piCallsPerMonth: 10, aiChatPerDay: 5, shortlist: 5, freeBoostsPerMonth: 0, freeBoostHours: null, simultaneousBoosts: 0, features: ['Post a listing', 'Preview renter profiles', 'Inbound messages only'] }),
  agent_solo: def('agent_solo', 'agent', { ...NONE, label: 'Agent Solo', monthlyCents: 4900, claimsPerMonth: 5, activeGroups: 3, listings: 10, seats: 1, outreachPerDay: 5, outreachPerHour: 2, piCallsPerMonth: 150, aiChatPerDay: 20, shortlist: 10, freeBoostsPerMonth: 2, freeBoostHours: 24, simultaneousBoosts: 3, groupProfileAccess: 'full', listingPosition: 'priority', verifiedBadge: true, compatibilityMatrix: 5, clientManagement: true, features: ['Full profiles', 'Client management', 'Compatibility matrix (5)'] }),
  agent_pro: def('agent_pro', 'agent', { ...NONE, label: 'Agent Pro', monthlyCents: 9900, claimsPerMonth: 15, activeGroups: 10, listings: -1, seats: 1, outreachPerDay: 10, outreachPerHour: 3, piCallsPerMonth: 300, aiChatPerDay: 100, shortlist: 50, freeBoostsPerMonth: 3, freeBoostHours: 24, simultaneousBoosts: 5, groupProfileAccess: 'full', listingPosition: 'top', analyticsLevel: 'advanced', verifiedBadge: true, compatibilityMatrix: -1, aiGroupSuggestions: true, aiChat: true, clientManagement: true, features: ['AI group suggestions', 'Unlimited matrix', 'AI chat'] }),
  agent_business: def('agent_business', 'agent', { ...NONE, label: 'Agent Business', monthlyCents: 17900, claimsPerMonth: 40, activeGroups: -1, listings: -1, seats: 1, outreachPerDay: 20, outreachPerHour: 5, piCallsPerMonth: 600, aiChatPerDay: 500, shortlist: -1, freeBoostsPerMonth: 5, freeBoostHours: 24, simultaneousBoosts: 15, groupProfileAccess: 'full', listingPosition: 'featured', analyticsLevel: 'advanced', branding: true, dedicatedSupport: true, verifiedBadge: true, compatibilityMatrix: -1, aiGroupSuggestions: true, aiChat: true, priorityVisibility: true, clientManagement: true, features: ['Priority visibility', 'Advanced analytics', 'Branding'] }),
  company_starter: def('company_starter', 'company', { ...NONE, label: 'Company Starter', monthlyCents: 12900, claimsPerMonth: 12, activeGroups: 10, listings: 25, seats: 3, outreachPerDay: 10, outreachPerHour: 3, piCallsPerMonth: 300, aiChatPerDay: 100, shortlist: 100, freeBoostsPerMonth: 3, freeBoostHours: 24, simultaneousBoosts: 5, groupProfileAccess: 'full', listingPosition: 'priority', analyticsLevel: 'basic', branding: true, verifiedBadge: true, compatibilityMatrix: 5, clientManagement: true, features: ['Branding', 'Basic analytics'] }),
  company_pro: def('company_pro', 'company', { ...NONE, label: 'Company Pro', monthlyCents: 24900, claimsPerMonth: 40, activeGroups: -1, listings: 100, seats: 10, outreachPerDay: 20, outreachPerHour: 5, piCallsPerMonth: 800, aiChatPerDay: 500, shortlist: -1, freeBoostsPerMonth: 5, freeBoostHours: 24, simultaneousBoosts: 10, groupProfileAccess: 'full', listingPosition: 'top', analyticsLevel: 'advanced', branding: true, dedicatedSupport: true, verifiedBadge: true, compatibilityMatrix: -1, aiGroupSuggestions: true, aiChat: true, clientManagement: true, features: ['Advanced analytics', 'Dedicated support'] }),
  company_enterprise: def('company_enterprise', 'company', { ...NONE, label: 'Enterprise', monthlyCents: null, contractOnly: true, claimsPerMonth: -1, activeGroups: -1, listings: -1, seats: -1, outreachPerDay: -1, outreachPerHour: -1, piCallsPerMonth: -1, aiChatPerDay: -1, shortlist: -1, freeBoostsPerMonth: 10, freeBoostHours: 24, simultaneousBoosts: -1, groupProfileAccess: 'full', listingPosition: 'featured', analyticsLevel: 'advanced', branding: true, dedicatedSupport: true, verifiedBadge: true, compatibilityMatrix: -1, aiGroupSuggestions: true, aiChat: true, priorityVisibility: true, clientManagement: true, features: ['Flat annual contract with fair-use caps', 'No revenue-share or per-lease terms'] }),
  host_free: def('host_free', 'host', { ...NONE, label: 'Host Free', monthlyCents: 0, claimsPerMonth: 1, activeGroups: 1, listings: 1, seats: 1, outreachPerDay: 0, outreachPerHour: 0, piCallsPerMonth: 5, aiChatPerDay: 5, shortlist: 0, freeBoostsPerMonth: 0, freeBoostHours: null, simultaneousBoosts: 0, features: ['1 listing', 'Upgrade or wait at the monthly cap'] }),
  host_starter: def('host_starter', 'host', { ...NONE, label: 'Host Starter', monthlyCents: 1999, claimsPerMonth: 5, activeGroups: 3, listings: 5, seats: 1, outreachPerDay: 3, outreachPerHour: 2, piCallsPerMonth: 30, aiChatPerDay: 20, shortlist: 0, freeBoostsPerMonth: 1, freeBoostHours: 24, simultaneousBoosts: 1, groupProfileAccess: 'full', listingPosition: 'priority', verifiedBadge: true, features: ['5 listings', '1 free boost a month'] }),
  host_pro: def('host_pro', 'host', { ...NONE, label: 'Host Pro', monthlyCents: 3999, claimsPerMonth: 15, activeGroups: 5, listings: -1, seats: 1, outreachPerDay: 5, outreachPerHour: 2, piCallsPerMonth: 100, aiChatPerDay: 100, shortlist: 0, freeBoostsPerMonth: 1, freeBoostHours: 24, simultaneousBoosts: 3, groupProfileAccess: 'full', listingPosition: 'top', analyticsLevel: 'advanced', verifiedBadge: true, features: ['Unlimited listings', '1 free boost a month'] }),
  host_business: def('host_business', 'host', { ...NONE, label: 'Host Business', monthlyCents: 7999, claimsPerMonth: 40, activeGroups: 10, listings: -1, seats: 1, outreachPerDay: 10, outreachPerHour: 3, piCallsPerMonth: 200, aiChatPerDay: 200, shortlist: 0, freeBoostsPerMonth: 2, freeBoostHours: 24, simultaneousBoosts: 10, groupProfileAccess: 'full', listingPosition: 'featured', analyticsLevel: 'advanced', branding: true, dedicatedSupport: true, verifiedBadge: true, features: ['40 claims a month (fair use)', '2 free boosts a month'] }),
  renter_free: def('renter_free', 'renter', { ...NONE, label: 'Renter (free)', monthlyCents: 0, claimsPerMonth: 0, activeGroups: 0, listings: 0, seats: 1, outreachPerDay: 0, outreachPerHour: 0, piCallsPerMonth: 0, aiChatPerDay: 5, shortlist: 0, freeBoostsPerMonth: 0, freeBoostHours: null, simultaneousBoosts: 0, features: ['Free to use', 'Super messages are free during beta: every renter and host can send up to 5 a day (2 a day during the first 24 hours of a new account). Planned paid options — Free during beta · Coming soon: Plus $14.99/mo (3 a week), Elite $29.99/mo (7 a week), and packs of 3 for $2.99 or 10 for $7.99.'] }),
};

/**
 * Renter Pi per-day caps (pi-rerank-deck, pi-match-insight, pi-parse-preferences, ai-match-assistant).
 * Renter payments stay off; legacy 'plus'/'elite' rows (beta grants, no money) keep their old caps until
 * they lapse. One copy here instead of four in the Edge Functions.
 */
export const RENTER_PI_PER_DAY: Record<string, number> = { free: 5, basic: 5, renter_free: 5, plus: 25, elite: 200 };
// Preserve existing access for Plus accounts while beta is on or renter billing is off.
export const RENTER_PI_PLUS_UNBILLED_PER_DAY = 50;
/**
 * Paid renter plans (Errol, Dec 14 2026 11:19 PM ET: "keep the old prices", Plus $14.99 / Elite $29.99 a month).
 * Kept OUT of PLANS on purpose: renter accounts still resolve to renter_free everywhere PLANS is used, and these are only
 * sellable while the master switch RENTER_PAYWALL_ENABLED is ON (see _shared/renterPaywall.ts). Monthly only at launch.
 * Store ids that must match: App Store / RevenueCat products rhome_plus_monthly, rhome_elite_monthly; RevenueCat entitlements
 * plus, elite (offering renter_plans); Stripe prices via env STRIPE_PRICE_RENTER_PLUS_MONTHLY / STRIPE_PRICE_RENTER_ELITE_MONTHLY
 * (or price_data from monthlyCents when unset).
 */
export type RenterPaidPlanId = 'renter_plus' | 'renter_elite';
export interface RenterPaidPlanDef {
  id: RenterPaidPlanId;
  tier: 'plus' | 'elite';
  label: string;
  monthlyCents: number;
  appleProductId: string;
  dailyRoommateSwipes: number;    // -1 = unlimited
  activeRoommateGroups: number;   // -1 = unlimited
  piPerDay: number;
  piInsight: 'highlights' | 'full';
  compatibilityBreakdown: boolean;
  priority: boolean;
  undoLastSwipe: boolean;
  seeWhoLiked: boolean;
  freeBoostsPerMonth: number;
  /** Length of the plan's free monthly profile boost (hours; 0 = none). Same 24h 'quick' boost the renter boost catalog sells. */
  freeBoostHours: number;
  /** Priority placement: how many places an entitled profile may move up in other renters' decks (0 = none). */
  priorityLift: number;
  filters: 'basic' | 'advanced';
  readReceipts: boolean;
}
/** FINAL split approved by Errol, Dec 14 2026 11:31 PM ET. */
export const RENTER_PAID_PLANS: Record<RenterPaidPlanId, RenterPaidPlanDef> = {
  renter_plus: { id: 'renter_plus', tier: 'plus', label: 'Rhome Plus', monthlyCents: 1499, appleProductId: 'rhome_plus_monthly', dailyRoommateSwipes: 50, activeRoommateGroups: 1, piPerDay: 25, piInsight: 'highlights', compatibilityBreakdown: false, priority: false, undoLastSwipe: false, seeWhoLiked: false, freeBoostsPerMonth: 0, freeBoostHours: 0, priorityLift: 0, filters: 'basic', readReceipts: false },
  renter_elite: { id: 'renter_elite', tier: 'elite', label: 'Rhome Elite', monthlyCents: 2999, appleProductId: 'rhome_elite_monthly', dailyRoommateSwipes: -1, activeRoommateGroups: -1, piPerDay: 200, piInsight: 'full', compatibilityBreakdown: true, priority: true, undoLastSwipe: true, seeWhoLiked: true, freeBoostsPerMonth: 1, freeBoostHours: 24, priorityLift: 3, filters: 'advanced', readReceipts: true },
};
export function renterPaidPlanFor(raw: string | null | undefined): RenterPaidPlanDef | null {
  const r = String(raw ?? '').trim().toLowerCase();
  if (r === 'renter_plus' || r === 'plus') return RENTER_PAID_PLANS.renter_plus;
  if (r === 'renter_elite' || r === 'elite') return RENTER_PAID_PLANS.renter_elite;
  return null;
}

export function renterPiDailyLimit(rawPlan: string | null | undefined): number {
  const key = (rawPlan ?? 'free').toLowerCase();
  if (key === 'plus' && (!RENTER_PAYMENTS_ENABLED || !RENTER_PAID_PLANS_ENABLED)) {
    return RENTER_PI_PLUS_UNBILLED_PER_DAY;
  }
  return RENTER_PI_PER_DAY[key] ?? 5;
}

/**
 * Resolve the effective plan from the DB columns the Edge Functions read
 * (users.role, users.host_type, users.agent_plan, subscriptions.plan). Agents with no plan get
 * Agent Free (Pay Per Use is gone); companies with no active sub keep the old default,
 * Company Starter limits (flagged in build-report.md as a decision for Errol).
 */
export function resolveAccountPlan(f: { role?: string | null; hostType?: string | null; agentPlan?: string | null; subscriptionPlan?: string | null }): PlanId {
  if ((f.role ?? '').toLowerCase() === 'renter') return 'renter_free';
  const ht = (f.hostType ?? '').toLowerCase();
  if (ht === 'agent') return resolvePlanId(f.agentPlan ? (f.agentPlan.startsWith('agent_') ? f.agentPlan : `agent_${f.agentPlan}`) : 'agent_free', 'agent');
  if (ht === 'company') return resolvePlanId(f.subscriptionPlan ? (f.subscriptionPlan.startsWith('company_') ? f.subscriptionPlan : `company_${f.subscriptionPlan}`) : 'company_starter', 'company');
  return resolvePlanId(f.subscriptionPlan ? (f.subscriptionPlan.startsWith('host_') ? f.subscriptionPlan : f.subscriptionPlan) : 'host_free', 'host');
}

/** Legacy ids → new plans. Pay Per Use is removed (most deal-contingent plan) → Agent Free. */
export const LEGACY_PLAN_MAP: Record<string, PlanId> = {
  pay_per_use: 'agent_free', agent_pay_per_use: 'agent_free', agent_free: 'agent_free', agent_none: 'agent_free',
  starter: 'host_starter', pro: 'host_pro', business: 'host_business', free: 'host_free', none: 'host_free',
  agent_starter: 'agent_solo', agent_pro: 'agent_pro', agent_business: 'agent_business',
  company_starter: 'company_starter', company_pro: 'company_pro', company_enterprise: 'company_enterprise',
  plus: 'renter_free', elite: 'renter_free', basic: 'renter_free', renter_plus: 'renter_free', renter_elite: 'renter_free',
};

export function resolvePlanId(raw: string | null | undefined, accountType?: AccountType): PlanId {
  const r = (raw ?? '').trim().toLowerCase();
  if (r in PLANS) return r as PlanId;
  const viaLegacy = LEGACY_PLAN_MAP[r];
  if (viaLegacy && (!accountType || PLANS[viaLegacy].accountType === accountType)) return viaLegacy;
  return defaultPlanFor(accountType ?? 'host');
}

export function defaultPlanFor(t: AccountType): PlanId {
  return t === 'agent' ? 'agent_free' : t === 'company' ? 'company_starter' : t === 'renter' ? 'renter_free' : 'host_free';
}

export function plansFor(t: AccountType): PlanDef[] {
  return Object.values(PLANS).filter((p) => p.accountType === t);
}

/** Renter paid plans (Plus/Elite) are disabled: renters stay free (Legal Art. 12-C/FARE; pricing §5.1). */
export const RENTER_PAID_PLANS_ENABLED = false;

/**
 * Errol's decision, Nov 30 2026 6:54 PM ET (final): flat subscription + fixed-price top-up bundles.
 * No fee may depend on a placement, rental or lease outcome, and nothing is priced per claim.
 * These are compile-time constants, NOT flags: no env var, setting or beta mode can turn them on.
 * The old placementFee.enabled / extraClaimCharges.enabled switches and the platform-access-charge
 * Edge Function were removed (see supabase/migrations/archive/legacy-baseline/20261130000950_remove_outcome_fees.sql).
 * Position to be reviewed by Legal/counsel.
 */
export const OUTCOME_FEES_ENABLED = false as const;
export const PER_CLAIM_CHARGES_ENABLED = false as const;
export const PRICING_FLAG_DEFAULTS = {} as const;

/** Account-type verification for purchases (server check; also used by the client). */
export interface AccountFacts {
  role?: string | null;            // users.role
  hostType?: string | null;        // users.host_type: individual | agent | company
  licenseNumber?: string | null;   // users.license_number (any RE license on file)
  brokerageName?: string | null;
  ownerAttested?: boolean;         // host plans: "I own or manage this property; I'm not acting as a licensed agent"
}

export function accountTypeOf(f: AccountFacts): AccountType {
  const role = (f.role ?? '').toLowerCase();
  if (role === 'renter') return 'renter';
  const ht = (f.hostType ?? '').toLowerCase();
  if (ht === 'agent') return 'agent';
  if (ht === 'company') return 'company';
  return 'host';
}

export function planAllowedForAccount(planId: string, f: AccountFacts): { ok: true; plan: PlanDef } | { ok: false; reason: string } {
  const plan = PLANS[planId as PlanId];
  if (!plan) return { ok: false, reason: 'unknown_plan' };
  if (plan.contractOnly) return { ok: false, reason: 'contract_only' };
  const t = accountTypeOf(f);
  if (plan.accountType === 'renter' || t === 'renter') return { ok: false, reason: 'renters_are_free' };
  if (plan.accountType !== t) return { ok: false, reason: `plan_is_for_${plan.accountType}` };
  if (plan.accountType === 'host') {
    // Stop agents using cheaper host plans: anyone with a license on file is an agent account,
    // and host plans need the owner/manager attestation.
    if (f.licenseNumber && String(f.licenseNumber).trim()) return { ok: false, reason: 'licensed_agents_use_agent_plans' };
    if ((plan.monthlyCents ?? 0) > 0 && !f.ownerAttested) return { ok: false, reason: 'owner_attestation_required' };
  }
  if (plan.accountType === 'agent' && (plan.monthlyCents ?? 0) > 0 && !(f.brokerageName && String(f.brokerageName).trim())) {
    return { ok: false, reason: 'brokerage_required' }; // §B6 #8: bill from the brokerage
  }
  return { ok: true, plan };
}

export const OWNER_ATTESTATION_TEXT = 'I own or manage this property myself. I am not acting as a licensed real estate agent or broker for it.';

export function priceLabel(p: PlanDef, cycle: 'monthly' | 'annual' = 'monthly'): string {
  if (p.monthlyCents === null) return 'Annual contract (quote)';
  if (p.monthlyCents === 0) return 'Free';
  const c = cycle === 'annual' ? p.annualCents! : p.monthlyCents;
  const s = (c / 100).toLocaleString('en-US', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 });
  return cycle === 'annual' ? `$${s}/yr` : `$${s}/mo`;
}


/**
 * Public pricing copy (Errol, Dec 2 2026). Free version for renters and hosts, with
 * optional paid upgrades. Renter payments stay off — do not offer a renter purchase.
 * Never claim renters will never pay.
 */
export const RHOME_FREE_TO_USE_COPY =
  "Rhome is free to use for renters and hosts. Optional paid upgrades are available.";
export const RENTER_FREE_NOW_COPY =
  "Super messages are free during beta: every renter and host can send up to 5 a day (2 a day during the first 24 hours of a new account). Planned paid options — Free during beta · Coming soon: Plus $14.99/mo (3 a week), Elite $29.99/mo (7 a week), and packs of 3 for $2.99 or 10 for $7.99.";
// Kept for existing imports (undo-pass / message-credit refusals). Same renter line as Legal, Dec 7 2026.
export const RENTER_UPGRADES_COMING_COPY =
  "Super messages are free during beta: every renter and host can send up to 5 a day (2 a day during the first 24 hours of a new account). Planned paid options — Free during beta · Coming soon: Plus $14.99/mo (3 a week), Elite $29.99/mo (7 a week), and packs of 3 for $2.99 or 10 for $7.99.";
export const RENTER_UPGRADES_COMING_SHORT = 'Optional upgrades';
export const HOST_START_FREE_COPY =
  'Start free with 1 listing. Upgrade any time for more.';

/** Renter payments stay off until Errol says go. */
export const RENTER_PAYMENTS_ENABLED = false;

/** Wording guard for plan names, Stripe products and UI copy (§B6 #6). */
export function forbiddenPricingWording(text: string): string | null {
  const m = /\b(placements?|placed|commissions?|finder'?s?\s+fees?|success\s+fees?)\b/i.exec(text);
  return m ? m[0] : null;
}
