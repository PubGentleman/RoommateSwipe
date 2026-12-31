import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { messagePushBody, collapseKey, groupConversationId } from '../supabase/functions/_shared/messagePushLogic';
import { firstNameOf, displayNameOf, NAME_COLUMNS } from '../supabase/functions/_shared/displayName';

// CTO-248 (Elon's required change): the webhook branch trusts only record.id + table and re-reads the row.

const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
const C = '00000000-0000-0000-0000-00000000000c';
const MATCH = '10000000-0000-0000-0000-000000000001';
const GROUP = '20000000-0000-0000-0000-000000000001';
const MSG = '30000000-0000-0000-0000-000000000001';
const GMSG = '40000000-0000-0000-0000-000000000001';
const HOOK = 'hook-secret-for-test';

type Row = Record<string, any>;
let db: Record<string, Row[]>;
let pushes: any[];
let logs: string[];
let handler: (req: Request) => Promise<Response>;

function makeAdmin() {
  const from = (table: string) => {
    const filters: Array<(r: Row) => boolean> = [];
    const q: any = {
      select: () => q,
      eq: (c: string, v: any) => { filters.push((r) => r[c] === v); return q; },
      neq: (c: string, v: any) => { filters.push((r) => r[c] !== v); return q; },
      in: (c: string, vs: any[]) => { filters.push((r) => vs.includes(r[c])); return q; },
      not: () => q,
      limit: () => q,
      delete: () => q,
      insert: async () => ({ error: null }),
      rows: () => (db[table] || []).filter((r) => filters.every((f) => f(r))),
      maybeSingle: async () => ({ data: q.rows()[0] ?? null, error: null }),
      single: async () => ({ data: q.rows()[0] ?? null, error: null }),
      then: (res: any, rej: any) => Promise.resolve({ data: q.rows(), error: null }).then(res, rej),
    };
    return q;
  };
  return {
    from,
    rpc: async (name: string, args: any) => {
      if (name === 'message_push_hook_secret_matches') return { data: args.p_secret === HOOK, error: null };
      if (name === 'message_push_claim_recipients') return { data: args.p_recipients.filter((r: string) => r !== args.p_sender), error: null };
      return { data: null, error: { message: 'unknown rpc' } };
    },
    auth: { getUser: async () => ({ data: { user: null }, error: new Error('no') }) },
  };
}

function load(file: string, mods: Record<string, any>) {
  const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const module = { exports: {} as any };
  const ctx = {
    module, exports: module.exports, Request, Response, Date, JSON, console,
    fetch: async (url: string, init: any) => {
      pushes.push({ url, body: JSON.parse(init.body) });
      return new Response(JSON.stringify({ data: [{ status: 'ok', id: 't' }] }), { status: 200 });
    },
    require: (n: string) => { if (mods[n]) return mods[n]; throw new Error('Unexpected import ' + n); },
  };
  vm.runInNewContext(out, ctx);
  return module.exports;
}

beforeEach(() => {
  vi.stubGlobal('fetch', async (url: string, init: any) => {
    pushes.push({ url, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ data: [{ status: 'ok', id: 't' }] }), { status: 200 });
  });
  db = {
    messages: [{ id: MSG, match_id: MATCH, sender_id: A, content: 'Real text from the database', message_type: 'text', deleted_at: null }],
    group_messages: [{ id: GMSG, group_id: GROUP, sender_id: A, content: 'Real group text', message_type: 'text', deleted_at: null }],
    matches: [{ id: MATCH, user_id_1: A, user_id_2: B }],
    groups: [{ id: GROUP, name: 'Roomie crew', type: 'roommate' }],
    group_members: [
      { group_id: GROUP, user_id: A, status: 'active' },
      { group_id: GROUP, user_id: B, status: 'active' },
      { group_id: GROUP, user_id: C, status: 'active' },
    ],
    users: [
      { id: A, first_name: 'Ann', display_name: 'Ann A.' },
      { id: B, first_name: 'Ben', display_name: 'Ben B.' },
      { id: C, first_name: 'Cy', display_name: 'Cy C.', notification_preferences: {} },
    ],
    push_tokens: [{ user_id: B, token: 'ExponentPushToken[fake-b]' }, { user_id: C, token: 'ExponentPushToken[fake-c]' }],
  };
  pushes = [];
  logs = [];
  const admin = makeAdmin();
  const restricted = { isRestrictedUser: async () => false };
  const push = load('supabase/functions/_shared/pushNotifications.ts', {
    'https://esm.sh/@supabase/supabase-js@2': { createClient: () => admin },
    './restricted.ts': restricted,
  });
  const logic = { messagePushBody, collapseKey, groupConversationId };
  const source = fs.readFileSync('supabase/functions/send-push-notification/index.ts', 'utf8');
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const context = {
    exports: {}, Request, Response, Date, JSON, Promise,
    console: { log: (...a: any[]) => logs.push(a.join(' ')), error: (...a: any[]) => logs.push(a.join(' ')), warn: () => {} },
    Deno: { env: { get: (k: string) => ({ SUPABASE_URL: 'https://x', SUPABASE_SERVICE_ROLE_KEY: 'service-key' } as any)[k] }, serve: (h: any) => { handler = h; } },
    require(name: string) {
      if (name.includes('supabase-js')) return { createClient: () => admin };
      if (name.includes('pushNotifications')) return push;
      if (name.includes('displayName')) return { displayNameOf, firstNameOf, NAME_COLUMNS };
      if (name.includes('messagePushLogic')) return logic;
      throw new Error('Unexpected import: ' + name);
    },
    fetch: async (url: string, init: any) => {
      pushes.push({ url, body: JSON.parse(init.body) });
      return new Response(JSON.stringify({ data: [{ status: 'ok', id: 't' }] }), { status: 200 });
    },
  };
  vm.runInNewContext(output, context);
});

