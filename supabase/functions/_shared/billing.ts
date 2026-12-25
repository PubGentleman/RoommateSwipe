/**
 * Shared server-side billing helpers (Stripe + RevenueCat functions). Dec 1 2026 payments fix.
 *
 * - The browser/app NEVER supplies a price. Plans are resolved against the catalog in pricing.ts
 *   and amounts come from there (or from STRIPE_PRICE_<PLAN>_<CYCLE> env price ids we set).
 * - Live subscriptions table stores short plan names (basic|plus|elite|starter|pro|business);
 *   the catalog uses account-typed ids (host_starter, agent_solo, company_pro ...). livePlanFor()
 *   is the only mapping between the two.
 * - Stripe customer ids live on public.subscriptions.stripe_customer_id (not client-readable).
 */
import { PLANS, LEGACY_PLAN_MAP, resolvePlanId, planAllowedForAccount, forbiddenPricingWording, type PlanDef, type PlanId, renterPaidPlanFor, type RenterPaidPlanDef } from './pricing.ts';
import { renterDayPassEnabled, messageCreditsEnabled } from './renterMonetization.ts';
import { readRoleRow, RENTER_PLAN_TABLE, isMissingRelationError } from './renterPaywallServer.ts';
import { countsAsRenterForRoommateGates } from './renterPaywall.ts';

export type BillingCycle = 'monthly' | '3month' | 'annual';
export const BILLING_CYCLES: BillingCycle[] = ['monthly', '3month', 'annual'];
export type LivePlan = 'plus' | 'elite' | 'starter' | 'pro' | 'business';

const TIER_BY_SUFFIX: Record<string, LivePlan> = { starter: 'starter', solo: 'starter', pro: 'pro', business: 'business' };

/** Catalog / legacy plan id -> value stored in subscriptions.plan. null = not a paid plan we can store. */
export function livePlanFor(raw: string | null | undefined): LivePlan | null {
  const r = (raw ?? '').trim().toLowerCase();
  if (r === 'plus' || r === 'elite') return r;           // legacy renter rows (beta); renters are not sold new plans
  if (r === 'starter' || r === 'pro' || r === 'business') return r;
  const def = PLANS[r as PlanId];
  if (!def || def.contractOnly || !def.monthlyCents) return null;
  const suffix = r.slice(r.lastIndexOf('_') + 1);
  return TIER_BY_SUFFIX[suffix] ?? null;
}

/** Stripe subscription status -> subscriptions.status. null = ignore the event (no entitlement decision). */
export function mapStripeStatus(status: string, cancelAtPeriodEnd: boolean): 'active' | 'cancelling' | 'trialing' | 'past_due' | 'cancelled' | null {
  switch (status) {
    case 'active': return cancelAtPeriodEnd ? 'cancelling' : 'active';
    case 'trialing': return cancelAtPeriodEnd ? 'cancelling' : 'trialing';
    case 'past_due':
    case 'unpaid':
    case 'paused': return 'past_due';
    case 'canceled': return 'cancelled';
    case 'incomplete_expired': return 'cancelled';
    default: return null; // incomplete: nothing paid yet
  }
}

export function intervalFor(cycle: BillingCycle): { interval: 'month' | 'year'; interval_count: number } {
  if (cycle === 'annual') return { interval: 'year', interval_count: 1 };
  if (cycle === '3month') return { interval: 'month', interval_count: 3 };
  return { interval: 'month', interval_count: 1 };
}

export function cycleCentsFor(def: PlanDef, cycle: BillingCycle): number {
  const monthly = def.monthlyCents ?? 0;
  if (!monthly) return 0;
  if (cycle === 'annual') return def.annualCents ?? monthly * 10; // 2 months free
  if (cycle === '3month') return Math.round(monthly * 3 * 0.9);
  return monthly;
}

export function cycleFromStripeSubscription(sub: any): BillingCycle {
  const m = String(sub?.metadata?.billing_cycle ?? '');
  if ((BILLING_CYCLES as string[]).includes(m)) return m as BillingCycle;
  const rec = sub?.items?.data?.[0]?.price?.recurring ?? sub?.items?.data?.[0]?.plan;
  if (rec?.interval === 'year') return 'annual';
  if (rec?.interval === 'month' && Number(rec.interval_count) === 3) return '3month';
  return 'monthly';
}

