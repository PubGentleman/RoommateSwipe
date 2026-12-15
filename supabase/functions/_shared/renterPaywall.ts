/**
 * Paid renter plans: ONE pure rule set shared by the app (constants/renterPaywall.ts, services/renterPaywallService.ts)
 * and the Edge Functions (_shared/renterPaywallServer.ts). No Deno / React / network imports, so vitest can load it.
 *
 * Owner's rule (Errol, Dec 14 2026, 11:21 PM ET, final):
 *  - FREE for every renter (whole-apartment AND roommate seekers): browsing apartments and listing details, "I'm Interested"
 *    on ANY listing (entire, room, shared_room), host inquiry chats and any listing-related contact with a host or agent,
 *    subject only to the existing anti-spam daily limits. Renter-to-host contact is NEVER gated.
 *  - PAID (Plus $14.99/mo or Elite $29.99/mo): the roommate-matching tools only:
 *      roommate_swipe  - swiping and liking other renters in the roommate deck, matching, super interests on renters
 *      roommate_chat   - 1:1 renter-to-renter chats (no listing, not support, both sides renters)
 *      groups          - creating, joining, liking / requesting to join, inviting to, and chatting in ROOMMATE groups
 *                        (groups with no host, agent or listing inquiry; host/agent-run groups are host contact, not gated)
 *      pi              - Pi AI matching and chat (deck re-rank, match insight, preference parsing, AI match assistant,
 *                        explain-match, ask-about-profile, AI group suggestions, Pi auto-assembly)
 *      contact_share   - phone numbers / emails in roommate chats (covered by roommate_chat + groups: a free renter
 *                        cannot send in a roommate chat at all; incoming phone/email is masked for free viewers)
 *
 * Master switch: RENTER_PAYWALL_ENABLED, default OFF. Client: EXPO_PUBLIC_RENTER_PAYWALL_ENABLED=true (build-time).
 * Server: public.app_config row key = 'renter_paywall_enabled' (value boolean; missing row = OFF), read by the DB triggers
 * (draft migration) and the Edge Functions. OFF = today's behavior exactly.
 *
 * Entitlement = the REAL stored plan in public.subscriptions, never BETA_MODE:
 *   plan in (plus, elite) AND (status in (active, trialing) OR (status = 'cancelling' AND current_period_end in the future)).
 *   'cancelling' = auto-renew turned off but already paid through the period end (RevenueCat CANCELLATION / Stripe
 *   cancel_at_period_end), so the renter keeps what they paid for. past_due / cancelled / expired / basic = free.
 * Plus vs Elite: FINAL split approved by Errol Dec 14 2026 11:31 PM ET (see RENTER_TIER_LIMITS).
 * Exempt: staff (public.admin_users), and every non-renter account (hosts, agents, companies: host plans unchanged).
 */

import { RENTER_PAID_PLANS, type RenterPaidPlanDef } from './pricing.ts';

export const RENTER_PAYWALL_CONFIG_KEY = 'renter_paywall_enabled';
export const RENTER_PLAN_REQUIRED_CODE = 'renter_plan_required';
/** Marker the DB triggers put in the error message + hint so the app recognizes it without parsing wording. */
export const RENTER_PLAN_REQUIRED_MARKER = 'rhome_renter_plan_required';
export const RENTER_GROUP_LIMIT_MARKER = 'rhome_renter_group_limit';
export const RENTER_SWIPE_LIMIT_MARKER = 'rhome_renter_swipe_limit';

export type RenterFeature = 'roommate_swipe' | 'roommate_chat' | 'groups' | 'pi' | 'contact_share';
export type RenterTier = 'free' | 'plus' | 'elite';
export type PaidRenterTier = Exclude<RenterTier, 'free'>;

export const RENTER_FEATURES: readonly RenterFeature[] = ['roommate_swipe', 'roommate_chat', 'groups', 'pi', 'contact_share'];

/** Every gated feature opens at Plus; Elite raises the limits (see RENTER_TIER_LIMITS). */
export const RENTER_FEATURE_MIN_TIER: Record<RenterFeature, PaidRenterTier> = {
  roommate_swipe: 'plus',
  roommate_chat: 'plus',
  groups: 'plus',
  pi: 'plus',
  contact_share: 'plus',
};

export const RENTER_FEATURE_LABEL: Record<RenterFeature, string> = {
  roommate_swipe: 'Roommate swiping and matching',
  roommate_chat: 'Roommate chats',
  groups: 'Roommate groups',
  pi: 'Pi AI matching and chat',
  contact_share: 'Sharing phone numbers and emails in roommate chats',
};

