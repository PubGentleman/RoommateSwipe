import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { livePlanFor, mapStripeStatus, cycleCentsFor, cycleFromStripeSubscription, periodEndFromStripeSubscription, resolvePurchase, PurchaseError } from '../supabase/functions/_shared/billing.ts';
import { rcAuthOk, handleRevenueCatEvent } from '../supabase/functions/_shared/revenuecatEvents.ts';
import { handleStripeEvent } from '../supabase/functions/_shared/stripeEvents.ts';
import { PLANS } from '../supabase/functions/_shared/pricing.ts';

const ROOT = path.resolve(__dirname, '..');
const src = (p: string) => readFileSync(path.join(ROOT, p), 'utf8');
const UID = '4062bad3-1a72-4688-bb1e-2328e61ab661';

/** Tiny in-memory stand-in for the service-role client (only what the handlers call). */
function fakeAdmin(seed: { subs?: any[]; users?: any[]; lic?: any[] } = {}) {
  const subs = seed.subs ?? []; const users = seed.users ?? []; const events = new Set<string>(); const rpcCalls: any[] = [];
  const tbl = (rows: any[], extra?: (op: string, v: any) => any) => {
    const q: any = { _f: [] as [string, any][], _op: 'select', _v: null };
    const run = () => {
      const m = rows.filter((r) => q._f.every(([k, v]: [string, any]) => r[k] === v));
      if (q._op === 'update') { m.forEach((r) => Object.assign(r, q._v)); return { data: null, error: null }; }
      if (q._op === 'insert') { rows.push({ ...q._v }); return { data: null, error: null }; }
      return { data: m[0] ?? null, error: null };
    };
    q.select = () => q; q.eq = (k: string, v: any) => { q._f.push([k, v]); return q; }; q.is = (k: string, v: any) => { q._f.push([k, v]); return q; };
    q.update = (v: any) => { q._op = 'update'; q._v = v; return q; }; q.insert = (v: any) => { q._op = 'insert'; q._v = v; return q; };
    q.upsert = () => Promise.resolve({ error: null });
    q.maybeSingle = () => Promise.resolve(run()); q.single = q.maybeSingle; q.then = (res: any) => res(run());
    return q;
  };
  return {
    rpcCalls, events, subs,
    from(name: string) {
      if (name === 'subscriptions') return tbl(subs);
      if (name === 'users') return tbl(users);
      if (name === 'license_records') return tbl(seed.lic ?? []);
      if (name === 'host_subscriptions') return tbl([]);
      if (name === 'stripe_processed_events') {
        return {
          insert: (v: any) => { if (events.has(v.event_id)) return Promise.resolve({ error: { code: '23505' } }); events.add(v.event_id); return Promise.resolve({ error: null }); },
          delete: () => ({ eq: (_: string, id: string) => { events.delete(id); return Promise.resolve({}); } }),
        };
      }
      throw new Error('unexpected table ' + name);
    },
    rpc(fn: string, args: any) { rpcCalls.push({ fn, args }); return Promise.resolve({ error: null }); },
  } as any;
}