export function periodEndFromStripeSubscription(sub: any): string | null {
  const sec = sub?.current_period_end ?? sub?.items?.data?.[0]?.current_period_end;
  return typeof sec === 'number' && Number.isFinite(sec) ? new Date(sec * 1000).toISOString() : null;
}

/** Optional pre-created Stripe price (still server-chosen): STRIPE_PRICE_HOST_STARTER_MONTHLY etc. */
export function staticPriceId(planId: string, cycle: BillingCycle): string | undefined {
  const cycleKey = cycle === 'annual' ? 'ANNUAL' : cycle === '3month' ? '3MONTH' : 'MONTHLY';
  const v = (globalThis as any).Deno?.env.get(`STRIPE_PRICE_${planId.toUpperCase()}_${cycleKey}`);
  return v && v.startsWith('price_') ? v : undefined;
}

export class PurchaseError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

/** Renter a-la-carte purchase-type names (aliases). Live types: 'undo_pass' (24-Hour Pass) and 'message_credit'. */
export const DAY_PASS_PURCHASE_TYPES: readonly string[] = ['undo_pass', 'undo', '24hr_pass', '24h_pass', '24_hour_undo_pass', 'day_pass'];
export const MESSAGE_CREDIT_PURCHASE_TYPES: readonly string[] = ['message_credit', 'message_credits', 'message_pack', 'chat_pack'];
/** Old single Super Interest SKU: replaced by super_interest_pack (draft 75). Always refused. */
export const LEGACY_SUPER_INTEREST_TYPES: readonly string[] = ['super_interest', 'super_interests'];
export const RENTER_ONE_OFF_PURCHASE_TYPES: readonly string[] = [...DAY_PASS_PURCHASE_TYPES, ...LEGACY_SUPER_INTEREST_TYPES, ...MESSAGE_CREDIT_PURCHASE_TYPES];

const norm = (type: string | null | undefined) => String(type ?? '').trim().toLowerCase();

export function isRenterOneOffPurchaseType(type: string | null | undefined): boolean {
  return RENTER_ONE_OFF_PURCHASE_TYPES.includes(norm(type));
}

/** Canonical purchase type for create-checkout-session: 'undo_pass' | 'message_credit' | the input unchanged. */
export function canonicalRenterPurchaseType(type: string | null | undefined): string {
  const t = norm(type);
  if (DAY_PASS_PURCHASE_TYPES.includes(t)) return 'undo_pass';
  if (MESSAGE_CREDIT_PURCHASE_TYPES.includes(t)) return 'message_credit';
  return String(type ?? '');
}

/** 403 for a renter a-la-carte type that is not on sale (switched off, or the retired single Super Interest); otherwise null. */
export function refuseRenterOneOffPurchase(type: string | null | undefined): PurchaseError | null {
  const t = norm(type);
  if (LEGACY_SUPER_INTEREST_TYPES.includes(t)) return new PurchaseError('Buy Super Interest packs under Boost your profile.', 403);
  if (DAY_PASS_PURCHASE_TYPES.includes(t)) return renterDayPassEnabled() ? null : new PurchaseError('The 24-Hour Pass is not on sale right now.', 403);
  if (MESSAGE_CREDIT_PURCHASE_TYPES.includes(t)) return messageCreditsEnabled() ? null : new PurchaseError('Message credits are not on sale right now.', 403);
  return null;
}

/**
 * Resolve what the caller is allowed to buy. `body.plan` is only a NAME; it must be a paid, non-contract
 * catalog plan that matches the caller's account type. Client-supplied planType/priceId/amount are ignored.
 * `admin` is a service-role client (the user is already authenticated by the caller).
 */
