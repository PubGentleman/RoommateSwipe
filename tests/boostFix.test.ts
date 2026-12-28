/**
 * Listing boost fix (Errol, Dec 7 2026): 24 hours $2.99 / 3 days $4.99 / 7 days $7.99 everywhere, any host can buy,
 * renters can't, boost state only written by the server, live boosts first in renter feeds with a "Boosted" label.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';

const rpcCalls: { fn: string; args: any }[] = [];
const queries: { table: string; calls: [string, any[]][] }[] = [];
let rpcResult: { data: any; error: any } = { data: null, error: null };
let tableRows: Record<string, any[]> = {};

vi.mock('../lib/supabase', () => {
  const builder = (table: string) => {
    const rec = { table, calls: [] as [string, any[]][] };
    queries.push(rec);
    const q: any = {};
    for (const m of ['select', 'eq', 'gt', 'gte', 'lt', 'lte', 'order', 'limit', 'in', 'is']) {
      q[m] = (...a: any[]) => { rec.calls.push([m, a]); return q; };
    }
    q.then = (res: any) => {
      const boosted = rec.calls.some(([m, a]) => m === 'eq' && a[0] === 'boost_active');
      const rows = (tableRows[table] || []).filter((r) => !boosted || (r.boost_active && Date.parse(r.boost_expires_at) > Date.now()));
      return Promise.resolve({ data: rows, error: null, count: rows.length }).then(res);
    };
    return q;
  };
  return {
    supabase: {
      from: (t: string) => builder(t),
      rpc: (fn: string, args: any) => { rpcCalls.push({ fn, args }); return Promise.resolve(rpcResult); },
    },
  };
});

import { BOOST_TIERS, BOOST_PACK_CATALOG, isListingBoostActive, orderBoostedFirst, boostTypeForDuration } from '../supabase/functions/_shared/boosts.ts';
import { BOOST_OPTIONS, BOOST_PACKS, HOST_PLANS, calculateBoostExpiry } from '../utils/hostPricing';
import { activateListingBoost, canPurchaseBoost, maxSimultaneousBoosts, getMyBoostBalance } from '../services/listingBoostService';
import { useBoostCredit, purchaseBoostPack } from '../services/boostPurchaseService';
import { getListings, mergeBoostedFirst, listingBoostFromRow, mapListingToProperty } from '../services/listingService';
import { mapToWebListing } from '../screens/web/_listings';
import { handleStripeEvent } from '../supabase/functions/_shared/stripeEvents.ts';

const ROOT = path.resolve(__dirname, '..');
const read = (p: string) => readFileSync(path.join(ROOT, p), 'utf8');
const HOUR = 3_600_000;
const iso = (ms: number) => new Date(ms).toISOString();

beforeEach(() => { rpcCalls.length = 0; queries.length = 0; rpcResult = { data: null, error: null }; tableRows = {}; });

describe('duration catalog (one source of truth)', () => {
  it('is 24 hours $2.99, 3 days $4.99, 7 days $7.99', () => {
    expect([BOOST_TIERS.quick.hours, BOOST_TIERS.quick.cents, BOOST_TIERS.quick.duration]).toEqual([24, 299, '24h']);
    expect([BOOST_TIERS.standard.hours, BOOST_TIERS.standard.cents, BOOST_TIERS.standard.duration]).toEqual([72, 499, '72h']);
    expect([BOOST_TIERS.extended.hours, BOOST_TIERS.extended.cents, BOOST_TIERS.extended.duration]).toEqual([168, 799, '7d']);
    expect(Object.values(BOOST_TIERS).map((t) => t.stripeName)).toEqual(['24-hour Listing Boost', '3-day Listing Boost', '7-day Listing Boost']);
  });
  it('keeps the live pack prices', () => {
    const cents = Object.fromEntries(Object.values(BOOST_PACK_CATALOG).map((p) => [p.id, p.totalCents]));
    expect(cents).toEqual({ quick_1: 299, quick_3: 747, quick_5: 995, quick_10: 1490, std_1: 499, std_3: 1197, std_5: 1745, std_10: 2990, ext_1: 799, ext_3: 1947, ext_5: 2995, ext_10: 4990 });
  });
  it('client options and packs are generated from the server catalog', () => {
    expect(BOOST_OPTIONS.map((o) => [o.id, o.duration, o.price])).toEqual([['quick', '24h', 2.99], ['standard', '72h', 4.99], ['extended', '7d', 7.99]]);
    for (const t of ['quick', 'standard', 'extended'] as const) {
      for (const p of BOOST_PACKS[t]) expect(Math.round(p.totalPrice * 100)).toBe(BOOST_PACK_CATALOG[p.id].totalCents);
    }
    expect(Date.parse(calculateBoostExpiry('72h')) - Date.now()).toBeGreaterThan(71.9 * HOUR);
    expect(boostTypeForDuration('7d')).toBe('extended');
  });
  it('checkout, webhook and the SQL draft use the same durations', () => {
    const checkout = read('supabase/functions/create-checkout-session/index.ts');
    expect(checkout).toContain("from '../_shared/boosts.ts'");
    expect(checkout).not.toMatch(/BOOST_PRICE_CENTS|BOOST_DURATION_HOURS|STRIPE_PRICE_BOOST_/);
    const events = read('supabase/functions/_shared/stripeEvents.ts');
    expect(events).toContain("from './boosts.ts'");
    const sql = read('supabase/drafts/fixes/72_listing_boost_server_functions.sql');
    expect(sql).toMatch(/WHEN 'quick' THEN 24 WHEN 'standard' THEN 72 WHEN 'extended' THEN 168/);
    expect(sql).toMatch(/WHEN 'quick' THEN '24h' WHEN 'standard' THEN '72h' WHEN 'extended' THEN '7d'/);
  });
  it('no 6-hour / 12-hour boost copy is left in boost UI', () => {
    const files = ['screens/web/WebListingBoostScreen.tsx', 'screens/web/WebBoostPacksScreen.tsx', 'screens/web/WebBoostManagementScreen.tsx',
      'screens/host/ListingBoostScreen.tsx', 'screens/host/HostPricingScreen.tsx', 'contexts/AuthContext.tsx', 'utils/hostPricing.ts'];
    for (const f of files) {
      const s = read(f);
      expect(s, f).not.toMatch(/\b(6|12)[- ]hours?\b(?! of)/i);
      expect(s, f).not.toMatch(/quick:\s*6,\s*standard:\s*12/);
      expect(s, f).not.toContain('Boost again starting at $2.99');
    }
  });
});

describe('any host can buy boosts (paid-plan gate removed)', () => {
  it('host on any plan can buy; renters cannot', () => {
    expect(canPurchaseBoost({ role: 'host' })).toBe(true);
    expect(canPurchaseBoost({ role: 'renter' })).toBe(false);
    expect(canPurchaseBoost(null)).toBe(false);
    expect(maxSimultaneousBoosts('free')).toBe(1);
    expect(maxSimultaneousBoosts('pro')).toBeGreaterThan(1);
  });
  it('web and native screens no longer lock boosts behind a paid plan', () => {
    const web = read('screens/web/WebListingBoostScreen.tsx');
    expect(web).not.toContain('Boosts require a paid host plan');
    expect(web).not.toMatch(/planLimits\.hasBoosts/);
    const native = read('screens/host/ListingBoostScreen.tsx');
    expect(native).not.toContain('Boosts Available on Starter+');
    expect(native).not.toMatch(/planLimits\.hasBoosts/);
    expect(HOST_PLANS.free.features.locked).not.toContain('Listing boosts');
  });
  it('checkout refuses boosts for non-host accounts', () => {
    const checkout = read('supabase/functions/create-checkout-session/index.ts');
    expect(checkout).toMatch(/purchaseType === 'boost' \|\| purchaseType === 'boost_pack'[\s\S]{0,200}rpc\('is_host_account'\)/);
  });
});

describe('renter feeds: live boosts first, expiry in the query', () => {
  const now = Date.now();
  const live = { id: 'b', created_at: iso(now - 9 * HOUR), boost_active: true, boost_expires_at: iso(now + 5 * HOUR), boost_duration: '72h', boost_includes_featured_badge: true };
  const expired = { id: 'e', created_at: iso(now - HOUR), boost_active: true, boost_expires_at: iso(now - HOUR), boost_duration: '24h' };
  const plain = { id: 'p', created_at: iso(now - 2 * HOUR), boost_active: false, boost_expires_at: null };

  it('isListingBoostActive needs boost_active and a future expiry', () => {
    expect(isListingBoostActive(live, now)).toBe(true);
    expect(isListingBoostActive(expired, now)).toBe(false);
    expect(isListingBoostActive(plain, now)).toBe(false);
    expect(isListingBoostActive({ boost_active: false, boost_expires_at: iso(now + HOUR) }, now)).toBe(false);
  });
  it('mergeBoostedFirst puts live boosts on top, dedupes, keeps expired in normal order', () => {
    const out = mergeBoostedFirst([live, expired], [expired, plain, live], now).map((r) => r.id);
    expect(out).toEqual(['b', 'e', 'p']);
    expect(orderBoostedFirst([1, 2, 3, 4], (n) => n % 2 === 0)).toEqual([2, 4, 1, 3]);
  });
  it('getListings page 1 asks the database for live boosts (boost_active + boost_expires_at > now)', async () => {
    tableRows.listings = [expired, plain, live];
    const r = await getListings({ pageSize: 20 });
    expect(r.data.map((x) => x.id)[0]).toBe('b');
    const boostedQ = queries.find((q) => q.calls.some(([m, a]) => m === 'eq' && a[0] === 'boost_active' && a[1] === true));
    expect(boostedQ).toBeTruthy();
    expect(boostedQ!.calls.some(([m, a]) => m === 'gt' && a[0] === 'boost_expires_at')).toBe(true);
    expect(boostedQ!.calls.some(([m, a]) => m === 'eq' && a[0] === 'is_active' && a[1] === true)).toBe(true);
  });
  it('later pages do not repeat boosted rows', async () => {
    tableRows.listings = [plain];
    await getListings({ pageSize: 20, cursor: iso(now) });
    expect(queries.some((q) => q.calls.some(([m, a]) => m === 'eq' && a[0] === 'boost_active'))).toBe(false);
  });
  it('web cards say Boosted; nothing reads is_featured', () => {
    expect(mapToWebListing(live).badge).toBe('Boosted');
    expect(mapToWebListing(live).boosted).toBe(true);
    expect(mapToWebListing(expired).boosted).toBe(false);
    expect(mapToWebListing({ ...plain, is_featured: true }).featured).toBe(false);
    expect(mapListingToProperty({ ...plain, is_featured: true }).featured).toBe(false);
    const explore = read('screens/web/WebExploreScreen.tsx');
    expect(explore).toContain('boosted: l.boosted');
    expect(read('components/listingDetail/A1ApartmentCard.tsx')).toContain('BOOSTED');
    expect(explore).toContain('orderBoostedFirst(');
    expect(explore).not.toMatch(/tab === 'foryou'\) list = list\.filter\(\(l\) => l\.featured\)/);
  });
  it('native mapping reads the real columns', () => {
    const b = listingBoostFromRow(live)!;
    expect([b.boostType, b.duration, b.isActive, b.includesFeaturedBadge]).toEqual(['standard', '72h', true, true]);
    expect(listingBoostFromRow(expired)!.isActive).toBe(false);
    expect(listingBoostFromRow(plain)).toBeUndefined();
    expect(mapListingToProperty(live).listingBoost?.isActive).toBe(true);
    expect(read('screens/renter/ExploreScreen.tsx')).not.toContain('purchases.listingBoosts');
  });
});

describe('spending a credit goes through the server RPC', () => {
  it('activateListingBoost calls activate_listing_boost and returns the server result', async () => {
    rpcResult = { data: [{ expires_at: iso(Date.now() + 24 * HOUR), credits_remaining: 6, free_boosts_remaining: 0 }], error: null };
    const r = await activateListingBoost('ee767b24-2ec3-48c3-baa2-8209941273da', 'quick', 'credit');
    expect(rpcCalls).toEqual([{ fn: 'activate_listing_boost', args: { p_listing_id: 'ee767b24-2ec3-48c3-baa2-8209941273da', p_boost_type: 'quick', p_source: 'credit' } }]);
    expect(r).toMatchObject({ ok: true, creditsRemaining: 6 });
  });
  it('server refusals reach the UI and nothing is written client-side', async () => {
    rpcResult = { data: null, error: { code: 'P0001', message: 'No standard boost credits left.' } };
    const r = await activateListingBoost('l1', 'standard', 'credit');
    expect(r).toEqual({ ok: false, message: 'No standard boost credits left.' });
    expect(queries).toEqual([]);
    expect((await activateListingBoost('l1', 'mega' as any, 'credit')).ok).toBe(false);
  });
  it('useBoostCredit needs a listing and uses the RPC; purchaseBoostPack never grants credits', async () => {
    expect((await useBoostCredit('u', 'quick')).success).toBe(false);
    rpcResult = { data: [{ expires_at: iso(Date.now() + HOUR), credits_remaining: 2, free_boosts_remaining: 0 }], error: null };
    expect(await useBoostCredit('u', 'quick', 'l1')).toMatchObject({ success: true, remaining: 2 });
    expect(rpcCalls[0].fn).toBe('activate_listing_boost');
    rpcCalls.length = 0;
    const p = await purchaseBoostPack('u', 'quick_5');
    expect(p.success).toBe(false);
    expect(rpcCalls).toEqual([]);
    expect(queries).toEqual([]);
  });
  it('balance comes from get_my_boost_balance', async () => {
    rpcResult = { data: [{ quick: 7, standard: 0, extended: 1, free_boosts_remaining: 2 }], error: null };
    expect(await getMyBoostBalance()).toEqual({ quick: 7, standard: 0, extended: 1, freeBoostsRemaining: 2 });
  });
  it('no client code writes boost state directly', () => {
    const files = ['screens/web/WebListingBoostScreen.tsx', 'screens/host/ListingBoostScreen.tsx', 'services/boostPurchaseService.ts',
      'services/boostManagementService.ts', 'services/listingService.ts', 'screens/web/WebMyListingsScreen.tsx', 'screens/host/MyListingsScreen.tsx', 'contexts/AuthContext.tsx'];
    for (const f of files) {
      const s = read(f);
      expect(s, f).not.toMatch(/is_boosted|boosted_until|is_featured:|'is_featured'/);
      expect(s, f).not.toMatch(/from\('boost_history'\)\s*\.insert/);
      expect(s, f).not.toMatch(/applyListingBoost\(|updateBoostCredits\(/);
    }
  });
});

describe('stripe-webhook boost paths call the atomic, idempotent RPCs', () => {
  const admin = () => {
    const calls: any[] = []; const events = new Set<string>(); const tableWrites: string[] = [];
    let result: any = { data: 'applied', error: null };
    return {
      calls, tableWrites, setResult: (r: any) => { result = r; },
      from(name: string) {
        if (name === 'stripe_processed_events') {
          return {
            insert: (v: any) => { if (events.has(v.event_id)) return Promise.resolve({ error: { code: '23505' } }); events.add(v.event_id); return Promise.resolve({ error: null }); },
            delete: () => ({ eq: (_: string, id: string) => { events.delete(id); return Promise.resolve({}); } }),
          };
        }
        tableWrites.push(name);
        throw new Error('unexpected table write ' + name);
      },
      rpc(fn: string, args: any) { calls.push({ fn, args }); return Promise.resolve(result); },
    } as any;
  };
  const UID = 'dc65704b-f40e-4d82-9ad0-5ae9cf045756';
  const LID = 'ee767b24-2ec3-48c3-baa2-8209941273da';
  const ev = (id: string, meta: any, extra: any = {}) => ({ id, type: 'checkout.session.completed', created: 1_765_000_000,
    data: { object: { id: 'cs_test_1', mode: 'payment', payment_status: 'paid', amount_total: 499, metadata: meta, ...extra } } });

  it('paid listing boost -> apply_paid_listing_boost with the catalog hours and the session id', async () => {
    const a = admin();
    const r = await handleStripeEvent(ev('evt_1', { type: 'boost_purchase', boost_type: 'standard', listing_id: LID, duration_hours: '72', supabase_user_id: UID }), a);
    expect(r.status).toBe(200);
    expect(a.calls).toEqual([{ fn: 'apply_paid_listing_boost', args: {
      p_listing_id: LID, p_host_id: UID, p_boost_type: 'standard', p_hours: 72,
      p_started_at: new Date(1_765_000_000 * 1000).toISOString(), p_price_cents: 499, p_checkout_session_id: 'cs_test_1' } }]);
    expect(a.tableWrites).toEqual([]);
  });
  it('old 12-hour metadata is refused (never activates a different duration than was sold)', async () => {
    const a = admin();
    const r = await handleStripeEvent(ev('evt_2', { type: 'boost_purchase', boost_type: 'standard', listing_id: LID, duration_hours: '12', supabase_user_id: UID }), a);
    expect(r.body).toMatchObject({ skipped: 'invalid_duration' });
    expect(a.calls).toEqual([]);
  });
  it('ownership mismatch is logged and not retried forever', async () => {
    const a = admin(); a.setResult({ data: null, error: { code: '42501', message: 'ownership mismatch' } });
    const r = await handleStripeEvent(ev('evt_3', { type: 'boost_purchase', boost_type: 'quick', listing_id: LID, duration_hours: '24', supabase_user_id: UID }), a);
    expect(r).toMatchObject({ status: 200, body: { skipped: 'ownership_mismatch' } });
  });
  it('transient failure returns 500 so Stripe retries', async () => {
    const a = admin(); a.setResult({ data: null, error: { code: '08006', message: 'connection' } });
    const r = await handleStripeEvent(ev('evt_4', { type: 'boost_purchase', boost_type: 'quick', listing_id: LID, duration_hours: '24', supabase_user_id: UID }), a);
    expect(r.status).toBe(500);
  });
  it('boost pack -> add_boost_credits (atomic, idempotent per session); pack metadata must match the catalog', async () => {
    const a = admin();
    await handleStripeEvent(ev('evt_5', { type: 'boost_pack_purchase', pack_id: 'std_3', boost_type: 'standard', quantity: '3', supabase_user_id: UID }, { amount_total: 1197 }), a);
    expect(a.calls).toEqual([{ fn: 'add_boost_credits', args: { p_user_id: UID, p_boost_type: 'standard', p_quantity: 3, p_amount_cents: 1197, p_pack_id: 'std_3', p_checkout_session_id: 'cs_test_1' } }]);
    const b = admin();
    const r = await handleStripeEvent(ev('evt_6', { type: 'boost_pack_purchase', pack_id: 'std_3', boost_type: 'standard', quantity: '10', supabase_user_id: UID }), b);
    expect(r.body).toMatchObject({ skipped: 'pack_mismatch' });
    expect(b.calls).toEqual([]);
  });
});

describe('database drafts 72 / 73', () => {
  it('72: definer functions, ownership check, row locks, grants', () => {
    const s = read('supabase/drafts/fixes/72_listing_boost_server_functions.sql');
    expect(s).toMatch(/activate_listing_boost[\s\S]*SECURITY DEFINER SET search_path = ''/);
    expect(s).toContain("RAISE EXCEPTION 'You can only boost listings you own.'");
    expect(s).toMatch(/host_subscriptions h WHERE h\.user_id = v_uid FOR UPDATE/);
    expect(s).toMatch(/GRANT EXECUTE ON FUNCTION public\.activate_listing_boost\(uuid, text, text\) TO authenticated;/);
    expect(s).toMatch(/REVOKE ALL ON FUNCTION public\.apply_paid_listing_boost[^;]*FROM PUBLIC, anon, authenticated;/);
    expect(s).toMatch(/GRANT EXECUTE ON FUNCTION public\.add_boost_credits[^;]*TO service_role;/);
  });
  it('73: locks client writes to boosts, boost_history and the listing boost columns', () => {
    const s = read('supabase/drafts/fixes/73_lock_boost_client_writes.sql');
    expect(s).toContain('REVOKE INSERT, UPDATE, DELETE ON public.boosts FROM anon, authenticated;');
    expect(s).toContain('REVOKE INSERT, UPDATE, DELETE ON public.boost_history FROM anon, authenticated;');
    expect(s).toContain('DROP POLICY IF EXISTS "Users can create boosts" ON public.boosts;');
    expect(s).toMatch(/CREATE TRIGGER listings_boost_columns_guard BEFORE INSERT OR UPDATE ON public\.listings/);
    expect(s).toMatch(/current_user NOT IN \('anon', 'authenticated'\)/);
    expect(s).not.toMatch(/listings_boost_columns_guard\(\) RETURNS trigger\s*LANGUAGE plpgsql SECURITY DEFINER/);
    for (const f of ['72_listing_boost_server_functions.rollback.sql', '73_lock_boost_client_writes.rollback.sql', '72_73_boost.test_always_aborts.sql']) {
      expect(read(`supabase/drafts/fixes/${f}`).length, f).toBeGreaterThan(100);
    }
    expect(read('supabase/drafts/fixes/72_73_boost.test_always_aborts.sql')).toMatch(/RAISE EXCEPTION 'BOOST_72_73_ALL_PASSED/);
  });
});
