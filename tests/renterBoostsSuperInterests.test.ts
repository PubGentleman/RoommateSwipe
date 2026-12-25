/**
 * Renter profile boosts + paid Super Interests (Errol, Dec 7 2026 6:07 / 6:09 / 6:18 PM ET).
 * Catalogs, feature flags, webhook crediting (idempotent), deck ordering, server-side spend and alert trigger drafts.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';

const rpcCalls: { fn: string; args: any }[] = [];
const invokeCalls: { fn: string; body: any }[] = [];
let rpcResult: { data: any; error: any } = { data: null, error: null };

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: () => { throw new Error('client must not write tables directly here'); },
    rpc: (fn: string, args: any) => { rpcCalls.push({ fn, args }); return Promise.resolve(rpcResult); },
    functions: { invoke: (fn: string, opts: any) => { invokeCalls.push({ fn, body: opts?.body }); return Promise.resolve({ data: { url: 'https://checkout.stripe.com/x' }, error: null }); } },
  },
}));

import {
  PROFILE_BOOST_TIERS, SUPER_INTEREST_PACKS, SUPER_INTEREST_FREE, RENTER_PROFILE_BOOST_PRODUCTION_DEFAULT, SUPER_INTEREST_PRODUCTION_DEFAULT,
  renterProfileBoostEnabled, superInterestEnabled, RENTER_UPGRADES_LIVE_COPY,
} from '../supabase/functions/_shared/renterMonetization.ts';
import { RENTER_ONE_OFF_PURCHASE_TYPES, refuseRenterOneOffPurchase } from '../supabase/functions/_shared/billing.ts';
import { handleStripeEvent } from '../supabase/functions/_shared/stripeEvents.ts';
import { orderLiveBoostedFirst } from '../services/profileBoostService';
import { sendSuperInterestServer, superInterestBalanceLabel, createSuperInterestPackCheckout } from '../services/superInterestCreditsService';
import { sendSuperInterest } from '../services/superInterestService';
import { RENTER_BOOST_OPTIONS } from '../utils/boostUtils';

const ROOT = path.resolve(__dirname, '..');
const read = (p: string) => readFileSync(path.join(ROOT, p), 'utf8');
const D = 'supabase/drafts/fixes/';

beforeEach(() => { rpcCalls.length = 0; invokeCalls.length = 0; rpcResult = { data: null, error: null }; });

describe('catalogs', () => {
  it('renter profile boosts: 24h $1.99, 3 days $3.99, 7 days $5.99', () => {
    expect(Object.values(PROFILE_BOOST_TIERS).map((t) => [t.hours, t.cents])).toEqual([[24, 199], [72, 399], [168, 599]]);
  });
  it('native renter boost options match the shared catalog', () => {
    expect(RENTER_BOOST_OPTIONS.map((o) => [o.id, o.durationHours, Math.round(o.price * 100)]))
      .toEqual(Object.values(PROFILE_BOOST_TIERS).map((t) => [t.type, t.hours, t.cents]));
  });
  it('Super Interest packs: 1 $0.99, 3 $1.99, 10 $4.99', () => {
    expect(Object.values(SUPER_INTEREST_PACKS).map((p) => [p.id, p.quantity, p.cents])).toEqual([['si_1', 1, 99], ['si_3', 3, 199], ['si_10', 10, 499]]);
  });
  // Dec 24 2026: final Dec 14-15 pricing replaces the Dec 7 allowances (draft 75: 1/week, Plus 5/month, Elite unlimited).
  it('included Super Interests: Free 0/month, Plus 2/month, Elite 5/month, monthly reset, no rollover — same as the draft migration', () => {
    expect(SUPER_INTEREST_FREE).toEqual({ freePerMonth: 0, plusPerMonth: 2, elitePerMonth: 5, reset: 'monthly', rollover: false });
    const mig = read('supabase/migrations/20261225010000_super_interest_monthly_allowance_NOT_APPLIED.sql');
    expect(mig).toContain("SELECT CASE p_plan WHEN 'elite' THEN 5 WHEN 'plus' THEN 2 ELSE 0 END");
    expect(mig).toContain('IF v_month_used < v_allowance THEN');
    expect(mig).not.toContain("v_spent := 'unlimited'");
    expect(mig).not.toContain("v_week_used < 1");
    expect(mig).toContain('NOT APPLIED');
    const sql = read(D + '75_super_interests_server.sql');
    expect(sql).toContain("ELSIF v_plan = 'plus' AND v_month_used < 5 THEN");
    expect(sql).toContain("ELSIF v_plan = 'basic' AND v_week_used < 1 THEN");
    expect(sql).toContain("IF v_plan = 'elite' THEN\n    v_spent := 'unlimited'");
  });
  it('draft 74 hard-codes the same profile boost hours', () => {
    const sql = read(D + '74_renter_profile_boost.sql');
    expect(sql).toContain("CASE p_boost_type WHEN 'quick' THEN 24 WHEN 'standard' THEN 72 WHEN 'extended' THEN 168 END");
  });
});

describe('feature flags: renter profile boosts and Super Interests default OFF for free beta', () => {
  it('production defaults are OFF for beta', () => {
    expect(RENTER_PROFILE_BOOST_PRODUCTION_DEFAULT).toBe(false);
    expect(SUPER_INTEREST_PRODUCTION_DEFAULT).toBe(false);
  });
  it('env switch only honours true/false', () => {
    expect(renterProfileBoostEnabled('false')).toBe(false);
    expect(renterProfileBoostEnabled('true')).toBe(true);
    expect(renterProfileBoostEnabled(undefined)).toBe(false);
    expect(superInterestEnabled('FALSE')).toBe(false);
    expect(superInterestEnabled('0')).toBe(false);
  });
  it('checkout allows profile_boost and super_interest_pack; the 24-Hour Pass, message credits and legacy super_interest are refused', () => {
    const co = read('supabase/functions/create-checkout-session/index.ts');
    expect(co).toContain("'undo_pass'");
    expect(co).toContain("'message_credit'");
    expect(co.indexOf('refuseRenterOneOffPurchase(')).toBeLessThan(co.indexOf("if (purchaseType === 'profile_boost')"));
    for (const t of ['24hr_pass', '24h_pass', 'message_credit', 'message_pack', 'super_interest', 'super_interests', 'undo_pass']) {
      expect(RENTER_ONE_OFF_PURCHASE_TYPES).toContain(t);
    }
    for (const t of ['super_interest', 'super_interests']) expect(refuseRenterOneOffPurchase(t)?.status).toBe(403);
    // Dec 24 2026: the 24-Hour Pass and message credits are OFF by default for the beta, so checkout refuses them with 403.
    for (const t of ['24hr_pass', '24h_pass', 'undo_pass', 'message_credit', 'message_pack']) expect(refuseRenterOneOffPurchase(t)?.status).toBe(403);
    expect(refuseRenterOneOffPurchase('profile_boost')).toBeNull();
    expect(refuseRenterOneOffPurchase('super_interest_pack')).toBeNull();
  });
  it('checkout prices only from the catalog and checks renter role for both new types', () => {
    const co = read('supabase/functions/create-checkout-session/index.ts');
    const pb = co.slice(co.indexOf("if (purchaseType === 'profile_boost')"), co.indexOf("if (purchaseType === 'super_interest_pack')"));
    expect(pb).toContain("role !== 'renter'");
    expect(pb).toContain('unit_amount: tier.cents');
    const si = co.slice(co.indexOf("if (purchaseType === 'super_interest_pack')"), co.indexOf('// Boosts are host-only'));
    expect(si).toContain("role !== 'renter'");
    expect(si).toContain('unit_amount: pack.cents');
    expect(si).toContain('SUPER_INTEREST_PACKS');
  });
});

describe('stripe-webhook: profile boost and Super Interest pack fulfilment', () => {
  const admin = () => {
    const calls: any[] = []; const events = new Set<string>();
    let result: any = { data: 'applied', error: null };
    return {
      calls, setResult: (r: any) => { result = r; },
      from(name: string) {
        if (name === 'stripe_processed_events') {
          return {
            insert: (v: any) => { if (events.has(v.event_id)) return Promise.resolve({ error: { code: '23505' } }); events.add(v.event_id); return Promise.resolve({ error: null }); },
            delete: () => ({ eq: (_: string, id: string) => { events.delete(id); return Promise.resolve({}); } }),
          };
        }
        throw new Error('unexpected table write ' + name);
      },
      rpc(fn: string, args: any) { calls.push({ fn, args }); return Promise.resolve(result); },
    } as any;
  };
  const UID = '835e7f65-5a98-46e0-96a5-3438f31fbb84';
  const ev = (id: string, meta: any, extra: any = {}) => ({ id, type: 'checkout.session.completed', created: 1_765_000_000,
    data: { object: { id: 'cs_r1', mode: 'payment', payment_status: 'paid', amount_total: 399, metadata: meta, ...extra } } });

  it('profile boost -> apply_paid_profile_boost with catalog hours and session id', async () => {
    const a = admin();
    const r = await handleStripeEvent(ev('e1', { type: 'profile_boost_purchase', boost_type: 'standard', duration_hours: '72', supabase_user_id: UID }), a);
    expect(r.status).toBe(200);
    expect(a.calls).toEqual([{ fn: 'apply_paid_profile_boost', args: {
      p_user_id: UID, p_boost_type: 'standard', p_hours: 72, p_started_at: new Date(1_765_000_000 * 1000).toISOString(),
      p_price_cents: 399, p_checkout_session_id: 'cs_r1' } }]);
  });
  it('profile boost with mismatched duration is skipped', async () => {
    const a = admin();
    const r = await handleStripeEvent(ev('e2', { type: 'profile_boost_purchase', boost_type: 'quick', duration_hours: '72', supabase_user_id: UID }), a);
    expect(r.body).toMatchObject({ skipped: 'invalid_duration' });
    expect(a.calls).toEqual([]);
  });
  it('unpaid session is not fulfilled', async () => {
    const a = admin();
    const r = await handleStripeEvent(ev('e3', { type: 'super_interest_pack_purchase', pack_id: 'si_3', quantity: '3', supabase_user_id: UID }, { payment_status: 'unpaid' }), a);
    expect(r.body).toMatchObject({ skipped: 'unpaid' });
    expect(a.calls).toEqual([]);
  });
  it('Super Interest pack -> add_super_interest_credits with the catalog quantity; duplicate event is deduped', async () => {
    const a = admin();
    await handleStripeEvent(ev('e4', { type: 'super_interest_pack_purchase', pack_id: 'si_3', quantity: '3', supabase_user_id: UID }, { amount_total: 199 }), a);
    expect(a.calls).toEqual([{ fn: 'add_super_interest_credits', args: { p_user_id: UID, p_pack_id: 'si_3', p_quantity: 3, p_amount_cents: 199, p_checkout_session_id: 'cs_r1' } }]);
    const r = await handleStripeEvent(ev('e4', { type: 'super_interest_pack_purchase', pack_id: 'si_3', quantity: '3', supabase_user_id: UID }), a);
    expect(r.body).toMatchObject({ deduped: true });
    expect(a.calls).toHaveLength(1);
  });
  it('Super Interest pack quantity must match the catalog', async () => {
    const a = admin();
    const r = await handleStripeEvent(ev('e5', { type: 'super_interest_pack_purchase', pack_id: 'si_3', quantity: '10', supabase_user_id: UID }), a);
    expect(r.body).toMatchObject({ skipped: 'pack_mismatch' });
    expect(a.calls).toEqual([]);
  });
  it('DB says not a renter -> skipped (manual refund), no retry loop', async () => {
    const a = admin(); a.setResult({ data: null, error: { code: '42501' } });
    const r = await handleStripeEvent(ev('e6', { type: 'super_interest_pack_purchase', pack_id: 'si_1', quantity: '1', supabase_user_id: UID }), a);
    expect(r).toMatchObject({ status: 200, body: { skipped: 'not_renter' } });
  });
});

describe('deck ordering: live-boosted renters first', () => {
  it('stable: boosted first, original order kept inside each group', () => {
    const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
    expect(orderLiveBoostedFirst(items, (i) => i.id, new Set(['c', 'd'])).map((i) => i.id)).toEqual(['c', 'd', 'a', 'b']);
    expect(orderLiveBoostedFirst(items, (i) => i.id, new Set()).map((i) => i.id)).toEqual(['a', 'b', 'c', 'd']);
  });
  it('live boosts are read with is_active AND expires_at > now() in the query (expiry checked server-side)', () => {
    const s = read('services/profileBoostService.ts');
    expect(s).toContain(".eq('is_active', true)");
    expect(s).toContain(".gt('expires_at', new Date().toISOString())");
  });
});

describe('Super Interest spend path is server-side', () => {
  beforeEach(() => { process.env.EXPO_PUBLIC_SUPER_INTEREST_ENABLED = 'true'; });
  afterEach(() => { delete process.env.EXPO_PUBLIC_SUPER_INTEREST_ENABLED; });
  it('sendSuperInterestServer calls send_super_interest and maps out-of-credits (P0001)', async () => {
    rpcResult = { data: [{ interest_card_id: 'card1', spent_from: 'free_weekly', free_remaining: 0, paid_credits: 0, unlimited: false }], error: null };
    const ok = await sendSuperInterestServer('r2');
    expect(rpcCalls).toEqual([{ fn: 'send_super_interest', args: { p_recipient_id: 'r2' } }]);
    expect(ok).toMatchObject({ ok: true, cardId: 'card1', spentFrom: 'free_weekly' });
    rpcResult = { data: null, error: { code: 'P0001', message: 'No Super Interests left.' } };
    const no = await sendSuperInterestServer('r3');
    expect(no).toMatchObject({ ok: false, outOfCredits: true });
  });
  it('the legacy sendSuperInterest no longer inserts cards, notifications or usage from the client', async () => {
    const s = read('services/superInterestService.ts');
    expect(s).not.toMatch(/from\('interest_cards'\)\s*\.insert/);
    expect(s).not.toMatch(/from\('notifications'\)\s*\.insert/);
    expect(s).not.toMatch(/from\('usage_tracking'\)\s*\.update/);
    rpcResult = { data: [{ interest_card_id: 'card2', spent_from: 'paid', free_remaining: 0, paid_credits: 1, unlimited: false }], error: null };
    const r = await sendSuperInterest('me', 'them');
    expect(r.interestCard.id).toBe('card2');
    expect(rpcCalls[0].fn).toBe('send_super_interest');
  });
  it('AuthContext no longer changes Super Interest balances in browser storage', () => {
    const s = read('contexts/AuthContext.tsx');
    const start = s.indexOf('const purchaseSuperInterest');
    const fn = s.slice(start, start + 700);
    expect(fn).not.toContain('superInterestsRemaining');
    expect(fn).toContain('success: false');
    const use = s.slice(s.indexOf('const useSuperInterestCredit'), s.indexOf('const canSendColdMessage'));
    expect(use).not.toContain('StorageService');
    expect(use).toContain('refreshSuperInterestBalance');
  });
  it('native RoommatesScreen sends through the server before any local effects', () => {
    const s = read('screens/renter/RoommatesScreen.tsx');
    const h = s.slice(s.indexOf('const handleSuperInterest = async'), s.indexOf("await StorageService.addLike(user.id, currentProfile.id, true)"));
    expect(h).toContain('await sendSuperInterestServer(currentProfile.id');
    expect(h).not.toContain('useSuperInterestCredit()');
    expect(h).not.toContain("type: 'super_like'");
  });
  it('pack checkout sends purchaseType super_interest_pack with the pack id only (no amount)', async () => {
    await createSuperInterestPackCheckout('si_10', 'https://rhomeapp.io/payment/success', 'https://rhomeapp.io/profile/boost');
    expect(invokeCalls[0]).toEqual({ fn: 'create-checkout-session', body: { purchaseType: 'super_interest_pack', packId: 'si_10',
      successUrl: 'https://rhomeapp.io/payment/success', cancelUrl: 'https://rhomeapp.io/profile/boost' } });
    await expect(createSuperInterestPackCheckout('si_99', 'a', 'b')).rejects.toThrow('Unknown Super Interest pack');
  });
  it('balance label', () => {
    expect(superInterestBalanceLabel({ plan: 'basic', freeRemaining: 1, freeAllowance: 1, freePeriod: 'week', resetsAt: null, paidCredits: 3, unlimited: false }))
      .toBe('1 free this week + 3 bought');
    expect(superInterestBalanceLabel({ plan: 'plus', freeRemaining: 4, freeAllowance: 5, freePeriod: 'month', resetsAt: null, paidCredits: 0, unlimited: false }))
      .toBe('4 free this month');
    expect(superInterestBalanceLabel({ plan: 'elite', freeRemaining: null, freeAllowance: null, freePeriod: 'unlimited', resetsAt: null, paidCredits: 0, unlimited: true }))
      .toBe('Unlimited Super Interests');
  });
});

describe('database drafts 74 / 75 / 76', () => {
  it('75: balances are server-only; clients can only SELECT their own', () => {
    const sql = read(D + '75_super_interests_server.sql');
    expect(sql).toContain('REVOKE ALL ON public.super_interest_balances FROM PUBLIC, anon, authenticated;');
    expect(sql).toContain('GRANT SELECT ON public.super_interest_balances TO authenticated;');
    expect(sql).not.toMatch(/GRANT (INSERT|UPDATE|DELETE|ALL)[^;]*super_interest_balances[^;]*TO[^;]*authenticated/);
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.add_super_interest_credits(uuid, text, integer, integer, text) FROM PUBLIC, anon, authenticated;');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.add_super_interest_credits(uuid, text, integer, integer, text) TO service_role;');
  });
  it('75: send_super_interest locks the balance row, is renter-only, spends free before paid, and is idempotent per pair', () => {
    const sql = read(D + '75_super_interests_server.sql');
    const fn = sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION public.send_super_interest'), sql.indexOf('CREATE OR REPLACE FUNCTION public.get_my_super_interest_balance'));
    expect(fn).toContain('SECURITY DEFINER');
    expect(fn).toContain('FOR UPDATE');
    expect(fn).toContain("public.current_app_role() <> 'renter'");
    expect(fn).toContain("'already_sent'");
    expect(fn.indexOf("v_spent := 'free_weekly'")).toBeLessThan(fn.indexOf("v_spent := 'paid'"));
    expect(fn).toContain('sib.paid_credits - 1');
  });
  it('75: weekly / monthly free periods reset on Monday / the 1st, 00:00 America/New_York', () => {
    const sql = read(D + '75_super_interests_server.sql');
    expect(sql).toContain("date_trunc('week', p_at AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York'");
    expect(sql).toContain("date_trunc('month', p_at AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York'");
    expect(sql).toContain('v_bal.free_weekly_period_start < v_week THEN 0');
  });
  it('75: add_super_interest_credits is idempotent per Checkout Session and renter-only', () => {
    const sql = read(D + '75_super_interests_server.sql');
    const fn = sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION public.add_super_interest_credits'));
    expect(fn).toContain("pg_advisory_xact_lock(hashtext('superinterest:' || p_checkout_session_id))");
    expect(fn).toContain("RETURN 'duplicate'");
    expect(fn).toContain("IF v_role <> 'renter' THEN RAISE EXCEPTION 'Super Interests are for renter accounts'");
  });
  it('74: apply_paid_profile_boost service-role only, idempotent, renter-only, extends live boost', () => {
    const sql = read(D + '74_renter_profile_boost.sql');
    expect(sql).toContain("RETURN 'duplicate'");
    expect(sql).toContain("IF v_role <> 'renter' THEN RAISE EXCEPTION 'profile boosts are for renter accounts'");
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.apply_paid_profile_boost(uuid, text, integer, timestamptz, integer, text) FROM PUBLIC, anon, authenticated;');
  });
  it('76: alert trigger writes the recipient notification; direct client super_interest inserts are refused', () => {
    const sql = read(D + '76_super_interest_alert_trigger.sql');
    expect(sql).toContain('CREATE TRIGGER interest_cards_super_interest_alert AFTER INSERT ON public.interest_cards');
    expect(sql).toContain('INSERT INTO public.notifications (user_id, type, title, body, data)');
    expect(sql).toContain("VALUES (NEW.recipient_id, 'super_interest'");
    expect(sql).toContain('CREATE TRIGGER interest_cards_super_interest_guard BEFORE INSERT ON public.interest_cards');
    expect(sql).toContain("NEW.action = 'super_interest' AND current_user IN ('anon', 'authenticated')");
  });
  it('every new draft has a rollback, and the always-aborting test covers 72-76', () => {
    for (const f of ['74_renter_profile_boost', '75_super_interests_server', '76_super_interest_alert_trigger']) {
      expect(read(D + f + '.rollback.sql')).toMatch(/DROP (FUNCTION|TABLE|TRIGGER)/);
    }
    const t = read(D + '72_76_renter_boosts_super_interests.test_always_aborts.sql');
    for (const i of ['\\i 72_listing_boost_server_functions.sql', '\\i 73_lock_boost_client_writes.sql', '\\i 74_renter_profile_boost.sql',
      '\\i 75_super_interests_server.sql', '\\i 76_super_interest_alert_trigger.sql']) expect(t).toContain(i);
    expect(t).toContain('RAISE EXCEPTION');
    expect(t.trim().endsWith('ROLLBACK;')).toBe(true);
  });
});