export async function resolvePurchase(admin: any, userId: string, body: any): Promise<{ def: PlanDef; plan: LivePlan; cycle: BillingCycle; attestNow: boolean }> {
  const rawPlan = String(body?.plan ?? '').trim().toLowerCase();
  const def = (PLANS as Record<string, PlanDef>)[rawPlan] ?? (rawPlan in LEGACY_PLAN_MAP ? PLANS[resolvePlanId(rawPlan)] : undefined);
  if (!rawPlan || !def) throw new PurchaseError('Unsupported plan');
  if (def.accountType === 'renter') throw new PurchaseError('Rhome is free to use for renters. Free includes 0 Super Interests a month. Plus ($14.99/mo) includes 2 Super Interests a month, and Elite ($29.99/mo) includes 5 Super Interests a month. Included Super Interests reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99.');
  if (def.contractOnly) throw new PurchaseError('This plan is a custom contract. Please contact us.');
  const cycle = String(body?.billingCycle ?? 'monthly') as BillingCycle;
  if (!(BILLING_CYCLES as string[]).includes(cycle)) throw new PurchaseError(`Unsupported billing cycle: ${cycle}`);
  const plan = livePlanFor(def.id);
  if (!plan || !def.monthlyCents) throw new PurchaseError(`Unsupported plan: ${def.id}`);
  if (forbiddenPricingWording(def.label)) throw new PurchaseError('catalog wording', 500);

  const { data: acct } = await admin.from('users')
    .select('role, host_type, brokerage_name, owner_attested_at').eq('id', userId).maybeSingle();
  const { data: lic } = await admin.from('license_records').select('license_number').eq('user_id', userId).maybeSingle();
  const wantsAttest = body?.ownerAttested === true;
  const allowed = planAllowedForAccount(def.id, {
    role: acct?.role, hostType: acct?.host_type, licenseNumber: lic?.license_number ?? null,
    brokerageName: acct?.brokerage_name, ownerAttested: !!acct?.owner_attested_at || wantsAttest,
  });
  if (!allowed.ok) throw new PurchaseError(`Plan not available for this account: ${allowed.reason}`, 403);

  // Never stack a second paid subscription on top of an existing one (Stripe or app-store).
  const { data: sub } = await admin.from('subscriptions').select('plan, status, stripe_subscription_id, current_period_end').eq('user_id', userId).maybeSingle();
  if (sub && sub.plan !== 'basic' && ['active', 'trialing', 'cancelling', 'past_due'].includes(sub.status)
      && (!sub.current_period_end || new Date(sub.current_period_end).getTime() > Date.now())) {
    throw new PurchaseError('You already have an active subscription. Use Manage billing to change or cancel it.', 409);
  }
  return { def, plan, cycle, attestNow: wantsAttest && !acct?.owner_attested_at && def.accountType === 'host' };
}

/** Stripe customer for this user: stored id, else a customer we created for this user, else a new one. */
export async function ensureStripeCustomer(admin: any, stripe: any, user: { id: string; email: string }, attestNow = false): Promise<string> {
  if (attestNow) await admin.from('users').update({ owner_attested_at: new Date().toISOString() }).eq('id', user.id);
  const { data: row } = await admin.from('subscriptions').select('stripe_customer_id').eq('user_id', user.id).maybeSingle();
  if (row?.stripe_customer_id) return row.stripe_customer_id as string;
  let customerId: string | undefined;
  const existing = await stripe.customers.list({ email: user.email, limit: 10 });
  customerId = existing.data.find((c: any) => c?.metadata?.supabase_user_id === user.id)?.id;
  if (!customerId) {
    const created = await stripe.customers.create({ email: user.email, metadata: { supabase_user_id: user.id } });
    customerId = created.id as string;
  }
  await linkStripeCustomer(admin, user.id, customerId);
  return customerId!;
}

