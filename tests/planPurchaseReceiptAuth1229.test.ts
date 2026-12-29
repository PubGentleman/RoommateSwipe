import { beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as catalog from '../supabase/functions/_shared/superMessageCatalog';
import { evaluateProfileGate } from '../utils/webMatchingPrompts';
import { TIER_INFO } from '../utils/profileGate';

const OWNER = 'owner-user';
const OTHER = 'other-user';
const SUB = '11111111-1111-4111-8111-111111111111';
const HOST_SUB = '22222222-2222-4222-8222-222222222222';

let handler: (req: Request) => Promise<Response>;
let charging: boolean;
let db: Record<string, any[]>;
let emails: any[];
let reads: string[];

function setup() {
  charging = true;
  emails = [];
  reads = [];
  db = {
    subscriptions: [{ id: SUB, user_id: OWNER, plan: 'plus', status: 'active', billing_cycle: 'monthly',
      current_period_end: '2099-01-01T00:00:00Z', created_at: '2026-12-29T12:00:00Z' }],
    host_subscriptions: [{ id: HOST_SUB, user_id: OWNER, plan: 'pro', status: 'active', provider: 'apple',
      expires_at: '2099-01-01T00:00:00Z', created_at: '2026-12-29T12:00:00Z' }],
    users: [{ id: OWNER, first_name: 'Owner' }],
  };
  const env: Record<string, string> = {
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'service-test-key',
    RESEND_API_KEY: 'resend-test-key',
  };
  const admin = {
    auth: {
      async getUser(token: string) {
        if (token === 'owner-jwt') return { data: { user: { id: OWNER } }, error: null };
        if (token === 'other-jwt') return { data: { user: { id: OTHER } }, error: null };
        return { data: { user: null }, error: { message: 'Invalid JWT' } };
      },
      admin: {
        async getUserById(id: string) {
          return { data: { user: { id, email: id + '@example.com' } }, error: null };
        },
      },
    },
    from(table: string) {
      const filters: Array<[string, unknown]> = [];
      reads.push(table);
      const query: any = {
        select() { return query; },
        eq(k: string, v: unknown) { filters.push([k, v]); return query; },
        async maybeSingle() {
          const rows = table === 'app_feature_flags'
            ? [{ key: 'super_message_charging_enabled', value: charging }]
            : db[table] || [];
          return { data: rows.find((r) => filters.every(([k, v]) => r[k] === v)) || null, error: null };
        },
      };
      return query;
    },
  };
  const source = fs.readFileSync('supabase/functions/send-plan-purchase-receipt/index.ts', 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const context = {
    exports: {}, Request, Response, Date, console,
    Deno: { env: { get: (k: string) => env[k] }, serve: (h: typeof handler) => { handler = h; } },
    require(name: string) {
      if (name.includes('supabase-js')) return { createClient: () => admin };
      if (name.includes('superMessageCatalog')) return catalog;
      throw new Error('Unexpected import: ' + name);
    },
    async fetch(_url: string, init: any) {
      emails.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ id: 'email-1' }), { status: 200 });
    },
  };
  vm.runInNewContext(output, context);
}

async function call(token: string | null, body: unknown = { subscriptionId: SUB, subscriptionType: 'renter' }) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token !== null) headers.Authorization = 'Bearer ' + token;
  return handler(new Request('https://example.com/receipt', { method: 'POST', headers, body: JSON.stringify(body) }));
}

describe('send-plan-purchase-receipt authentication', () => {
  beforeEach(setup);

  it.each([null, '', 'invalid', 'anon-key', 'expired-jwt'])('rejects unauthenticated caller %s', async (token) => {
    const res = await call(token);
    expect(res.status).toBe(401);
    expect(reads).toEqual([]);
    expect(emails).toEqual([]);
  });

  it('rejects a user requesting another user receipt', async () => {
    expect((await call('other-jwt')).status).toBe(404);
    expect((await call('other-jwt', { subscriptionId: HOST_SUB, subscriptionType: 'host', userId: OWNER })).status).toBe(404);
    expect(emails).toEqual([]);
  });

  it('sends the owner a receipt based on stored purchase data', async () => {
    const res = await call('owner-jwt', {
      subscriptionId: SUB, subscriptionType: 'renter', planName: 'Elite', price: '$0.01',
    });
    expect(res.status).toBe(200);
    expect(emails).toHaveLength(1);
    expect(emails[0].to).toEqual(['owner-user@example.com']);
    expect(emails[0].html).toContain('$14.99');
    expect(emails[0].html).not.toContain('$0.01');
  });

  it('allows the service role to send to the subscription owner', async () => {
    const res = await call('service-test-key', { subscriptionId: HOST_SUB, subscriptionType: 'host' });
    expect(res.status).toBe(200);
    expect(emails[0].to).toEqual(['owner-user@example.com']);
    expect(emails[0].html).toContain('$39.99');
    expect(emails[0].html).toContain('Apple Subscriptions');
  });

  it('rejects arbitrary recipients and arbitrary content requests', async () => {
    expect((await call('owner-jwt', { subscriptionId: SUB, subscriptionType: 'renter', email: 'victim@example.com' })).status).toBe(403);
    expect((await call('service-test-key', { subscriptionId: SUB, subscriptionType: 'renter', email: 'victim@example.com' })).status).toBe(403);
    expect((await call('owner-jwt', { email: 'victim@example.com', planName: 'Plus', price: '$1' })).status).toBe(400);
    expect(emails).toEqual([]);
  });

  it('does not send for inactive, expired, free or missing subscriptions', async () => {
    db.subscriptions[0].status = 'canceled';
    expect((await call('owner-jwt')).status).toBe(409);
    db.subscriptions[0].status = 'active';
    db.subscriptions[0].current_period_end = '2020-01-01T00:00:00Z';
    expect((await call('owner-jwt')).status).toBe(409);
    db.subscriptions[0].current_period_end = null;
    db.subscriptions[0].plan = 'basic';
    expect((await call('owner-jwt')).status).toBe(409);
    db.subscriptions = [];
    expect((await call('owner-jwt')).status).toBe(404);
    expect(emails).toEqual([]);
  });

  it('remains inert while charging is disabled', async () => {
    charging = false;
    expect((await call(null)).status).toBe(401);
    const res = await call('service-test-key');
    expect(await res.json()).toEqual({ ok: false, skipped: true, reason: 'charging_flag_off' });
    expect(emails).toEqual([]);
  });
});

describe('profile completion Super message copy', () => {
  it('uses the Super message name in both profile prompts', () => {
    expect(evaluateProfileGate(null, 'super_interest').feature).toBe('Super messages');
    expect(TIER_INFO.gold.description).toBe('Message matches, join groups, Super messages');
  });
});
