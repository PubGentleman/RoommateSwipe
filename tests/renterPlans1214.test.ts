/**
 * Paid renter plans (branch renter-plans-1214). Master switch RENTER_PAYWALL_ENABLED, default OFF.
 * Owner's rules (Errol, Dec 14 2026): browsing apartments + all renter-to-host contact free; Plus $14.99 / Elite $29.99 gate the
 * roommate tools only; FINAL split 11:31 PM ET.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import path from 'path';
import {
  renterTierFromSubscription, resolveRenterAccess, canUseRenterFeature, canUseEliteExtra, paywalledPiDailyLimit,
  paywalledDailySwipeLimit, canAddRoommateGroup, isRoommateChat, isRenterPlanRequiredError, isRenterSwipeLimitError,
  isRenterGroupLimitError, RENTER_FEATURES, RENTER_TIER_LIMITS, RENTER_PLAN_PRICES, RENTER_PLAN_REQUIRED_CODE,
} from '../supabase/functions/_shared/renterPaywall.ts';
import { RENTER_PAID_PLANS } from '../supabase/functions/_shared/pricing.ts';
import { gateRenterFeature, unpaidRenterIdSet, _resetRenterPaywallCache } from '../supabase/functions/_shared/renterPaywallServer.ts';
import { resolveRenterPurchase, isRenterPlanCheckout, PurchaseError, RENTERS_FREE_REFUSAL } from '../supabase/functions/_shared/billing.ts';
import { handleStripeEvent } from '../supabase/functions/_shared/stripeEvents.ts';
import { effectiveRenterPlan, BETA_MODE } from '../constants/betaConfig';
import {
  getRenterAccess, assertRenterFeature, assertRoommateChatAllowed, clearRenterAccessCache, accessFromRpc,
  isRenterFeatureLocked, RenterPlanRequiredError,
} from '../services/renterPaywallService';
import { onRenterPaywallRequest } from '../utils/renterPaywallEvents';
import { autoRenewDisclosure, RENTER_PAYWALL_ENABLED, RENTER_STORE_IDS, NO_MATCH_GUARANTEE, paywallReasonLabel } from '../constants/renterPaywall';
import { maskContactInfo } from '../utils/contactMask';
import { renterCheckoutBody } from '../services/renterPlanPurchaseService';

const ROOT = path.resolve(__dirname, '..');
const src = (p: string) => readFileSync(path.join(ROOT, p), 'utf8');
const UID = '4062bad3-1a72-4688-bb1e-2328e61ab661';
const future = new Date(Date.now() + 7 * 86400000).toISOString();
const past = new Date(Date.now() - 86400000).toISOString();

function fakeAdmin(seed: { subs?: any[]; users?: any[]; staff?: any[]; config?: any[]; renterPlans?: any[] } = {}) {
  const tables: Record<string, any[]> = {
    subscriptions: seed.subs ?? [], users: seed.users ?? [], admin_users: seed.staff ?? [], app_config: seed.config ?? [],
    host_subscriptions: [], license_records: [], renter_plan_subscriptions: seed.renterPlans ?? [],
  };
  const events = new Set<string>(); const rpcCalls: any[] = [];
  const tbl = (rows: any[]) => {
    const q: any = { _f: [] as [string, any][], _in: null as null | [string, any[]] };
    const run = () => rows.filter((r) => q._f.every(([k, v]: [string, any]) => r[k] === v) && (!q._in || q._in[1].includes(r[q._in[0]])));
    q.select = () => q; q.eq = (k: string, v: any) => { q._f.push([k, v]); return q; };
    q.in = (k: string, v: any[]) => { q._in = [k, v]; return q; };
    q.update = () => q; q.upsert = () => Promise.resolve({ error: null });
    q.maybeSingle = () => Promise.resolve({ data: run()[0] ?? null, error: null }); q.single = q.maybeSingle;
    q.then = (res: any) => res({ data: run(), error: null });
    return q;
  };
  return {
    rpcCalls,
    from(name: string) {
      if (name === 'stripe_processed_events') {
        return {
          insert: (v: any) => { if (events.has(v.event_id)) return Promise.resolve({ error: { code: '23505' } }); events.add(v.event_id); return Promise.resolve({ error: null }); },
          delete: () => ({ eq: () => Promise.resolve({}) }),
        };
      }
      if (!(name in tables)) throw new Error('unexpected table ' + name);
      return tbl(tables[name]);
    },
    rpc(fn: string, args: any) { rpcCalls.push({ fn, args }); return Promise.resolve({ error: null }); },
  } as any;
}
const ON = [{ key: 'renter_paywall_enabled', value: true }];

describe('switch defaults and the FINAL Plus / Elite split', () => {
  it('client switch is OFF by default (no EXPO_PUBLIC_RENTER_PAYWALL_ENABLED in tests)', () => {
    expect(RENTER_PAYWALL_ENABLED).toBe(false);
  });
  it('prices are the old ones and come from pricing.ts', () => {
    expect(RENTER_PAID_PLANS.renter_plus.monthlyCents).toBe(1499);
    expect(RENTER_PAID_PLANS.renter_elite.monthlyCents).toBe(2999);
    expect(RENTER_PLAN_PRICES.plus.display).toBe('$14.99');
    expect(RENTER_PLAN_PRICES.elite.display).toBe('$29.99');
  });
  it('Plus: 50 swipes, 1 group, Pi 25/day highlights; Elite: unlimited swipes + groups, Pi 200/day full, extras', () => {
    expect(RENTER_TIER_LIMITS.plus).toMatchObject({ dailyRoommateSwipes: 50, activeRoommateGroups: 1, piPerDay: 25, piInsight: 'highlights', filters: 'basic', seeWhoLiked: false, undoLastSwipe: false, readReceipts: false, priority: false, compatibilityBreakdown: false, freeBoostsPerMonth: 0 });
    expect(RENTER_TIER_LIMITS.elite).toMatchObject({ dailyRoommateSwipes: -1, activeRoommateGroups: -1, piPerDay: 200, piInsight: 'full', filters: 'advanced', seeWhoLiked: true, undoLastSwipe: true, readReceipts: true, priority: true, compatibilityBreakdown: true, freeBoostsPerMonth: 1 });
    expect(RENTER_TIER_LIMITS.free.piPerDay).toBe(0);
  });
});

describe('entitlement = real stored plan (never BETA_MODE)', () => {
  it('active / trialing / cancelling-in-period are paid; past_due, cancelled, lapsed, basic are free', () => {
    expect(renterTierFromSubscription('plus', 'active')).toBe('plus');
    expect(renterTierFromSubscription('elite', 'trialing')).toBe('elite');
    expect(renterTierFromSubscription('elite', 'cancelling', future)).toBe('elite');
    expect(renterTierFromSubscription('elite', 'cancelling', past)).toBe('free');
    expect(renterTierFromSubscription('plus', 'past_due')).toBe('free');
    expect(renterTierFromSubscription('plus', 'cancelled')).toBe('free');
    expect(renterTierFromSubscription('basic', 'active')).toBe('free');
    expect(renterTierFromSubscription(null, null)).toBe('free');
  });
  it('BETA_MODE still says elite in the old helper, but the paywall ignores it', () => {
    expect(BETA_MODE).toBe(true);
    expect(effectiveRenterPlan('basic')).toBe('elite');
    const a = resolveRenterAccess({ paywallEnabled: true, role: 'renter', plan: 'basic', status: 'active' });
    expect(a).toEqual({ gated: true, tier: 'free', exempt: null });
  });
});

describe('gating with the switch OFF and ON', () => {
  it('OFF: nothing is gated for anyone', () => {
    const a = resolveRenterAccess({ paywallEnabled: false, role: 'renter', plan: 'basic', status: 'active' });
    expect(a.gated).toBe(false);
    for (const f of RENTER_FEATURES) expect(canUseRenterFeature(a, f).allowed).toBe(true);
    expect(canUseEliteExtra(a, 'see_who_liked')).toBe(true);
    expect(paywalledPiDailyLimit(a)).toBeNull();
    expect(paywalledDailySwipeLimit(a)).toBeNull();
    expect(canAddRoommateGroup(a, 99)).toBe(true);
  });
  it('ON: free renter is locked out of every roommate tool; Plus unlocks them; Elite extras need Elite', () => {
    const free = resolveRenterAccess({ paywallEnabled: true, role: 'renter' });
    for (const f of RENTER_FEATURES) expect(canUseRenterFeature(free, f)).toEqual({ allowed: false, requiredTier: 'plus' });
    const plus = resolveRenterAccess({ paywallEnabled: true, role: 'renter', plan: 'plus', status: 'active' });
    for (const f of RENTER_FEATURES) expect(canUseRenterFeature(plus, f).allowed).toBe(true);
    expect(canUseEliteExtra(plus, 'see_who_liked')).toBe(false);
    expect(canUseEliteExtra(plus, 'undo_last_swipe')).toBe(false);
    expect(canUseEliteExtra(plus, 'advanced_filters')).toBe(false);
    expect(canAddRoommateGroup(plus, 0)).toBe(true);
    expect(canAddRoommateGroup(plus, 1)).toBe(false);
    expect(paywalledPiDailyLimit(plus)).toBe(25);
    expect(paywalledDailySwipeLimit(plus)).toBe(50);
    const elite = resolveRenterAccess({ paywallEnabled: true, role: 'renter', plan: 'elite', status: 'active' });
    expect(canUseEliteExtra(elite, 'see_who_liked')).toBe(true);
    expect(canAddRoommateGroup(elite, 50)).toBe(true);
    expect(paywalledPiDailyLimit(elite)).toBe(200);
  });
  it('ON: hosts / agents / companies and staff are exempt', () => {
    for (const role of ['host', 'agent', 'company']) expect(resolveRenterAccess({ paywallEnabled: true, role }).gated).toBe(false);
    expect(resolveRenterAccess({ paywallEnabled: true, role: 'renter', isStaff: true })).toMatchObject({ gated: false, exempt: 'staff' });
  });
  it('renter-to-host contact is never a roommate chat', () => {
    expect(isRoommateChat({ selfRole: 'renter', otherRole: 'renter' })).toBe(true);
    expect(isRoommateChat({ selfRole: 'renter', otherRole: 'renter', hasListing: true })).toBe(false);
    expect(isRoommateChat({ selfRole: 'renter', otherRole: 'host' })).toBe(false);
    expect(isRoommateChat({ selfRole: 'renter', otherRole: 'renter', otherHostType: 'agent' })).toBe(false);
    expect(isRoommateChat({ selfRole: 'renter', otherRole: 'renter', isSupport: true })).toBe(false);
    expect(isRoommateChat({ isGroup: true, groupHasHost: true })).toBe(false);
    expect(isRoommateChat({ isGroup: true, groupHasHost: false })).toBe(true);
    expect(isRoommateChat({ selfRole: 'renter', otherRole: null })).toBe(false);
  });
  it('recognizes the server markers', () => {
    expect(isRenterPlanRequiredError({ message: 'rhome_renter_plan_required: Roommate chats need ...', hint: 'rhome_renter_plan_required' })).toBe(true);
    expect(isRenterPlanRequiredError({ code: RENTER_PLAN_REQUIRED_CODE })).toBe(true);
    expect(isRenterPlanRequiredError({ message: 'network down' })).toBe(false);
    expect(isRenterSwipeLimitError({ hint: 'rhome_renter_swipe_limit' })).toBe(true);
    expect(isRenterGroupLimitError({ message: 'rhome_renter_group_limit: ...' })).toBe(true);
  });
});

describe('Edge Function gate (renterPaywallServer)', () => {
  beforeEach(() => _resetRenterPaywallCache());
  it('switch row missing = OFF: allowed, no extra cap', async () => {
    const g = await gateRenterFeature(fakeAdmin({ users: [{ id: UID, role: 'renter' }] }), UID, 'pi');
    expect(g.blocked).toBeNull(); expect(g.piDailyLimit).toBeNull();
  });
  it('ON: free renter gets a 402 with the upgrade body; host allowed; Plus allowed with the 25/day cap', async () => {
    const free = await gateRenterFeature(fakeAdmin({ config: ON, users: [{ id: UID, role: 'renter' }] }), UID, 'pi');
    expect(free.blocked?.status).toBe(402);
    expect(await free.blocked!.json()).toMatchObject({ code: 'renter_plan_required', feature: 'pi', requiredPlan: 'plus' });
    _resetRenterPaywallCache();
    expect((await gateRenterFeature(fakeAdmin({ config: ON, users: [{ id: UID, role: 'host' }] }), UID, 'pi')).blocked).toBeNull();
    _resetRenterPaywallCache();
    const plus = await gateRenterFeature(fakeAdmin({ config: ON, users: [{ id: UID, role: 'renter' }], subs: [{ user_id: UID, plan: 'plus', status: 'active' }] }), UID, 'pi');
    expect(plus.blocked).toBeNull(); expect(plus.piDailyLimit).toBe(25);
    _resetRenterPaywallCache();
    const staff = await gateRenterFeature(fakeAdmin({ config: ON, users: [{ id: UID, role: 'renter' }], staff: [{ user_id: UID }] }), UID, 'pi');
    expect(staff.blocked).toBeNull();
  });
  it('Pi auto-assembly skips unpaid renters only while ON', async () => {
    const B = '11111111-1111-4111-8111-111111111111';
    expect((await unpaidRenterIdSet(fakeAdmin({}), [UID, B])).size).toBe(0);
    _resetRenterPaywallCache();
    const set = await unpaidRenterIdSet(fakeAdmin({ config: ON, subs: [{ user_id: B, plan: 'elite', status: 'active' }] }), [UID, B]);
    expect([...set]).toEqual([UID]);
  });
  it('every Pi endpoint calls the gate; pi-auto-assemble filters unpaid renters', () => {
    for (const f of ['pi-rerank-deck', 'pi-match-insight', 'pi-parse-preferences', 'ai-match-assistant', 'ai-assistant', 'explain-match', 'ai-ask-about-profile', 'generate-group-suggestions']) {
      const s = src(`supabase/functions/${f}/index.ts`);
      expect(s, f).toMatch(/gateRenterFeature\(supabase, (user\.id|userId), 'pi'/);
      expect(s, f).toMatch(/if \(renterGate\.blocked\) return renterGate\.blocked;/);
    }
    expect(src('supabase/functions/pi-auto-assemble/index.ts')).toMatch(/unpaidRenterIdSet\(supabase, profileUserIds\)/);
  });
});

describe('web checkout for renters (Stripe)', () => {
  const renter = { users: [{ id: UID, role: 'renter' }], subs: [{ user_id: UID, plan: 'basic', status: 'active' }] };
  const fails = async (a: any, body: any, on: boolean, status: number, re: RegExp) => {
    const e: any = await resolveRenterPurchase(a, UID, body, on).then(() => null, (x) => x);
    expect(e).toBeInstanceOf(PurchaseError); expect(e.status).toBe(status); expect(e.message).toMatch(re);
  };
  it('only renter_plus / renter_elite take the renter path', () => {
    expect(isRenterPlanCheckout({ plan: 'renter_plus' })).toBe(true);
    expect(isRenterPlanCheckout({ plan: 'renter_elite' })).toBe(true);
    expect(isRenterPlanCheckout({ plan: 'plus' })).toBe(false);
    expect(isRenterPlanCheckout({ plan: 'host_pro' })).toBe(false);
  });
  it('switch OFF: the old renters-are-free refusal, unchanged', async () => {
    await fails(fakeAdmin(renter), { plan: 'renter_plus' }, false, 400, new RegExp(RENTERS_FREE_REFUSAL.slice(0, 30)));
  });
  it('switch ON: renters can buy monthly Plus / Elite; hosts, other cycles and stacking are refused', async () => {
    const ok = await resolveRenterPurchase(fakeAdmin(renter), UID, { plan: 'renter_elite', priceId: 'price_attacker' }, true);
    expect(ok.plan).toBe('elite'); expect(ok.def.monthlyCents).toBe(2999); expect(ok.cycle).toBe('monthly');
    await fails(fakeAdmin(renter), { plan: 'renter_plus', billingCycle: 'annual' }, true, 400, /monthly/);
    await fails(fakeAdmin({ users: [{ id: UID, role: 'host' }] }), { plan: 'renter_plus' }, true, 403, /renter plans/);
    await fails(fakeAdmin({ users: [{ id: UID, role: 'renter' }], subs: [{ user_id: UID, plan: 'plus', status: 'active', current_period_end: future }] }), { plan: 'renter_elite' }, true, 409, /already have an active subscription/);
  });
  it('checkout body names the plan only; price is chosen by the server', () => {
    expect(renterCheckoutBody('plus', 'https://rhomeapp.io')).toEqual({ purchaseType: 'subscription', plan: 'renter_plus', billingCycle: 'monthly', successUrl: 'https://rhomeapp.io/payment/success?renter_plan=plus', cancelUrl: 'https://rhomeapp.io/plans' });
    const s = src('supabase/functions/create-checkout-session/index.ts');
    expect(s).toMatch(/if \(isRenterPlanCheckout\(body\)\)/);
    expect(s).toMatch(/resolveRenterPurchase\(admin, user\.id, body, await renterPaywallEnabled\(admin\)\)/);
    expect(s).toMatch(/plan_type: 'renter'/);
  });
  it('stripe webhook records renter subscriptions from our renter checkout; still skips any other plus/elite', async () => {
    const sub = (meta: any) => ({ id: 'sub_r', customer: 'cus_r', status: 'active', cancel_at_period_end: false, current_period_end: 1800000000, metadata: { supabase_user_id: UID, ...meta }, items: { data: [] } });
    const ev = (id: string, object: any) => ({ id, type: 'customer.subscription.created', created: 1, data: { object } });
    const a = fakeAdmin({ subs: [{ user_id: UID, plan: 'basic', status: 'active' }] });
    expect((await handleStripeEvent(ev('r1', sub({ plan: 'plus', plan_type: 'renter' })), a)).body).toMatchObject({ applied: { status: 'active', renter_plan: 'plus' } });
    // Draft 03: written to renter_plan_subscriptions, never through apply_provider_subscription (host plan untouched).
    expect(a.rpcCalls.map((c: any) => c.fn)).toEqual(['apply_renter_plan_subscription']);
    expect(a.rpcCalls[0].args).toMatchObject({ p_user_id: UID, p_plan: 'plus', p_status: 'active', p_provider: 'stripe', p_stripe_subscription_id: 'sub_r' });
    expect((await handleStripeEvent(ev('r2', sub({ plan: 'elite' })), fakeAdmin({ subs: [{ user_id: UID, plan: 'basic', status: 'active' }] }))).body).toMatchObject({ skipped: 'renter_plans_not_sold' });
  });
});

describe('client service (switch passed explicitly so both states are tested)', () => {
  beforeEach(() => clearRenterAccessCache());
  const rpc = (data: any, error: any = null) => ({ rpc: vi.fn(async () => ({ data, error })) });
  it('OFF: no RPC, never throws', async () => {
    const d = rpc({ enabled: true, tier: 'free' });
    expect((await getRenterAccess(UID, { enabled: false, deps: d })).gated).toBe(false);
    await assertRenterFeature(UID, 'groups', { enabled: false, deps: d });
    await assertRoommateChatAllowed(UID, { matchId: 'm' }, { enabled: false, deps: d });
    expect(await isRenterFeatureLocked(UID, 'pi', { enabled: false, deps: d })).toBe(false);
    expect(d.rpc).not.toHaveBeenCalled();
  });
  it('ON but server switch OFF or RPC missing (draft not applied): not gated', async () => {
    expect((await getRenterAccess(UID, { enabled: true, deps: rpc({ enabled: false, tier: 'free' }) })).gated).toBe(false);
    clearRenterAccessCache();
    expect((await getRenterAccess(UID, { enabled: true, deps: rpc(null, { code: 'PGRST202', message: 'function not found' }) })).gated).toBe(false);
    expect(accessFromRpc({ enabled: true, tier: 'exempt' })).toMatchObject({ gated: false, exempt: 'staff' });
  });
  it('ON + free renter: assert throws and opens the paywall sheet; Plus passes', async () => {
    const seen: string[] = [];
    const off = onRenterPaywallRequest((r) => seen.push(r));
    await expect(assertRenterFeature(UID, 'groups', { enabled: true, deps: rpc({ enabled: true, tier: 'free' }) })).rejects.toBeInstanceOf(RenterPlanRequiredError);
    expect(seen).toEqual(['groups']);
    clearRenterAccessCache();
    await assertRenterFeature(UID, 'groups', { enabled: true, deps: rpc({ enabled: true, tier: 'plus' }) });
    off();
  });
  it('ON + free renter: roommate chats are blocked, host / listing chats are not', async () => {
    const free = rpc({ enabled: true, tier: 'free' });
    await expect(assertRoommateChatAllowed(UID, { matchId: 'm1' }, { enabled: true, deps: free, chatDeps: { isRoommateScope: async () => true }, openSheet: false })).rejects.toBeInstanceOf(RenterPlanRequiredError);
    await assertRoommateChatAllowed(UID, { matchId: 'm2' }, { enabled: true, deps: free, chatDeps: { isRoommateScope: async () => false } });
    await assertRoommateChatAllowed(UID, { recipientId: 'host' }, { enabled: true, deps: free, chatDeps: { isRoommateScope: async () => false } });
  });
});

describe('paywall copy: price, frequency, auto-renewal, how to cancel, no guarantee; no web steering on iOS', () => {
  it('iOS disclosure', () => {
    const t = autoRenewDisclosure('plus', 'ios').join(' ');
    expect(t).toMatch(/\$14\.99 per month/); expect(t).toMatch(/renews automatically/); expect(t).toMatch(/Apple ID/);
    expect(t).toMatch(/24 hours/); expect(t).toMatch(/Cancel Subscription/);
    expect(t).not.toMatch(/rhomeapp\.io|website|on the web|browser|stripe/i);
  });
  it('web disclosure', () => {
    const t = autoRenewDisclosure('elite', 'web').join(' ');
    expect(t).toMatch(/\$29\.99 per month/); expect(t).toMatch(/until you cancel/); expect(t).toMatch(/Manage subscription/);
  });
  it('no-guarantee line and reason labels', () => {
    expect(NO_MATCH_GUARANTEE).toMatch(/does not guarantee/);
    expect(paywallReasonLabel('swipe_limit')).toMatch(/50/);
    expect(paywallReasonLabel('group_limit')).toMatch(/1 active roommate group/);
  });
  it('store ids match the RevenueCat code and pricing.ts', () => {
    expect(RENTER_STORE_IDS.appleProduct).toEqual({ plus: RENTER_PAID_PLANS.renter_plus.appleProductId, elite: RENTER_PAID_PLANS.renter_elite.appleProductId });
    const rc = src('lib/revenueCat.ts');
    expect(rc).toMatch(/rhome_plus_monthly: \{ plan: 'plus'/); expect(rc).toMatch(/rhome_elite_monthly: \{ plan: 'elite'/);
    expect(rc).toMatch(/RENTER: 'renter_plans'/);
    const wh = src('supabase/functions/_shared/revenuecatEvents.ts');
    expect(wh).toMatch(/RENTER_ENTITLEMENTS: Record<string, 'plus' \| 'elite'> = \{ plus: 'plus', elite: 'elite' \}/);
    expect(wh).toMatch(/RENTER_PAID_PLANS\.renter_plus\.appleProductId\]: 'plus'/);
  });
  it('masks phone numbers and emails only', () => {
    expect(maskContactInfo('call me 212-555-1234 or a@b.co ok').text).toBe('call me \u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022 or \u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022 ok');
    expect(maskContactInfo('see you at 7').masked).toBe(false);
  });
});

describe('draft migration (static checks; not applied)', () => {
  const dir = 'supabase/drafts/renter-plans-1214';
  const sql = src(`${dir}/01_renter_paywall_DRAFT.sql`);
  it('inserts the switch OFF and every trigger returns early while OFF', () => {
    expect(sql).toMatch(/values \('renter_paywall_enabled', false, now\(\)\)/);
    const fns = (sql.match(/create or replace function private\.renter_paywall_[a-z_]+\(\)[\s\S]*?end \$\$;/g) || []).filter((f) => !/function private\.renter_paywall_on\(\)/.test(f));
    expect(fns.length).toBe(9);
    for (const f of fns) expect(f).toMatch(/if not private\.renter_paywall_on\(\) then return new; end if;/);
  });
  it('guards each roommate table; listing interests / host chats / inquiry groups are excluded', () => {
    for (const t of ['interest_cards', 'super_interests', 'messages', 'groups', 'group_members', 'group_messages', 'group_likes', 'group_invites', 'group_join_requests']) {
      expect(sql).toMatch(new RegExp(`create trigger renter_paywall_guard before insert[^;]* on public\\.${t}`));
    }
    expect(sql).toMatch(/if new\.listing_id is null and private\.is_renter\(new\.recipient_id\)/);
    expect(sql).toMatch(/if v_m\.listing_id is not null or coalesce\(v_m\.is_support_thread, false\) then return new;/);
    expect(sql).toMatch(/coalesce\(g\.type, 'roommate'\) <> 'listing_inquiry'/);
    expect(sql).toMatch(/v_today >= 50/); expect(sql).toMatch(/v_active >= 1/);
  });
  it('has a rollback that drops everything it adds', () => {
    const rb = src(`${dir}/01_renter_paywall_DRAFT.rollback.sql`);
    expect(rb).toMatch(/delete from public\.app_config where key = 'renter_paywall_enabled'/);
    expect((rb.match(/drop trigger if exists renter_paywall_guard/g) || []).length).toBe(9);
  });
});

describe('UI wiring (switch OFF = unchanged screens)', () => {
  it('screens are wrapped by the gate, which renders children unchanged while OFF', () => {
    expect(src('components/renterPaywall/RenterGate.tsx')).toMatch(/if \(!RENTER_PAYWALL_ENABLED\) return <>\{children\}<\/>;/);
    expect(src('screens/renter/RoommatesScreen.tsx')).toMatch(/withRenterGate\(RoommatesScreenInner, 'roommate_swipe', 'blur'\)/);
    expect(src('screens/web/WebRoommatesScreen.tsx')).toMatch(/<RenterGateArea reason="roommate_swipe" mode="blur">/);
    expect(src('screens/shared/WhoLikedMeScreen.tsx')).toMatch(/'see_who_liked', 'blur'/);
    expect(src('screens/web/WebAIAssistantScreen.tsx')).toMatch(/withRenterGate\(WebAIAssistantScreenInner, 'pi', 'lock'\)/);
    expect(src('App.tsx')).toMatch(/<RenterPaywallHost \/>/);
    expect(src('components/renterPaywall/RenterPaywallHost.tsx')).toMatch(/if \(!RENTER_PAYWALL_ENABLED\) return null;/);
  });
  it('listing interest and listing inquiry paths are never gated', () => {
    for (const f of ['services/listingInterestService.ts', 'services/listingInquiryService.ts', 'services/apartmentInquiryService.ts']) {
      expect(src(f)).not.toMatch(/renterPaywall|assertRenterFeature/);
    }
    expect(src('services/groupService.ts')).not.toMatch(/createListingInquiryGroup[\s\S]{0,300}assertRenterFeature/);
  });
  it('iOS paywall offers Restore Purchases and Manage; web hides Restore', () => {
    const h = src('hooks/useRenterPurchase.ts');
    expect(h).toMatch(/onRestore: platform === 'web' \? undefined : onRestore/);
    expect(h).toMatch(/APPLE_MANAGE_SUBSCRIPTIONS_URL/);
    expect(src('components/renterPaywall/RenterPaywallView.tsx')).toMatch(/Restore Purchases/);
  });
});