/** Prices and limits live in pricing.ts (single source of truth). */
export const RENTER_PLAN_PRICES: Record<PaidRenterTier, { label: string; monthlyCents: number; display: string }> = {
  plus: priceRow(RENTER_PAID_PLANS.renter_plus),
  elite: priceRow(RENTER_PAID_PLANS.renter_elite),
};
function priceRow(d: RenterPaidPlanDef) {
  return { label: d.label, monthlyCents: d.monthlyCents, display: '$' + (d.monthlyCents / 100).toFixed(2) };
}

export type TierLimits = Omit<RenterPaidPlanDef, 'id' | 'tier' | 'label' | 'monthlyCents' | 'appleProductId' | 'piInsight' | 'filters'> & { piInsight: 'none' | 'highlights' | 'full'; filters: 'none' | 'basic' | 'advanced' };
const limitsOf = ({ id: _i, tier: _t, label: _l, monthlyCents: _m, appleProductId: _a, ...rest }: RenterPaidPlanDef): TierLimits => rest;
/** FINAL Plus vs Elite split (Errol, Dec 14 2026 11:31 PM ET). -1 = unlimited. Values come from pricing.ts RENTER_PAID_PLANS. */
export const RENTER_TIER_LIMITS: Record<RenterTier, TierLimits> = {
  free: { dailyRoommateSwipes: 0, activeRoommateGroups: 0, piPerDay: 0, piInsight: 'none', compatibilityBreakdown: false, priority: false, undoLastSwipe: false, seeWhoLiked: false, freeBoostsPerMonth: 0, filters: 'none', readReceipts: false },
  plus: limitsOf(RENTER_PAID_PLANS.renter_plus),
  elite: limitsOf(RENTER_PAID_PLANS.renter_elite),
};

/** Elite-only extras (gated to Elite when the switch is ON). */
export type EliteExtra = 'see_who_liked' | 'undo_last_swipe' | 'advanced_filters' | 'compatibility_breakdown' | 'read_receipts' | 'monthly_boost' | 'priority';
export function canUseEliteExtra(access: RenterAccess, extra: EliteExtra): boolean {
  if (!access.gated) return true;
  const l = RENTER_TIER_LIMITS[access.tier];
  switch (extra) {
    case 'see_who_liked': return l.seeWhoLiked;
    case 'undo_last_swipe': return l.undoLastSwipe;
    case 'advanced_filters': return l.filters === 'advanced';
    case 'compatibility_breakdown': return l.compatibilityBreakdown;
    case 'read_receipts': return l.readReceipts;
    case 'monthly_boost': return l.freeBoostsPerMonth > 0;
    case 'priority': return l.priority;
  }
}

/** Daily roommate swipe cap while ON (null = not applied; -1 = unlimited). */
export function paywalledDailySwipeLimit(access: RenterAccess): number | null {
  if (!access.gated) return null;
  return RENTER_TIER_LIMITS[access.tier].dailyRoommateSwipes;
}

export const RENTER_PLAN_FEATURES: Record<PaidRenterTier, string[]> = {
  plus: [
    '50 roommate swipes a day',
    'Unlimited matches and roommate chats, including sharing your phone number or email',
    'Create or join 1 active roommate group, with group chat',
    'Pi AI matching and chat: 25 requests a day, with match highlights',
    'Basic filters: budget, move-in date, neighborhood',
  ],
  elite: [
    'Everything in Plus, with unlimited swipes and undo on your last swipe',
    'See who liked you',
    'Unlimited roommate groups',
    'Pi with full insights and the compatibility breakdown: 200 requests a day',
    'Priority placement in the roommate deck',
    '1 free profile boost a month',
    'Advanced filters: verified only, lifestyle, pets, schedule',
    'Read receipts',
  ],
};

const PAID = new Set(['plus', 'elite', 'renter_plus', 'renter_elite']);

/** Stored subscription -> tier. Never reads BETA_MODE. */
export function renterTierFromSubscription(
  plan: string | null | undefined,
  status: string | null | undefined,
  currentPeriodEnd?: string | null,
  now: number = Date.now(),
): RenterTier {
  const p = String(plan ?? '').trim().toLowerCase();
  if (!PAID.has(p)) return 'free';
  const s = String(status ?? '').trim().toLowerCase();
  const tier: PaidRenterTier = p.endsWith('elite') ? 'elite' : 'plus';
  if (s === 'active' || s === 'trialing') return tier;
  if (s === 'cancelling') {
    if (!currentPeriodEnd) return tier;
    const t = Date.parse(currentPeriodEnd);
    return Number.isFinite(t) && t > now ? tier : 'free';
  }
  return 'free';
}