describe('plan mapping to the live subscriptions.plan values', () => {
  it('maps catalog ids to starter/pro/business and refuses free/contract/unknown', () => {
    expect(livePlanFor('host_starter')).toBe('starter');
    expect(livePlanFor('agent_solo')).toBe('starter');
    expect(livePlanFor('agent_pro')).toBe('pro');
    expect(livePlanFor('company_pro')).toBe('pro');
    expect(livePlanFor('host_business')).toBe('business');
    expect(livePlanFor('agent_free')).toBeNull();
    expect(livePlanFor('host_free')).toBeNull();
    expect(livePlanFor('company_enterprise')).toBeNull();
    expect(livePlanFor('free')).toBeNull();
    expect(livePlanFor('enterprise_gold')).toBeNull();
    expect(livePlanFor(undefined)).toBeNull();
  });
  it('every paid purchasable catalog plan maps to a value the DB check accepts', () => {
    const allowed = ['basic', 'plus', 'elite', 'starter', 'pro', 'business'];
    for (const p of Object.values(PLANS)) {
      if (p.contractOnly || !p.monthlyCents) continue;
      expect(allowed).toContain(livePlanFor(p.id));
    }
  });
  it('stripe statuses map to the statuses the table allows', () => {
    const allowed = ['active', 'cancelled', 'cancelling', 'past_due', 'trialing'];
    for (const [st, cancel] of [['active', false], ['active', true], ['trialing', false], ['past_due', false], ['unpaid', false], ['canceled', false], ['paused', false]] as const) {
      expect(allowed).toContain(mapStripeStatus(st, cancel));
    }
    expect(mapStripeStatus('active', true)).toBe('cancelling');
    expect(mapStripeStatus('incomplete', false)).toBeNull();
  });
  it('cycle price math: annual = 10 months, 3 month = 10% off; period end/cycle read from the event', () => {
    const d = PLANS.host_starter;
    expect(cycleCentsFor(d, 'monthly')).toBe(2499);
    expect(cycleCentsFor(d, 'annual')).toBe(24990);
    expect(cycleCentsFor(d, '3month')).toBe(Math.round(2499 * 3 * 0.9));
    expect(cycleFromStripeSubscription({ metadata: {}, items: { data: [{ price: { recurring: { interval: 'year', interval_count: 1 } } }] } })).toBe('annual');
    expect(periodEndFromStripeSubscription({ items: { data: [{ current_period_end: 1800000000 }] } })).toBe(new Date(1800000000 * 1000).toISOString());
  });
});

describe('resolvePurchase: the client only names a plan', () => {
  const base = { users: [{ id: UID, role: 'host', host_type: null, brokerage_name: null, owner_attested_at: null }] };
  const admin = (extra: any = {}) => fakeAdmin({ ...base, subs: [{ user_id: UID, plan: 'basic', status: 'active' }], ...extra });
  const fails = async (a: any, body: any, status: number, re: RegExp) => {
    const e: any = await resolvePurchase(a, UID, body).then(() => null, (x) => x);
    expect(e).toBeInstanceOf(PurchaseError); expect(e.status).toBe(status); expect(e.message).toMatch(re);
  };
  it('rejects unknown / renter / contract plans and bad cycles; ignores client price fields', async () => {
    await fails(admin(), { plan: 'bogus', priceId: 'price_x' }, 400, /Unsupported plan/);
    await fails(admin(), { plan: 'renter_free' }, 400, /free/i);
    await fails(admin(), { plan: 'company_enterprise', ownerAttested: true }, 400, /contract/i);
    await fails(admin(), { plan: 'host_starter', billingCycle: 'weekly', ownerAttested: true }, 400, /cycle/);
  });
  it('host plans need the owner confirmation; agent plan needs an agent account with a brokerage', async () => {
    await fails(admin(), { plan: 'host_starter' }, 403, /owner_attestation_required/);
    await fails(admin(), { plan: 'agent_solo', ownerAttested: true }, 403, /plan_is_for_agent/);
    const ok = await resolvePurchase(admin(), UID, { plan: 'host_starter', ownerAttested: true, priceId: 'price_attacker', planType: 'renter' });
    expect(ok.def.id).toBe('host_starter'); expect(ok.plan).toBe('starter'); expect(ok.cycle).toBe('monthly'); expect(ok.attestNow).toBe(true);
  });
  it('licensed agents cannot buy cheaper host plans', async () => {
    await fails(admin({ lic: [{ user_id: UID, license_number: 'L1' }] }), { plan: 'host_starter', ownerAttested: true }, 403, /licensed_agents/);
  });
  it('refuses a second paid subscription', async () => {
    const a = fakeAdmin({ ...base, subs: [{ user_id: UID, plan: 'pro', status: 'active', stripe_subscription_id: 'sub_1', current_period_end: new Date(Date.now() + 86400000).toISOString() }] });
    await fails(a, { plan: 'host_starter', ownerAttested: true }, 409, /already have an active subscription/);
  });
});