async function hook(body: unknown, secret: string | null = HOOK) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Authorization: 'Bearer anon-jwt' };
  if (secret !== null) headers['x-webhook-secret'] = secret;
  return handler(new Request('https://x/send-push-notification', { method: 'POST', headers, body: JSON.stringify(body) }));
}
const flat = () => pushes.flatMap((p) => (Array.isArray(p.body) ? p.body : [p.body]));

describe('CTO-248 webhook branch re-reads the message', () => {
  it('1:1 message pushes the DB content to the other person', async () => {
    const res = await hook({ type: 'INSERT', table: 'messages', record: { id: MSG } });
    expect(res.status).toBe(200);
    const sent = flat();
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('ExponentPushToken[fake-b]');
    expect(sent[0].body).toBe('Ann: Real text from the database');
    expect(sent[0].data).toMatchObject({ type: 'new_message', matchId: MATCH, senderId: A });
  });

  it('forged body (different content + sender, real id) pushes the real DB content and sender', async () => {
    await hook({ type: 'INSERT', table: 'messages', record: { id: MSG, sender_id: C, match_id: MATCH, content: 'FORGED phishing text', message_type: 'text' } });
    const sent = flat();
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('ExponentPushToken[fake-b]');
    expect(sent[0].body).toBe('Ann: Real text from the database');
    expect(JSON.stringify(sent)).not.toContain('FORGED');
    expect(sent[0].data.senderId).toBe(A);
  });

  it('unknown id pushes nothing', async () => {
    const res = await hook({ type: 'INSERT', table: 'messages', record: { id: '30000000-0000-0000-0000-00000000dead', sender_id: A, match_id: MATCH, content: 'x' } });
    expect(await res.json()).toMatchObject({ skipped: 'message not found' });
    expect(flat()).toHaveLength(0);
  });

  it('deleted message pushes nothing', async () => {
    db.messages[0].deleted_at = new Date().toISOString();
    await hook({ type: 'INSERT', table: 'messages', record: { id: MSG } });
    expect(flat()).toHaveLength(0);
  });

  it('group message pushes DB content to other active members with the group name', async () => {
    await hook({ type: 'INSERT', table: 'group_messages', record: { id: GMSG, sender_id: C, content: 'FORGED' } });
    const sent = flat();
    expect(sent.map((m) => m.to).sort()).toEqual(['ExponentPushToken[fake-b]', 'ExponentPushToken[fake-c]']);
    for (const m of sent) {
      expect(m.title).toBe('Roomie crew');
      expect(m.body).toBe('Ann: Real group text');
      expect(m.data).toMatchObject({ type: 'new_group_message', groupId: GROUP, conversationId: 'group-' + GROUP });
    }
  });

  it('wrong or missing hook secret is rejected', async () => {
    expect((await hook({ type: 'INSERT', table: 'messages', record: { id: MSG } }, 'wrong')).status).toBe(401);
    expect((await hook({ type: 'INSERT', table: 'messages', record: { id: MSG } }, null)).status).toBe(401);
    expect(flat()).toHaveLength(0);
  });

  it('logs and responses never contain the message text', async () => {
    const res = await hook({ type: 'INSERT', table: 'messages', record: { id: MSG } });
    const text = await res.text();
    expect(text).not.toContain('Real text');
    expect(logs.join('\n')).not.toContain('Real text');
  });

  it('trigger sends only the row id (no message text in pg_net)', () => {
    const mig = fs.readFileSync('supabase/migrations/20261231270000_message_push_triggers.sql', 'utf8');
    expect(mig).toContain("v_rec := jsonb_build_object('id', new.id);");
    expect(mig).not.toContain("'content', new.content");
  });
});
