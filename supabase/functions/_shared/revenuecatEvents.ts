/**
 * RevenueCat webhook event processing (auth is checked by the caller, revenuecat-webhook/index.ts).
 * Dec 1 2026 payments fix: subscription state goes through the service-role RPC
 * public.apply_provider_subscription (the only writer of subscriptions + users.premium_until/
 * agent_plan/host_plan). `app_user_id` must be the Supabase auth user id (RevenueCat.logIn(user.id)).
 */
import { livePlanFor, type LivePlan } from './billing.ts';
import { RENTER_PAID_PLANS } from './pricing.ts';
import { getSuperMessagePack } from './superMessageCatalog.ts';

export type RcResult = { status: number; body: Record<string, unknown> };
const ok = (extra: Record<string, unknown> = {}): RcResult => ({ status: 200, body: { ok: true, ...extra } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Paid renter plans (draft 03): entitlements plus / elite and their App Store products go to renter_plan_subscriptions
// (public.apply_renter_plan_subscription), never to subscriptions, so they can sit next to a host plan.
export const RENTER_ENTITLEMENTS: Record<string, 'plus' | 'elite'> = { plus: 'plus', elite: 'elite' };
export const RENTER_PRODUCTS: Record<string, 'plus' | 'elite'> = {
  [RENTER_PAID_PLANS.renter_plus.appleProductId]: 'plus',
  [RENTER_PAID_PLANS.renter_elite.appleProductId]: 'elite',
};

// entitlement id -> stored plan on subscriptions (host / agent / company plans). Keeps the ids the app/dashboard already use.
const ENTITLEMENT_PLAN: Record<string, { plan: LivePlan; host: boolean }> = {
  host_starter: { plan: 'starter', host: true },
  host_pro: { plan: 'pro', host: true },
  host_business: { plan: 'business', host: true },
  host_agent_starter: { plan: 'starter', host: true },
  host_agent_pro: { plan: 'pro', host: true },
  host_agent_business: { plan: 'business', host: true },
  host_company_starter: { plan: 'starter', host: true },
  host_company_pro: { plan: 'pro', host: true },
};
const TIER_ORDER: LivePlan[] = ['plus', 'elite', 'starter', 'pro', 'business'];   // lowest -> highest
const rank = (p: LivePlan) => TIER_ORDER.indexOf(p);

const ACTIVATE = ['INITIAL_PURCHASE', 'RENEWAL', 'PRODUCT_CHANGE', 'UNCANCELLATION', 'SUBSCRIPTION_EXTENDED'];

export async function handleRevenueCatEvent(body: any, admin: any): Promise<RcResult> {
  const event = body?.event;
  const type: string = event?.type || body?.type || '';
  if (!event || !type) return { status: 400, body: { error: 'bad payload' } };
  if (type === 'TEST') return ok({ test: true });

  const claimId = `revenuecat:${event.id ?? `${type}:${event.app_user_id}:${event.event_timestamp_ms}`}`;
  const claim = await admin.from('stripe_processed_events').insert({ event_id: claimId, event_type: `revenuecat.${type}` });
  if (claim.error) {
    if ((claim.error as any).code === '23505') return ok({ deduped: true });
    console.error('revenuecat claim failed', claim.error);
    return { status: 500, body: { error: 'event ledger failed' } };
  }
  const release = async () => { await admin.from('stripe_processed_events').delete().eq('event_id', claimId); };
  try {
    const r = await process(type, event, admin);
    if (r.status >= 500) await release();
    return r;
  } catch (err) {
    if ((err as any)?.permanent) return ok({ event: type, skipped: 'user_not_found' });   // keep the claim: retrying cannot help
    console.error('revenuecat event failed', type, (err as any)?.message ?? err);
    await release();
    return { status: 500, body: { error: 'processing failed' } };
  }
}

async function process(type: string, event: any, admin: any): Promise<RcResult> {
  const candidates: string[] = [event.app_user_id, event.original_app_user_id, ...(Array.isArray(event.aliases) ? event.aliases : [])].filter(Boolean);
  const userId = candidates.find((c) => UUID.test(String(c)));
  if (!userId) return ok({ skipped: 'no_supabase_user' });   // anonymous / unknown id

  const ents: string[] = [...(Array.isArray(event.entitlement_ids) ? event.entitlement_ids : []), ...(event.entitlement_id ? [event.entitlement_id] : [])];
  let best: { plan: LivePlan; host: boolean } | null = null;
  let renterBest: 'plus' | 'elite' | null = null;
  for (const e of ents) {
    const r = RENTER_ENTITLEMENTS[String(e)];
    if (r) { if (renterBest !== 'elite') renterBest = r; continue; }
    const m = ENTITLEMENT_PLAN[String(e)];
    if (m && (!best || rank(m.plan) > rank(best.plan))) best = m;
  }
  const productId = String((type === 'PRODUCT_CHANGE' && event.new_product_id) ? event.new_product_id : (event.product_id ?? ''));
  const superPack = getSuperMessagePack(productId);
  if (superPack && (type === 'NON_RENEWING_PURCHASE' || type === 'INITIAL_PURCHASE')) {
    const provider = String(event.store || '').toUpperCase() === 'PLAY_STORE' ? 'google' : 'apple';
    const idem = `rc:${String(event.transaction_id || event.id || Date.now())}`;
    const { data, error } = await admin.rpc('grant_super_message_pack_credits', {
      p_user_id: userId,
      p_pack_id: superPack.id,
      p_quantity: superPack.credits,
      p_amount_cents: superPack.priceCents,
      p_provider: provider,
      p_idempotency_key: idem,
    });
    if (error) throw error;
    return ok({ event: type, applied: { super_message_pack: superPack.id, result: data } });
  }

  const productRenter = RENTER_PRODUCTS[productId] ?? null;

  // Renter plan events (Plus / Elite) never touch subscriptions / host plans.
  if (!best) {
    if (renterBest || productRenter) return processRenterPlan(type, event, admin, userId, renterBest ?? productRenter, productId);
    if (ents.length === 0 && productId && await isRevenueCatRenterProduct(admin, userId, productId)) {
      return processRenterPlan(type, event, admin, userId, null, productId);
    }
  }
  const hostResult = await processHostPlan(type, event, admin, userId, best);
  if (best && renterBest) {
    const r = await processRenterPlan(type, event, admin, userId, renterBest, productId);
    return { status: Math.max(hostResult.status, r.status), body: { ...hostResult.body, renter: r.body } };
  }
  return hostResult;
}

/** Host / agent / company plans on public.subscriptions (unchanged behavior). */
async function processHostPlan(type: string, event: any, admin: any, userId: string, best: { plan: LivePlan; host: boolean } | null): Promise<RcResult> {

  const { data: row } = await admin.from('subscriptions').select('plan, status, stripe_subscription_id, current_period_end').eq('user_id', userId).maybeSingle();
  const paidNow = row && row.plan !== 'basic' && ['active', 'trialing', 'cancelling', 'past_due'].includes(row.status);
  if (row?.stripe_subscription_id && paidNow) return ok({ skipped: 'stripe_managed' });   // never let the app store override a Stripe subscription

  // A stale Stripe subscription id from an earlier, ended Stripe plan must not make this app-store subscriber look Stripe-managed.
  if (row?.stripe_subscription_id && !paidNow && ACTIVATE.includes(type)) {
    await admin.from('subscriptions').update({ stripe_subscription_id: null, updated_at: new Date().toISOString() }).eq('user_id', userId);
  }

  const expMs = typeof event.expiration_at_ms === 'number' ? event.expiration_at_ms : null;
  const periodEnd = expMs ? new Date(expMs).toISOString() : null;

  if (type === 'EXPIRATION') {
    await apply(admin, userId, 'basic', 'cancelled', null, null, false);
    await admin.from('host_subscriptions').update({ status: 'expired', expires_at: periodEnd ?? new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('user_id', userId).eq('provider', 'revenuecat');
    return ok({ event: type, applied: 'basic' });
  }

  // Everything else needs a paid plan: from the entitlements on the event, else the plan already stored for this app-store subscriber.
  const plan: LivePlan | null = best?.plan ?? (paidNow ? livePlanFor(row.plan) : null);
  if (!plan) return ok({ event: type, skipped: 'no_paid_entitlement' });
  const host = best ? best.host : await wasHost(admin, userId);

  if (ACTIVATE.includes(type)) {
    if (expMs && expMs < Date.now()) return ok({ event: type, skipped: 'already_expired' });
    await apply(admin, userId, plan, 'active', 'monthly', periodEnd, false);
    await mirrorHost(admin, userId, plan, 'active', periodEnd, host);
    return ok({ event: type, applied: plan });
  }
  if (type === 'CANCELLATION') {
    // Auto-renew turned off: entitled until the period ends.
    const live = !expMs || expMs > Date.now();
    await apply(admin, userId, live ? plan : 'basic', live ? 'cancelling' : 'cancelled', live ? 'monthly' : null, periodEnd, live);
    await mirrorHost(admin, userId, plan, live ? 'active' : 'expired', periodEnd, host);
    return ok({ event: type, applied: live ? plan : 'basic' });
  }
  if (type === 'BILLING_ISSUE' || type === 'SUBSCRIPTION_PAUSED') {
    await apply(admin, userId, plan, 'past_due', 'monthly', periodEnd, false);
    await mirrorHost(admin, userId, plan, 'active', periodEnd, host);
    return ok({ event: type, applied: plan, status: 'past_due' });
  }
  return ok({ event: type, ignored: true });
}

/** Renter plan row exists, came from the App Store, and was bought as this product (events without entitlement ids). */
async function isRevenueCatRenterProduct(admin: any, userId: string, productId: string): Promise<boolean> {
  const { data, error } = await admin.from('renter_plan_subscriptions').select('provider, store_product_id').eq('user_id', userId).maybeSingle();
  return !error && data?.provider === 'revenuecat' && data?.store_product_id === productId;
}

async function processRenterPlan(type: string, event: any, admin: any, userId: string, plan: 'plus' | 'elite' | null, productId: string): Promise<RcResult> {
  let p = plan;
  if (!p) {
    const { data } = await admin.from('renter_plan_subscriptions').select('plan').eq('user_id', userId).maybeSingle();
    p = data?.plan === 'elite' ? 'elite' : data?.plan === 'plus' ? 'plus' : null;
  }
  if (!p) return ok({ event: type, skipped: 'no_renter_plan' });
  const expMs = typeof event.expiration_at_ms === 'number' ? event.expiration_at_ms : null;
  const periodEnd = expMs ? new Date(expMs).toISOString() : null;
  const put = async (status: string, cancelAtEnd: boolean): Promise<RcResult> => {
    const { data, error } = await admin.rpc('apply_renter_plan_subscription', {
      p_user_id: userId, p_plan: p, p_status: status, p_provider: 'revenuecat',
      p_current_period_end: periodEnd, p_cancel_at_period_end: cancelAtEnd,
      p_stripe_customer_id: null, p_stripe_subscription_id: null, p_store_product_id: productId || null,
    });
    if (error) {
      if (/User not found/i.test(error.message)) throw Object.assign(new Error('skip'), { permanent: true });
      throw error;
    }
    if (data === 'stripe_managed') return ok({ event: type, skipped: 'stripe_managed' });   // web (Stripe) renter plan wins
    return ok({ event: type, applied: { renter_plan: p, status } });
  };
  if (type === 'EXPIRATION') return put('cancelled', false);
  if (ACTIVATE.includes(type)) {
    if (expMs && expMs < Date.now()) return ok({ event: type, skipped: 'already_expired' });
    return put('active', false);
  }
  if (type === 'CANCELLATION') {
    const live = !expMs || expMs > Date.now();
    return put(live ? 'cancelling' : 'cancelled', live);
  }
  if (type === 'BILLING_ISSUE' || type === 'SUBSCRIPTION_PAUSED') return put('past_due', false);
  return ok({ event: type, ignored: true });
}

async function apply(admin: any, userId: string, plan: string, status: string, cycle: string | null, periodEnd: string | null, cancelAtEnd: boolean) {
  const { error } = await admin.rpc('apply_provider_subscription', {
    p_user_id: userId, p_plan: plan, p_status: status, p_billing_cycle: cycle,
    p_current_period_end: periodEnd, p_cancel_at_period_end: cancelAtEnd,
    p_stripe_customer_id: null, p_stripe_subscription_id: null,
  });
  if (error) {
    if (/User not found/i.test(error.message)) throw Object.assign(new Error('skip'), { permanent: true });
    throw error;
  }
}

async function wasHost(admin: any, userId: string): Promise<boolean> {
  const { data } = await admin.from('host_subscriptions').select('provider').eq('user_id', userId).maybeSingle();
  return data?.provider === 'revenuecat';
}

/** host_subscriptions keeps the provider + boost credits; plan/status mirrored for host entitlements. Non-fatal. */
async function mirrorHost(admin: any, userId: string, plan: string, status: string, expiresAt: string | null, isHost: boolean) {
  if (!isHost) return;
  const { error } = await admin.from('host_subscriptions').upsert(
    { user_id: userId, plan, status, provider: 'revenuecat', expires_at: expiresAt, updated_at: new Date().toISOString() },
    { onConflict: 'user_id' });
  if (error) console.error('host_subscriptions mirror failed', error.message);
}

function safeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  const n = Math.max(ea.length, eb.length);
  for (let i = 0; i < n; i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}

/** RevenueCat sends the Authorization header value configured in its dashboard: "Bearer <secret>" or the bare secret. */
export function rcAuthOk(header: string | null | undefined, expected: string | null | undefined): boolean {
  if (!expected) return false;                       // fails CLOSED when the secret is not configured
  const got = (header ?? '').trim();
  return safeEqual(got, `Bearer ${expected}`) || safeEqual(got, expected);
}
