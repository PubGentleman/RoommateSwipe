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
import { PLANS, LEGACY_PLAN_MAP, resolvePlanId, planAllowedForAccount, forbiddenPricingWording, RENTER_PAYMENTS_ENABLED, RENTER_UPGRADES_COMING_COPY, type PlanDef, type PlanId } from './pricing.ts';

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

/** A-la-carte renter SKUs (undo pass, Super Interest, message credit). Not for sale until Errol says go. */
export const RENTER_ONE_OFF_PURCHASE_TYPES: readonly string[] = [
  'undo_pass', 'undo', '24hr_pass', '24h_pass', '24_hour_undo_pass',
  'super_interest', 'super_interests',
  'message_credit', 'message_pack', 'chat_pack',
];

export function isRenterOneOffPurchaseType(type: string | null | undefined): boolean {
  return RENTER_ONE_OFF_PURCHASE_TYPES.includes(String(type ?? '').trim().toLowerCase());
}

/** 403 if this is a renter one-off and renter payments are off; otherwise null. */
export function refuseRenterOneOffPurchase(type: string | null | undefined): PurchaseError | null {
  if (RENTER_PAYMENTS_ENABLED) return null;
  if (!isRenterOneOffPurchaseType(type)) return null;
  return new PurchaseError(RENTER_UPGRADES_COMING_COPY, 403);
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
  if (def.accountType === 'renter') throw new PurchaseError('Rhome is free to use for renters. Renters can buy optional upgrades such as Super Interests and boosts. Every renter also gets 1 free Super Interest each week. Prices are shown before you buy.');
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