/** Store the Stripe customer id on the user's subscriptions row (no plan change). Never overwrites a different id. */
export async function linkStripeCustomer(admin: any, userId: string, customerId: string): Promise<'linked' | 'already' | 'conflict'> {
  const { data: row } = await admin.from('subscriptions').select('stripe_customer_id').eq('user_id', userId).maybeSingle();
  if (row) {
    if (row.stripe_customer_id === customerId) return 'already';
    if (row.stripe_customer_id) return 'conflict';
    const { error } = await admin.from('subscriptions').update({ stripe_customer_id: customerId, updated_at: new Date().toISOString() }).eq('user_id', userId).is('stripe_customer_id', null);
    if (error) throw error;
    return 'linked';
  }
  const { error } = await admin.from('subscriptions').insert({ user_id: userId, plan: 'basic', status: 'active', stripe_customer_id: customerId });
  if (error) throw error;
  return 'linked';
}

/**
 * Paid renter plans (Plus / Elite) on the web via Stripe. Only explicit ids renter_plus / renter_elite reach this path, and
 * only while the master switch is ON (public.app_config renter_paywall_enabled). With the switch OFF the refusal is exactly
 * the old one, so behavior is unchanged. Monthly only. Price comes from pricing.ts RENTER_PAID_PLANS (never the client).
 */
export const RENTER_PLAN_CHECKOUT_IDS: readonly string[] = ['renter_plus', 'renter_elite'];
export function isRenterPlanCheckout(body: any): boolean {
  return RENTER_PLAN_CHECKOUT_IDS.includes(String(body?.plan ?? '').trim().toLowerCase());
}
export const RENTERS_FREE_REFUSAL = 'Rhome is free to use for renters. Free includes 0 Super Interests a month. Plus ($14.99/mo) includes 2 Super Interests a month, and Elite ($29.99/mo) includes 5 Super Interests a month. Included Super Interests reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99.';

export async function resolveRenterPurchase(admin: any, userId: string, body: any, paywallOn: boolean): Promise<{ def: RenterPaidPlanDef; plan: 'plus' | 'elite'; cycle: 'monthly' }> {
  const def = renterPaidPlanFor(String(body?.plan ?? ''));
  if (!def || !isRenterPlanCheckout(body)) throw new PurchaseError('Unsupported plan');
  if (!paywallOn) throw new PurchaseError(RENTERS_FREE_REFUSAL);
  const cycle = String(body?.billingCycle ?? 'monthly');
  if (cycle !== 'monthly') throw new PurchaseError('Renter plans are billed monthly.');
  // Renters, or hosts who opted into a roommate profile (draft 191; works before that column exists).
  const { data: acct } = await readRoleRow(admin, userId);
  if (!countsAsRenterForRoommateGates(acct)) throw new PurchaseError('Plus and Elite are renter plans. Switch to a renter account to buy one.', 403);
  // Draft 03: the renter plan has its own row (renter_plan_subscriptions), so a host plan on public.subscriptions no longer
  // blocks it (a host on a paid host plan who opted into a roommate profile can hold Plus / Elite too). Only a live RENTER
  // plan blocks a second one. Before 03 exists, the old single-row rule applies (any paid plan blocks).
  const live = (r: any) => !!r && r.plan !== 'basic' && ['active', 'trialing', 'cancelling', 'past_due'].includes(r.status)
    && (!r.current_period_end || new Date(r.current_period_end).getTime() > Date.now());
  const [{ data: sub }, rp] = await Promise.all([
    admin.from('subscriptions').select('plan, status, current_period_end').eq('user_id', userId).maybeSingle(),
    admin.from(RENTER_PLAN_TABLE).select('plan, status, current_period_end').eq('user_id', userId).maybeSingle(),
  ]);
  const tableMissing = !!rp?.error && isMissingRelationError(rp.error);
  if (rp?.error && !tableMissing) throw new PurchaseError('Could not check your current plan. Please try again.', 503);
  if (live(rp?.data)) throw new PurchaseError('You already have Rhome ' + (rp.data.plan === 'elite' ? 'Elite' : 'Plus') + '. Use Manage billing to change or cancel it.', 409);
  const legacyRenter = !!sub && ['plus', 'elite', 'renter_plus', 'renter_elite'].includes(String(sub.plan));
  if (live(sub) && (tableMissing || legacyRenter)) {
    throw new PurchaseError('You already have an active subscription. Use Manage billing to change or cancel it.', 409);
  }
  return { def, plan: def.tier, cycle: 'monthly' };
}