describe('stripe events -> apply_provider_subscription', () => {
  const sub = (o: any = {}) => ({ id: 'sub_1', customer: 'cus_1', status: 'active', cancel_at_period_end: false, current_period_end: 1800000000, metadata: { plan: 'host_pro', supabase_user_id: UID, billing_cycle: 'annual' }, items: { data: [] }, ...o });
  const ev = (id: string, type: string, object: any) => ({ id, type, created: 1, data: { object } });
  it('applies the mapped plan once, dedupes, and maps cancel-at-period-end/deleted', async () => {
    const a = fakeAdmin({ subs: [{ user_id: UID, plan: 'basic', status: 'active' }] });
    expect((await handleStripeEvent(ev('e1', 'customer.subscription.created', sub()), a)).body).toMatchObject({ applied: { status: 'active', plan: 'pro' } });
    expect((await handleStripeEvent(ev('e1', 'customer.subscription.created', sub()), a)).body).toMatchObject({ deduped: true });
    expect(a.rpcCalls).toHaveLength(1);
    expect(a.rpcCalls[0].args).toMatchObject({ p_user_id: UID, p_plan: 'pro', p_status: 'active', p_billing_cycle: 'annual', p_stripe_customer_id: 'cus_1', p_stripe_subscription_id: 'sub_1' });
    a.subs[0] = { user_id: UID, plan: 'pro', status: 'active', stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_1' };
    await handleStripeEvent(ev('e2', 'customer.subscription.updated', sub({ cancel_at_period_end: true })), a);
    expect(a.rpcCalls[1].args).toMatchObject({ p_status: 'cancelling', p_cancel_at_period_end: true });
    await handleStripeEvent(ev('e3', 'customer.subscription.deleted', sub({ status: 'canceled' })), a);
    expect(a.rpcCalls[2].args).toMatchObject({ p_plan: 'basic', p_status: 'cancelled', p_billing_cycle: null });
  });
  it('skips unknown plans, incomplete subs, renter plans and customers we do not know', async () => {
    const a = fakeAdmin({ subs: [{ user_id: UID, plan: 'basic', status: 'active' }] });
    expect((await handleStripeEvent(ev('x1', 'customer.subscription.updated', sub({ metadata: { plan: 'enterprise_gold', supabase_user_id: UID } })), a)).body).toMatchObject({ skipped: 'unknown_plan' });
    expect((await handleStripeEvent(ev('x2', 'customer.subscription.created', sub({ status: 'incomplete' })), a)).body).toMatchObject({ skipped: 'status_incomplete' });
    expect((await handleStripeEvent(ev('x3', 'customer.subscription.updated', sub({ metadata: { plan: 'plus', supabase_user_id: UID } })), a)).body).toMatchObject({ skipped: 'renter_plans_not_sold' });
    expect((await handleStripeEvent(ev('x4', 'customer.subscription.updated', sub({ customer: 'cus_zzz', metadata: { plan: 'host_pro' } })), a)).body).toMatchObject({ skipped: 'no_user' });
    expect(a.rpcCalls).toHaveLength(0);
  });
  it('releases the idempotency claim when processing fails so Stripe can retry', async () => {
    const a = fakeAdmin({ subs: [{ user_id: UID, plan: 'basic', status: 'active' }] });
    a.rpc = () => Promise.resolve({ error: { message: 'boom' } });
    const r = await handleStripeEvent(ev('f1', 'customer.subscription.created', sub()), a);
    expect(r.status).toBe(500); expect(a.events.has('f1')).toBe(false);
  });
});

describe('revenuecat events', () => {
  it('auth: exact configured header only, fails closed when unset', () => {
    expect(rcAuthOk('Bearer s3cret', 's3cret')).toBe(true);
    expect(rcAuthOk('s3cret', 's3cret')).toBe(true);
    expect(rcAuthOk('Bearer nope', 's3cret')).toBe(false);
    expect(rcAuthOk(null, 's3cret')).toBe(false);
    expect(rcAuthOk('Bearer ', '')).toBe(false);
    expect(rcAuthOk('', undefined)).toBe(false);
  });
  it('purchase -> cancellation keeps access until expiry -> expiration reverts; Stripe subscribers are not overridden', async () => {
    const a = fakeAdmin({ subs: [{ user_id: UID, plan: 'basic', status: 'active' }] });
    const end = Date.now() + 86400000;
    const e = (type: string, id: string, ents: string[], exp = end) => ({ event: { type, id, app_user_id: UID, entitlement_ids: ents, expiration_at_ms: exp } });
    await handleRevenueCatEvent(e('INITIAL_PURCHASE', 'r1', ['host_agent_pro']), a);
    expect(a.rpcCalls[0].args).toMatchObject({ p_plan: 'pro', p_status: 'active' });
    a.subs[0] = { user_id: UID, plan: 'pro', status: 'active' };
    await handleRevenueCatEvent(e('CANCELLATION', 'r2', ['host_agent_pro']), a);
    expect(a.rpcCalls[1].args).toMatchObject({ p_plan: 'pro', p_status: 'cancelling', p_cancel_at_period_end: true });
    await handleRevenueCatEvent(e('EXPIRATION', 'r3', [], Date.now() - 1000), a);
    expect(a.rpcCalls[2].args).toMatchObject({ p_plan: 'basic', p_status: 'cancelled' });
    a.subs[0] = { user_id: UID, plan: 'pro', status: 'active', stripe_subscription_id: 'sub_9' };
    expect((await handleRevenueCatEvent(e('EXPIRATION', 'r4', []), a)).body).toMatchObject({ skipped: 'stripe_managed' });
    expect((await handleRevenueCatEvent({ event: { type: 'INITIAL_PURCHASE', id: 'r5', app_user_id: '$RCAnonymousID:abc', entitlement_ids: ['host_pro'] } }, a)).body).toMatchObject({ skipped: 'no_supabase_user' });
  });
});

describe('function wiring', () => {
  it('stripe-webhook verifies the signature and uses the shared handler', () => {
    const s = src('supabase/functions/stripe-webhook/index.ts');
    expect(s).toMatch(/constructEventAsync/); expect(s).toMatch(/handleStripeEvent/);
    expect(s).not.toMatch(/profiles|free_group_unlock/);
  });
  it('revenuecat-webhook checks its own secret (fail closed) and uses the shared handler', () => {
    const s = src('supabase/functions/revenuecat-webhook/index.ts');
    expect(s).toMatch(/rcAuthOk/); expect(s).toMatch(/503/); expect(s).not.toMatch(/\.from\('profiles'\)|expires_at|provider:/);
  });
  it('checkout functions never read a client price id or amount', () => {
    for (const f of ['create-checkout-session', 'create-subscription']) {
      const s = src(`supabase/functions/${f}/index.ts`);
      expect(s).toMatch(/resolvePurchase/);
      expect(s).not.toMatch(/body\.priceId|\{\s*priceId\s*[,}]|body\.amount|body\.totalCents|profiles/);
    }
  });
  it('shared billing code writes no plan tables other than through apply_provider_subscription / stripe_customer_id linking', () => {
    const s = src('supabase/functions/_shared/stripeEvents.ts') + src('supabase/functions/_shared/revenuecatEvents.ts');
    expect(s).toMatch(/apply_provider_subscription/);
    expect(s).not.toMatch(/from\('profiles'\)|free_group_unlocks_used|plan: 'free'/);
  });
});
