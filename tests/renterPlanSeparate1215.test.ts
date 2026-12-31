import { readBatch8, batch8Target } from './helpers/batch8Source';
/**
 * Renter plans tracked separately from host plans (draft 03; Errol: hosts who opt into a roommate profile need renter Plus or
 * Elite, so a host on a paid host plan must be able to hold one too). Plus the Elite monthly boost for opted-in hosts and the
 * stale "Plus shows who liked you" copy.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { resolveRenterPurchase, resolvePurchase, PurchaseError } from '../supabase/functions/_shared/billing.ts';
import { handleStripeEvent } from '../supabase/functions/_shared/stripeEvents.ts';
import { handleRevenueCatEvent, RENTER_PRODUCTS } from '../supabase/functions/_shared/revenuecatEvents.ts';
import { getRenterAccess, eliteIdsAmong, unpaidRenterIdSet, bestRenterPlanRow, isMissingRelationError, _resetRenterPaywallCache } from '../supabase/functions/_shared/renterPaywallServer.ts';
import { RENTER_PLAN_FEATURES } from '../supabase/functions/_shared/renterPaywall.ts';
import { RENTER_PLAN_LIMITS } from '../constants/renterPlanLimits';
import { PLAN_LIMITS } from '../services/subscriptionService';
import { getUpgradePromptData } from '../services/upgradePromptService';

const ROOT = path.resolve(__dirname, '..');
const src = readBatch8;
const UID = '4062bad3-1a72-4688-bb1e-2328e61ab661';
const future = new Date(Date.now() + 20 * 864e5).toISOString();
const ON = [{ key: 'renter_paywall_enabled', value: true }];

function fakeAdmin(seed: { users?: any[]; subs?: any[]; renterPlans?: any[]; config?: any[]; noRenterTable?: boolean; rpcData?: Record<string, any> } = {}) {
  const tables: Record<string, any[]> = {
    users: seed.users ?? [], subscriptions: seed.subs ?? [], renter_plan_subscriptions: seed.renterPlans ?? [], app_config: seed.config ?? [],
    admin_users: [], license_records: [], host_subscriptions: [],
  };
  const events = new Set<string>(); const rpcCalls: { fn: string; args: any }[] = [];
  return {
    rpcCalls,
    from(name: string) {
      if (name === 'stripe_processed_events') {
        return {
          insert: (v: any) => { if (events.has(v.event_id)) return Promise.resolve({ error: { code: '23505' } }); events.add(v.event_id); return Promise.resolve({ error: null }); },
          delete: () => ({ eq: () => Promise.resolve({}) }),
        };
      }
      const rows = tables[name];
      if (!rows) throw new Error('unexpected table ' + name);
      const missing = seed.noRenterTable && name === 'renter_plan_subscriptions';
      const err = { code: '42P01', message: 'relation "public.renter_plan_subscriptions" does not exist' };
      const q: any = { _f: [] as [string, any][], _in: null as null | [string, any[]] };
      const run = () => rows.filter((r) => q._f.every(([k, v]: [string, any]) => r[k] === v) && (!q._in || q._in[1].includes(r[q._in[0]])));
      q.select = () => q; q.eq = (k: string, v: any) => { q._f.push([k, v]); return q; };
      q.in = (k: string, v: any[]) => { q._in = [k, v]; return q; };
      q.update = () => q; q.upsert = () => Promise.resolve({ error: null }); q.insert = () => Promise.resolve({ error: null }); q.is = () => q;
      q.maybeSingle = () => Promise.resolve(missing ? { data: null, error: err } : { data: run()[0] ?? null, error: null });
      q.then = (res: any) => res(missing ? { data: null, error: err } : { data: run(), error: null });
      return q;
    },
    rpc(fn: string, args: any) { rpcCalls.push({ fn, args }); return Promise.resolve({ data: seed.rpcData?.[fn] ?? 'applied', error: null }); },
  } as any;
}

const host = (visible: boolean) => ({ id: UID, role: 'host', host_type: 'individual', roommate_profile_visible: visible });
const hostPro = { user_id: UID, plan: 'pro', status: 'active', current_period_end: future };

describe('1) a host on a paid host plan can buy Plus / Elite (renter plan tracked separately)', () => {
  it('checkout: opted-in host with an active Pro host plan is allowed (no 409)', async () => {
    const r = await resolveRenterPurchase(fakeAdmin({ users: [host(true)], subs: [hostPro] }), UID, { plan: 'renter_elite' }, true);
    expect(r.plan).toBe('elite');
  });
  it('checkout: a live renter plan still blocks a second one; a legacy plus row on subscriptions too', async () => {
    const e1: any = await resolveRenterPurchase(fakeAdmin({ users: [host(true)], subs: [hostPro], renterPlans: [{ user_id: UID, plan: 'plus', status: 'active', current_period_end: future }] }), UID, { plan: 'renter_elite' }, true).catch((x) => x);
    expect(e1).toBeInstanceOf(PurchaseError); expect(e1.status).toBe(409); expect(e1.message).toMatch(/already have Rhome Plus/);
    const e2: any = await resolveRenterPurchase(fakeAdmin({ users: [{ id: UID, role: 'renter' }], subs: [{ user_id: UID, plan: 'plus', status: 'active', current_period_end: future }] }), UID, { plan: 'renter_elite' }, true).catch((x) => x);
    expect(e2.status).toBe(409);
    const ended = await resolveRenterPurchase(fakeAdmin({ users: [{ id: UID, role: 'renter' }], renterPlans: [{ user_id: UID, plan: 'plus', status: 'cancelled', current_period_end: '2000-01-01' }] }), UID, { plan: 'renter_plus' }, true);
    expect(ended.plan).toBe('plus');
  });
  it('checkout before draft 03 exists: the old single-row rule (host plan blocks) applies', async () => {
    const e: any = await resolveRenterPurchase(fakeAdmin({ users: [host(true)], subs: [hostPro], noRenterTable: true }), UID, { plan: 'renter_plus' }, true).catch((x) => x);
    expect(e.status).toBe(409);
    expect(isMissingRelationError({ code: '42P01' })).toBe(true);
  });
  it('host-plan checkout is unchanged (still refuses stacking on an active host plan)', () => {
    const b = src('supabase/functions/_shared/billing.ts');
    const hostPath = b.slice(b.indexOf('export async function resolvePurchase'), b.indexOf('export async function ensureStripeCustomer'));
    expect(hostPath).toMatch(/from\('subscriptions'\)/);
    expect(hostPath).not.toMatch(/renter_plan_subscriptions|RENTER_PLAN_TABLE/);
    expect(typeof resolvePurchase).toBe('function');
  });
  it('Stripe webhook: a renter plan event goes to apply_renter_plan_subscription and never touches the host plan', async () => {
    const a = fakeAdmin({ users: [host(true)], subs: [{ ...hostPro, stripe_customer_id: 'cus_h', stripe_subscription_id: 'sub_host' }] });
    const obj = { id: 'sub_renter', customer: 'cus_h', status: 'active', cancel_at_period_end: false, current_period_end: 1800000000, items: { data: [] },
      metadata: { supabase_user_id: UID, plan: 'elite', plan_type: 'renter' } };
    const res = await handleStripeEvent({ id: 'evt_1', type: 'customer.subscription.created', created: 1, data: { object: obj } }, a);
    expect(res.body).toMatchObject({ applied: { renter_plan: 'elite', status: 'active' } });
    expect(a.rpcCalls.map((c: any) => c.fn)).toEqual(['apply_renter_plan_subscription']);
    expect(a.rpcCalls[0].args).toMatchObject({ p_provider: 'stripe', p_stripe_subscription_id: 'sub_renter', p_plan: 'elite' });
    // the old "other subscription active" guard (host sub_host is live) did NOT swallow the renter event
    const del = await handleStripeEvent({ id: 'evt_2', type: 'customer.subscription.deleted', created: 2, data: { object: obj } }, a);
    expect(del.body).toMatchObject({ applied: { renter_plan: 'elite', status: 'cancelled' } });
  });
  it('Stripe webhook: a host plan event still uses apply_provider_subscription; stale renter events are skipped', async () => {
    const a = fakeAdmin({ users: [host(true)], subs: [{ user_id: UID, plan: 'basic', status: 'active', stripe_customer_id: 'cus_h' }] });
    const obj = { id: 'sub_host', customer: 'cus_h', status: 'active', cancel_at_period_end: false, current_period_end: 1800000000, items: { data: [] },
      metadata: { supabase_user_id: UID, plan: 'pro', plan_type: 'host' } };
    await handleStripeEvent({ id: 'evt_h', type: 'customer.subscription.created', created: 1, data: { object: obj } }, a);
    expect(a.rpcCalls.map((c: any) => c.fn)).toEqual(['apply_provider_subscription']);
    const b = fakeAdmin({ users: [host(true)], subs: [], rpcData: { apply_renter_plan_subscription: 'other_subscription_active' } });
    const r = await handleStripeEvent({ id: 'evt_s', type: 'customer.subscription.updated', created: 1, data: { object: { ...obj, id: 'sub_old', metadata: { supabase_user_id: UID, plan: 'plus', plan_type: 'renter' } } } }, b);
    expect(r.body).toMatchObject({ skipped: 'other_subscription_active' });
  });
  it('RevenueCat: plus / elite entitlements and products go to the renter plan row; host entitlements to subscriptions', async () => {
    const ev = (type: string, extra: any) => ({ event: { id: type + Math.random(), type, app_user_id: UID, expiration_at_ms: Date.now() + 864e5, ...extra } });
    const a = fakeAdmin({ users: [host(true)], subs: [hostPro] });
    expect((await handleRevenueCatEvent(ev('INITIAL_PURCHASE', { entitlement_ids: ['elite'], product_id: 'rhome_elite_monthly' }), a)).body).toMatchObject({ applied: { renter_plan: 'elite', status: 'active' } });
    expect(a.rpcCalls.map((c: any) => c.fn)).toEqual(['apply_renter_plan_subscription']);
    expect(a.rpcCalls[0].args).toMatchObject({ p_provider: 'revenuecat', p_store_product_id: 'rhome_elite_monthly' });
    const b = fakeAdmin({ users: [host(true)], subs: [] });
    await handleRevenueCatEvent(ev('INITIAL_PURCHASE', { entitlement_ids: ['host_pro'], product_id: 'host_pro_monthly' }), b);
    expect(b.rpcCalls.map((c: any) => c.fn)).toEqual(['apply_provider_subscription']);
    expect(b.rpcCalls[0].args.p_plan).toBe('pro');
    // expiration of the renter product without entitlement ids: renter row cancelled, host plan untouched
    const c = fakeAdmin({ users: [host(true)], subs: [hostPro], renterPlans: [{ user_id: UID, plan: 'plus', status: 'active', provider: 'revenuecat', store_product_id: 'rhome_plus_monthly' }] });
    expect((await handleRevenueCatEvent(ev('EXPIRATION', { product_id: 'rhome_plus_monthly' }), c)).body).toMatchObject({ applied: { renter_plan: 'plus', status: 'cancelled' } });
    expect(c.rpcCalls.map((x: any) => x.fn)).toEqual(['apply_renter_plan_subscription']);
    // the App Store never overrides a live Stripe renter plan
    const d = fakeAdmin({ users: [{ id: UID, role: 'renter' }], rpcData: { apply_renter_plan_subscription: 'stripe_managed' } });
    expect((await handleRevenueCatEvent(ev('RENEWAL', { entitlement_ids: ['plus'] }), d)).body).toMatchObject({ skipped: 'stripe_managed' });
    expect(RENTER_PRODUCTS).toEqual({ rhome_plus_monthly: 'plus', rhome_elite_monthly: 'elite' });
  });
  it('access: renter plan row counts; a host plan on subscriptions never does', async () => {
    _resetRenterPaywallCache();
    const a = fakeAdmin({ config: ON, users: [host(true)], subs: [hostPro], renterPlans: [{ user_id: UID, plan: 'elite', status: 'active', current_period_end: future }] });
    expect(await getRenterAccess(a, UID)).toMatchObject({ gated: true, tier: 'elite' });
    _resetRenterPaywallCache();
    expect(await getRenterAccess(fakeAdmin({ config: ON, users: [host(true)], subs: [hostPro] }), UID)).toMatchObject({ gated: true, tier: 'free' });
    _resetRenterPaywallCache();
    expect(await getRenterAccess(fakeAdmin({ config: ON, users: [host(true)], subs: [hostPro], noRenterTable: true }), UID)).toMatchObject({ tier: 'free' });
    _resetRenterPaywallCache();
    expect([...(await eliteIdsAmong(fakeAdmin({ config: ON, renterPlans: [{ user_id: 'x', plan: 'elite', status: 'active' }] }), ['x', 'y']))]).toEqual(['x']);
    _resetRenterPaywallCache();
    expect([...(await unpaidRenterIdSet(fakeAdmin({ config: ON, renterPlans: [{ user_id: 'x', plan: 'plus', status: 'active' }] }), ['x', 'y']))]).toEqual(['y']);
    _resetRenterPaywallCache();
    expect(bestRenterPlanRow([{ plan: 'plus', status: 'active' }, { plan: 'elite', status: 'past_due' }, { plan: 'pro', status: 'active' }])?.plan).toBe('plus');
  });
});

describe('draft 03 + rollback', () => {
  const d = src('supabase/drafts/renter-plans-1214/03_renter_plan_subscriptions_DRAFT.sql');
  const rb = src('supabase/drafts/renter-plans-1214/03_renter_plan_subscriptions_DRAFT.rollback.sql');
  it('separate table, service-role writer, tier and grant read it, clients read own row only', () => {
    for (const s of ['create table if not exists public.renter_plan_subscriptions', "check (plan in ('plus', 'elite'))", 'user_id uuid primary key',
      'function public.apply_renter_plan_subscription', "return 'stripe_managed'", "return 'other_subscription_active'",
      'to service_role', 'from public, anon, authenticated', 'from public.renter_plan_subscriptions r', 'renter_plan_subscriptions_own']) expect(d, s).toContain(s);
    expect(d).not.toMatch(/apply_provider_subscription\(/);
    expect(d).not.toMatch(/update public\.subscriptions|insert into public\.subscriptions/);
  });
  it('3) monthly boost for opted-in hosts: same tolerant column check, rest of the live function unchanged', () => {
    expect(d).toMatch(/to_jsonb\(u\) ->> 'roommate_profile_visible'/);
    expect(d).toMatch(/IF v_role <> 'renter' AND NOT coalesce\(v_roommate_host, false\) THEN/);
    expect(rb).toMatch(/IF v_role <> 'renter' THEN RAISE EXCEPTION 'profile boosts are for renter accounts'/);
    expect(rb).not.toMatch(/roommate_profile_visible/);
    const strip = (s: string) => s.replace(/\s+/g, ' ');
    const body = (s: string) => strip(s.slice(s.indexOf('-- Serialize per renter'), s.indexOf("RETURN 'applied'")));
    expect(body(d)).toBe(body(rb));
  });
  it('rollback restores 01 / 02 definitions and drops the table', () => {
    for (const s of ['drop table if exists public.renter_plan_subscriptions', 'drop function if exists public.apply_renter_plan_subscription', 'create or replace function private.renter_tier', 'create or replace function private.grant_elite_monthly_boosts']) expect(rb).toContain(s);
    expect(rb.slice(rb.indexOf('private.renter_tier'), rb.indexOf('private.grant_elite'))).not.toMatch(/renter_plan_subscriptions/);
  });
  it('local check runs 03, its scenarios and its rollback', () => {
    const run = src('supabase/drafts/renter-plans-1214/local-check/run.sh');
    for (const f of ['03_renter_plan_subscriptions_DRAFT.sql', 'scenarios-03.sql', '03_renter_plan_subscriptions_DRAFT.rollback.sql', 'boost_live_body_restored']) expect(run).toContain(f);
  });
});

describe('2) plan copy matches the FINAL split (See who liked you, undo, unlimited swipes, advanced filters, boost are Elite)', () => {
  it('upgrade prompts recommend Elite for Elite features', () => {
    for (const ctx of ['who_liked_locked', 'filter_locked', 'match_breakdown_locked', 'swipe_limit_reached', 'swipe_limit_approaching'] as const) {
      const p: any = getUpgradePromptData(ctx as any, 'free', { used: 10, limit: 10 });
      expect(p.recommendedPlan, ctx).toBe('elite');
      expect(p.benefit, ctx).not.toMatch(/^Plus (shows|unlocks|&)/);
    }
  });
  it('no file claims Plus shows who liked you / unlimited swipes / undo / advanced filters', () => {
    const files = ['services/upgradePromptService.ts', 'screens/shared/PlansScreen.tsx', 'constants/purchaseConfig.ts', 'screens/shared/PlanSelectionScreen.tsx',
      'components/PaywallSheet.tsx', 'screens/web/WebPlanComparisonScreen.tsx', 'screens/web/WebWhoLikedMeScreen.tsx', 'screens/web/WebGroupSwipeScreen.tsx',
      'screens/renter/RoommatesScreen.tsx', 'screens/shared/ProfileScreen.tsx'];
    const bad = /Plus shows you who liked|Plus & Elite give you unlimited|Plus unlocks all advanced|Unlock with Plus|Undo is part of Rhome Plus|Free with Plus|Plus adds unlimited swipes|5 rewinds/;
    for (const f of files) expect(src(f), f).not.toMatch(bad);
  });
  it('plan cards use the one feature list', () => {
    for (const f of ['screens/shared/PlansScreen.tsx', 'constants/purchaseConfig.ts', 'screens/shared/PlanSelectionScreen.tsx', 'components/PaywallSheet.tsx', 'screens/web/WebPlanComparisonScreen.tsx']) {
      expect(src(f), f).toMatch(/RENTER_PLAN_FEATURES\.plus/);
      expect(src(f), f).toMatch(/RENTER_PLAN_FEATURES\.elite/);
    }
    expect(RENTER_PLAN_FEATURES.elite).toContain('See who liked you');
    expect(RENTER_PLAN_FEATURES.plus.join(' ')).not.toMatch(/who liked|undo|unlimited swipes/i);
  });
  it('legacy limit tables: Plus = 50 swipes, 1 group, no who-liked / advanced filters / undo / free boost', () => {
    expect(RENTER_PLAN_LIMITS.plus).toMatchObject({ dailySwipes: 50, maxGroups: 1, canSeeWhoLiked: false, hasAdvancedFilters: false, hasMatchBreakdown: false });
    expect(RENTER_PLAN_LIMITS.elite).toMatchObject({ dailySwipes: -1, canSeeWhoLiked: true, hasAdvancedFilters: true });
    expect(PLAN_LIMITS.plus).toMatchObject({ canSeeWhoLikedYou: false, rewindsPerDay: 0, freeBoostsPerWeek: 0 });
  });
  it('who-liked screens reveal for Elite (and, while ON, for server-confirmed Elite)', () => {
    expect(src('screens/shared/WhoLikedMeScreen.tsx')).toMatch(/const canReveal = (?:!RENTER_PAYWALL_ENABLED \|\| )?plan === 'elite' \|\|/);
    expect(src('screens/shared/MyInterestsScreen.tsx')).toMatch(/const canSeeWhoLikedYou = userPlan === 'elite' \|\|/);
    expect(src('screens/web/WebWhoLikedMeScreen.tsx')).toMatch(/const canSeeAll = (?:!RENTER_PAYWALL_ENABLED \|\| )?(?:!!)?ent\?\.isRenterElite \|\|/);
  });
});
