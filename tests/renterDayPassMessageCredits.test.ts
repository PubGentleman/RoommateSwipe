/**
 * Dec 7 2026, Errol 9:02 PM ET: 24-Hour Pass ($2.99) and message credit packs (1/$0.99, 3/$1.99, 10/$4.99) go live on web.
 * Grants only in the webhook (checkout.session.completed, idempotent by session id via draft 98 RPCs).
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import {
  RENTER_DAY_PASS, RENTER_DAY_PASS_INCLUDES, MESSAGE_CREDIT_PACKS, ONE_TIME_CHARGE_LABEL, RENTER_UPGRADES_FULL_COPY,
  RENTER_UPGRADES_LIVE_COPY, renterDayPassEnabled, messageCreditsEnabled,
  RENTER_DAY_PASS_PRODUCTION_DEFAULT, MESSAGE_CREDITS_PRODUCTION_DEFAULT,
} from '../supabase/functions/_shared/renterMonetization.ts';
import { refuseRenterOneOffPurchase, canonicalRenterPurchaseType } from '../supabase/functions/_shared/billing.ts';
import { handleStripeEvent } from '../supabase/functions/_shared/stripeEvents.ts';
import { mapRenterAddons, passTimeLeftLabel } from '../services/renterAddonsService';

const ROOT = path.resolve(__dirname, '..');
const read = (p: string) => readFileSync(path.join(ROOT, p), 'utf8');
const UID = '11111111-2222-4333-8444-555555555555';

function mockAdmin(rpcResult: { data?: any; error?: any } = { data: 'applied' }) {
  const rpc = vi.fn(async () => rpcResult);
  const del = { eq: vi.fn(async () => ({})) };
  const admin = {
    rpc,
    from: vi.fn(() => ({ insert: vi.fn(async () => ({ error: null })), delete: vi.fn(() => del) })),
  };
  return { admin, rpc, del };
}
const evt = (meta: Record<string, any>, extra: Record<string, any> = {}) => ({
  id: 'evt_test_98', type: 'checkout.session.completed', created: 1765155600,
  data: { object: { id: 'cs_test_98', payment_status: 'paid', amount_total: 299, metadata: meta, ...extra } },
});

describe('catalog (Errol final spec)', () => {
  it('24-Hour Pass is $2.99 for 24h: unlimited undo, 5 Super Interests, 20 conversations', () => {
    expect(RENTER_DAY_PASS).toMatchObject({ id: 'day_pass_24h', cents: 299, hours: 24, superInterests: 5, conversationCap: 20, unlimitedUndo: true });
    expect(RENTER_DAY_PASS_INCLUDES.join(' ')).toMatch(/[Uu]nlimited undo/);
    expect(RENTER_DAY_PASS_INCLUDES.join(' ')).toMatch(/5 Super Interests/);
    expect(RENTER_DAY_PASS_INCLUDES.join(' ')).toMatch(/20/);
  });
  it('message credit packs are 1/$0.99, 3/$1.99, 10/$4.99', () => {
    expect(Object.values(MESSAGE_CREDIT_PACKS).map((p) => [p.id, p.quantity, p.cents])).toEqual([
      ['mc_1', 1, 99], ['mc_3', 3, 199], ['mc_10', 10, 499],
    ]);
  });
  it('labels and Legal line', () => {
    expect(ONE_TIME_CHARGE_LABEL).toBe('One-time charge, not a subscription');
    const full = 'Free includes 0 Super Interests a month. Plus ($14.99/mo) includes 2 Super Interests a month, and Elite ($29.99/mo) includes 5 Super Interests a month. Included Super Interests reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99.';
    expect(RENTER_UPGRADES_FULL_COPY).toBe(full);
    expect(RENTER_UPGRADES_LIVE_COPY).toBe(full);
  });
  it('flags default OFF for the beta (Dec 24 2026) and can be switched back on with env true', () => {
    expect(RENTER_DAY_PASS_PRODUCTION_DEFAULT).toBe(false);
    expect(MESSAGE_CREDITS_PRODUCTION_DEFAULT).toBe(false);
    expect(renterDayPassEnabled(undefined)).toBe(false);
    expect(messageCreditsEnabled(undefined)).toBe(false);
    expect(renterDayPassEnabled('false')).toBe(false);
    expect(messageCreditsEnabled('false')).toBe(false);
    expect(renterDayPassEnabled('true')).toBe(true);
    expect(messageCreditsEnabled('true')).toBe(true);
  });
});

describe('checkout', () => {
  it('pass and credit types are canonicalised but refused with 403 while OFF for the beta (Dec 24 2026)', () => {
    for (const t of ['undo_pass', 'undo', '24hr_pass', '24h_pass', '24_hour_undo_pass', 'day_pass']) {
      const e = refuseRenterOneOffPurchase(t);
      expect(e?.status, t).toBe(403);
      expect(e?.message).toBe('The 24-Hour Pass is not on sale right now.');
      expect(canonicalRenterPurchaseType(t)).toBe('undo_pass');
    }
    for (const t of ['message_credit', 'message_credits', 'message_pack', 'chat_pack']) {
      const e = refuseRenterOneOffPurchase(t);
      expect(e?.status, t).toBe(403);
      expect(e?.message).toBe('Message credits are not on sale right now.');
      expect(canonicalRenterPurchaseType(t)).toBe('message_credit');
    }
    expect(refuseRenterOneOffPurchase('super_interest')?.status).toBe(403);
  });
  it('create-checkout-session: renter-only one-time payment priced from the catalog, no Coming-soon 403', () => {
    const co = read('supabase/functions/create-checkout-session/index.ts');
    const pass = co.slice(co.indexOf("if (purchaseType === 'undo_pass')"), co.indexOf("if (purchaseType === 'message_credit')"));
    expect(pass).toContain("role !== 'renter'");
    expect(pass).toContain("mode: 'payment'");
    expect(pass).toContain('unit_amount: pass.cents');
    expect(pass).toContain('pass = RENTER_DAY_PASS');
    expect(pass).toContain('day_pass_purchase');
    const mc = co.slice(co.indexOf("if (purchaseType === 'message_credit')"));
    expect(mc).toContain("role !== 'renter'");
    expect(mc).toContain("mode: 'payment'");
    expect(mc).toContain('MESSAGE_CREDIT_PACKS');
    expect(mc).toContain('message_credit_purchase');
    expect(co).not.toContain('RENTER_UPGRADES_COMING_COPY');
  });
});

describe('webhook grants', () => {
  it('day pass: paid session calls grant_renter_day_pass with the session id and purchase time', async () => {
    const { admin, rpc } = mockAdmin();
    const r = await handleStripeEvent(evt({ type: 'day_pass_purchase', supabase_user_id: UID, pass_id: 'day_pass_24h' }), admin);
    expect(r.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('grant_renter_day_pass', {
      p_user_id: UID, p_pass_id: 'day_pass_24h', p_amount_cents: 299, p_checkout_session_id: 'cs_test_98',
      p_started_at: new Date(1765155600 * 1000).toISOString(),
    });
  });
  it('day pass: unpaid or unknown pass grants nothing', async () => {
    const a = mockAdmin();
    expect((await handleStripeEvent(evt({ type: 'day_pass_purchase', supabase_user_id: UID, pass_id: 'day_pass_24h' }, { payment_status: 'unpaid' }), a.admin)).body.skipped).toBe('unpaid');
    const b = mockAdmin();
    expect((await handleStripeEvent(evt({ type: 'day_pass_purchase', supabase_user_id: UID, pass_id: 'x' }), b.admin)).body.skipped).toBe('unknown_pass');
    expect(a.rpc).not.toHaveBeenCalled();
    expect(b.rpc).not.toHaveBeenCalled();
  });
  it('message credits: quantity must match the pack', async () => {
    const a = mockAdmin();
    const r = await handleStripeEvent(evt({ type: 'message_credit_purchase', supabase_user_id: UID, pack_id: 'mc_3', quantity: '3' }, { amount_total: 199 }), a.admin);
    expect(r.status).toBe(200);
    expect(a.rpc).toHaveBeenCalledWith('add_message_credits', { p_user_id: UID, p_pack_id: 'mc_3', p_quantity: 3, p_amount_cents: 199, p_checkout_session_id: 'cs_test_98' });
    const b = mockAdmin();
    expect((await handleStripeEvent(evt({ type: 'message_credit_purchase', supabase_user_id: UID, pack_id: 'mc_3', quantity: '10' }), b.admin)).body.skipped).toBe('pack_mismatch');
    expect(b.rpc).not.toHaveBeenCalled();
  });
  it('non-renter is skipped with 200; other RPC errors return 500 and release the event claim', async () => {
    const a = mockAdmin({ error: { code: '42501' } });
    expect((await handleStripeEvent(evt({ type: 'day_pass_purchase', supabase_user_id: UID, pass_id: 'day_pass_24h' }), a.admin)).body.skipped).toBe('not_renter');
    const b = mockAdmin({ error: { code: 'XX000' } });
    const r = await handleStripeEvent(evt({ type: 'message_credit_purchase', supabase_user_id: UID, pack_id: 'mc_1', quantity: 1 }), b.admin);
    expect(r.status).toBe(500);
    expect(b.del.eq).toHaveBeenCalledWith('event_id', 'evt_test_98');
  });
  it('legacy payment intents for one-offs never grant', async () => {
    const { admin, rpc } = mockAdmin();
    const r = await handleStripeEvent({ id: 'evt_pi', type: 'payment_intent.succeeded', data: { object: { metadata: { type: 'undo_pass' } } } }, admin);
    expect(r.body.skipped).toBe('renter_one_off_not_sold');
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe('client', () => {
  it('maps get_my_renter_addons and formats time left', () => {
    const m = mapRenterAddons({ message_credits: 3, pass_active: true, pass_expires_at: '2026-12-08T02:00:00Z', pass_seconds_left: 3700,
      pass_super_interests_left: 5, pass_conversations_left: 20, pass_unlimited_undo: true, undos_used_today: 0, undo_limit: 1, undo_unlimited: true });
    expect(m).toMatchObject({ messageCredits: 3, passActive: true, passSuperInterestsLeft: 5, passConversationsLeft: 20 });
    expect(passTimeLeftLabel(3700)).toMatch(/1h/);
  });
  it('web boost screen confirms price and inclusions before Stripe and labels one-time', () => {
    const s = read('screens/web/WebProfileBoostScreen.tsx');
    expect(s).toContain('day-pass-card');
    expect(s).toContain('message-credits-card');
    const buy = s.slice(s.indexOf('const buyPass'), s.indexOf('const buyCredits'));
    expect(buy.indexOf('confirmAction(')).toBeLessThan(buy.indexOf('createDayPassCheckout('));
    expect(buy).toContain('RENTER_DAY_PASS_INCLUDES');
    expect(buy).toContain('ONE_TIME_CHARGE_LABEL');
    const mc = s.slice(s.indexOf('const buyCredits'), s.indexOf('const boostedUntil'));
    expect(mc.indexOf('confirmAction(')).toBeLessThan(mc.indexOf('createMessageCreditCheckout('));
    expect(s).toContain('passTimeLeftLabel(');
    expect(s).toContain('messageCredits');
  });
  it('web message button spends through the server function', () => {
    const s = read('screens/web/WebRoommateDetailScreen.tsx');
    expect(s).toContain('sendMessageRequest(');
    expect(read('services/renterAddonsService.ts')).toContain("'send_message_request'");
  });
  it('draft 98 files exist in the shared fixes folder', () => {
    for (const f of ['98_renter_day_pass_message_credits.sql', '98_renter_day_pass_message_credits.rollback.sql', '98_renter_day_pass_message_credits.test_always_aborts.sql']) {
      expect(existsSync(path.join(ROOT, 'supabase/drafts/fixes', f)), f).toBe(true);
    }
  });
});

describe('beta OFF by default (Dec 24 2026)', () => {
  it('server refuses before any Stripe session is created, and the client checkout helpers refuse too', () => {
    const co = read('supabase/functions/create-checkout-session/index.ts');
    expect(co.indexOf('refuseRenterOneOffPurchase(rawPurchaseType)')).toBeGreaterThan(-1);
    expect(co.indexOf('refuseRenterOneOffPurchase(rawPurchaseType)')).toBeLessThan(co.indexOf("if (purchaseType === 'undo_pass')"));
    expect(co.indexOf('refuseRenterOneOffPurchase(rawPurchaseType)')).toBeLessThan(co.indexOf("if (purchaseType === 'message_credit')"));
    const svc = read('services/renterAddonsService.ts');
    expect(svc).toContain("if (!renterDayPassEnabled()) throw new Error('The 24-Hour Pass is not on sale right now.')");
    expect(svc).toContain("if (!messageCreditsEnabled()) throw new Error('Message credits are not on sale right now.')");
  });
  it('web boost screen hides the 24-Hour Pass and message credit cards while they are off', () => {
    const s = read('screens/web/WebProfileBoostScreen.tsx');
    expect(s).toMatch(/\{passLive \? \(\s*<Card[^>]*>\s*<View testID="day-pass-card" \/>/);
    expect(s).toMatch(/\{creditsLive \? \(\s*<Card[^>]*>\s*<View testID="message-credits-card" \/>/);
  });
  it('web roommate message button does not point to pass/credit prices while both are off', () => {
    const s = read('screens/web/WebRoommateDetailScreen.tsx');
    expect(s).toContain('if (!renterDayPassEnabled() && !messageCreditsEnabled())');
    expect(s.indexOf('if (!renterDayPassEnabled() && !messageCreditsEnabled())')).toBeLessThan(s.indexOf('See prices?`'));
  });
  it('catalog definitions stay in place for later /admin switches', () => {
    expect(RENTER_DAY_PASS.id).toBe('day_pass_24h');
    expect(Object.keys(MESSAGE_CREDIT_PACKS)).toEqual(['mc_1', 'mc_3', 'mc_10']);
  });
});