export interface RenterAccessInput {
  paywallEnabled: boolean;
  role: string | null | undefined;
  isStaff?: boolean;
  plan?: string | null;
  status?: string | null;
  currentPeriodEnd?: string | null;
  now?: number;
}

export type RenterAccess = {
  /** true when the paywall applies to this account (switch ON, renter, not staff). */
  gated: boolean;
  tier: RenterTier;
  exempt: null | 'paywall_off' | 'not_renter' | 'staff';
};

export function resolveRenterAccess(i: RenterAccessInput): RenterAccess {
  const tier = renterTierFromSubscription(i.plan, i.status, i.currentPeriodEnd, i.now);
  if (!i.paywallEnabled) return { gated: false, tier, exempt: 'paywall_off' };
  if (String(i.role ?? 'renter').toLowerCase() !== 'renter') return { gated: false, tier, exempt: 'not_renter' };
  if (i.isStaff) return { gated: false, tier, exempt: 'staff' };
  return { gated: true, tier, exempt: null };
}

const TIER_ORDER: RenterTier[] = ['free', 'plus', 'elite'];
const RANK = (t: RenterTier) => TIER_ORDER.indexOf(t);

export function canUseRenterFeature(access: RenterAccess, feature: RenterFeature): { allowed: boolean; requiredTier: PaidRenterTier | null } {
  if (!access.gated) return { allowed: true, requiredTier: null };
  const need = RENTER_FEATURE_MIN_TIER[feature];
  return RANK(access.tier) >= RANK(need) ? { allowed: true, requiredTier: null } : { allowed: false, requiredTier: need };
}

/** Pi per-day cap while the paywall is ON (null = paywall not applied: callers keep their existing cap). */
export function paywalledPiDailyLimit(access: RenterAccess): number | null {
  if (!access.gated) return null;
  return RENTER_TIER_LIMITS[access.tier].piPerDay;
}

/** Whether a renter at this tier may join/create one more roommate group, given how many active ones they have. */
export function canAddRoommateGroup(access: RenterAccess, activeRoommateGroups: number): boolean {
  if (!access.gated) return true;
  const lim = RENTER_TIER_LIMITS[access.tier].activeRoommateGroups;
  return lim === -1 || activeRoommateGroups < lim;
}

export function renterPlanRequiredMessage(feature: RenterFeature): string {
  return `${RENTER_FEATURE_LABEL[feature]} need a Rhome Plus or Elite plan. Browsing apartments and messaging hosts stay free.`;
}

/** Recognizes the gate from a DB trigger error, an Edge Function 402 body, or the client-side error. */
export function isRenterPlanRequiredError(e: any): boolean {
  if (!e) return false;
  if (e.code === RENTER_PLAN_REQUIRED_CODE || e.name === 'RenterPlanRequiredError') return true;
  const parts = [e.message, e.hint, e.details, e.error, e?.context?.code, e?.body?.code].map((x) => String(x ?? '')).join(' ');
  return parts.includes(RENTER_PLAN_REQUIRED_MARKER) || parts.includes(RENTER_PLAN_REQUIRED_CODE);
}

export function isRenterSwipeLimitError(e: any): boolean {
  if (!e) return false;
  const parts = [e.message, e.hint, e.details].map((x) => String(x ?? '')).join(' ');
  return parts.includes(RENTER_SWIPE_LIMIT_MARKER);
}

export function isRenterGroupLimitError(e: any): boolean {
  if (!e) return false;
  const parts = [e.message, e.hint, e.details].map((x) => String(x ?? '')).join(' ');
  return parts.includes(RENTER_GROUP_LIMIT_MARKER);
}

/** Chat classification shared by the client gate and documented twin of the SQL trigger (never gate host contact). */
export interface RenterChatFacts {
  hasListing?: boolean;
  isSupport?: boolean;
  isGroup?: boolean;
  groupHasHost?: boolean;
  selfRole?: string | null;
  otherRole?: string | null;
  selfHostType?: string | null;
  otherHostType?: string | null;
}
export function isRoommateChat(f: RenterChatFacts): boolean {
  if (f.hasListing || f.isSupport) return false;
  if (f.isGroup) return !f.groupHasHost;
  const hostish = (r?: string | null, h?: string | null) => r === 'host' || r === 'agent' || r === 'company' || (!!h && h !== 'individual' && h !== 'none');
  if (hostish(f.selfRole, f.selfHostType) || hostish(f.otherRole, f.otherHostType)) return false;
  return f.selfRole === 'renter' && f.otherRole === 'renter';
}
