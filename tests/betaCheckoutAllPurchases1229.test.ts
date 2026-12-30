import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import * as pricing from '../supabase/functions/_shared/pricing';
import * as boosts from '../supabase/functions/_shared/boosts';
import * as renter from '../supabase/functions/_shared/renterMonetization';
import * as billing from '../supabase/functions/_shared/billing';
import * as beta from '../supabase/functions/_shared/hostBillingBeta';

const source = fs.readFileSync(path.resolve(__dirname, '../supabase/functions/create-checkout-session/index.ts'), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
}).outputText;

function load(betaOn: boolean, role: 'host' | 'renter') {
  const stripeCalls: string[] = [];
  const dbWrites: string[] = [];
  let authenticated = true;
  let handler: (req: Request) => Promise<Response> = async () => { throw new Error('no handler'); };

  const stripeProxy = (name: string): any => new Proxy(function () {}, {
    get: (_t, key) => {
      if (key === 'then') return undefined;
      return stripeProxy(name + '.' + String(key));
    },
    apply: async () => {
      stripeCalls.push(name);
      if (name.endsWith('.list')) return { data: [] };
      return { id: 'mock', url: 'https://stripe.invalid/mock' };
    },
  });
  class StripeMock { constructor() { return stripeProxy('stripe'); } }

  const createClient = () => ({
    auth: { getUser: async () => authenticated
      ? { data: { user: { id: 'u1', email: 'user@example.invalid' } }, error: null }
      : { data: { user: null }, error: { message: 'bad token' } } },
    rpc: async (name: string) => ({ data: name === 'is_host_account' ? role === 'host' : role, error: null }),
    from: (table: string) => {
      const row = table === 'users' ? { id: 'u1', role, host_type: role === 'host' ? 'individual' : null, owner_attested_at: '2026-01-01' }
        : table === 'listings' ? { id: 'l1', host_id: 'u1', title: 'Listing' } : null;
      const q: any = {
        select: () => q, eq: () => q, in: () => q, order: () => q, limit: () => q,
        maybeSingle: async () => ({ data: row, error: null }),
        single: async () => ({ data: row, error: null }),
        insert: () => { dbWrites.push(table); return q; },
        update: () => { dbWrites.push(table); return q; },
        upsert: () => { dbWrites.push(table); return q; },
        then: (resolve: any, reject: any) => Promise.resolve({ data: row, error: null }).then(resolve, reject),
      };
      return q;
    },
  });

  const modules: Record<string, any> = {
    'npm:stripe@17.5.0': { __esModule: true, default: StripeMock },
    'https://esm.sh/@supabase/supabase-js@2': { createClient },
    '../_shared/hostBillingBeta.ts': { ...beta, HOST_BILLING_BETA_MODE: betaOn },
    '../_shared/pricing.ts': pricing,
    '../_shared/boosts.ts': boosts,
    '../_shared/renterMonetization.ts': renter,
    '../_shared/billing.ts': billing,
    '../_shared/renterPaywallServer.ts': { renterPaywallEnabled: async () => false },
  };
  const Deno = {
    env: { get: (k: string) => ['RENTER_PROFILE_BOOST_ENABLED', 'SUPER_INTEREST_ENABLED'].includes(k) ? 'true' : 'test' },
    serve: (h: any) => { handler = h; },
  };
  const req = (m: string) => { if (!(m in modules)) throw new Error('unexpected import ' + m); return modules[m]; };
  new Function('require', 'exports', 'Deno', compiled)(req, {}, Deno);

  return {
    stripeCalls, dbWrites,
    setAuthenticated: (v: boolean) => { authenticated = v; },
    call: (body: Record<string, unknown>, auth = true) => handler(new Request('https://local.invalid/', {
      method: 'POST',
      headers: auth ? { Authorization: 'Bearer test', 'Content-Type': 'application/json' } : {},
      body: JSON.stringify({ successUrl: 'https://rhomeapp.io/payment/success', cancelUrl: 'https://rhomeapp.io/payment', ...body }),
    })),
  };
}

const cases: [string, 'host' | 'renter', Record<string, unknown>][] = [
  ['boost', 'host', { purchaseType: 'boost', boostType: 'quick', listingId: 'l1' }],
  ['boost_pack', 'host', { purchaseType: 'boost_pack', packId: 'quick_1' }],
  ['profile_boost', 'renter', { purchaseType: 'profile_boost', boostType: 'quick' }],
  ['super_interest_pack', 'renter', { purchaseType: 'super_interest_pack', packId: 'si_1' }],
  ['message_credit', 'renter', { purchaseType: 'message_credit', packId: 'mc_1' }],
  ['host plan', 'host', { plan: 'host_starter', billingCycle: 'monthly', ownerAttested: true }],
];

describe('create-checkout-session during beta', () => {
  it.each(cases)('%s returns 403 before any Stripe call', async (_name, role, body) => {
    expect(beta.HOST_BILLING_BETA_MODE).toBe(true);
    const f = load(beta.HOST_BILLING_BETA_MODE, role);
    const res = await f.call(body);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'Free during beta · Coming soon' });
    expect(f.stripeCalls).toEqual([]);
    expect(f.dbWrites).toEqual([]);
  });

  it('control: boost and boost_pack reach Stripe when the beta flag is off', async () => {
    for (const [, role, body] of cases.slice(0, 2)) {
      const f = load(false, role);
      const res = await f.call(body);
      expect(res.status).toBe(200);
      expect(f.stripeCalls).toContain('stripe.checkout.sessions.create');
    }
  });

  it.each([
    ['renter day pass', { purchaseType: 'undo_pass' }],
    ['renter plan', { plan: 'renter_plus', billingCycle: 'monthly' }],
    ['unknown purchase type', { purchaseType: 'something_else' }],
  ])('also refuses %s', async (_name, body) => {
    const f = load(true, 'renter');
    const res = await f.call(body as Record<string, unknown>);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'Free during beta · Coming soon' });
    expect(f.stripeCalls).toEqual([]);
  });

  it('still rejects unauthenticated requests with 401', async () => {
    const f = load(true, 'host');
    expect((await f.call(cases[0][2], false)).status).toBe(401);
    f.setAuthenticated(false);
    expect((await f.call(cases[0][2])).status).toBe(401);
    expect(f.stripeCalls).toEqual([]);
  });
});
