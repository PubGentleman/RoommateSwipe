import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

// Executes the actual migration in a disposable local PostgreSQL cluster; never connects to production.
const candidates = ['/usr/lib/postgresql/17/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin'];
const pg = candidates.find((d) => ['initdb', 'pg_ctl', 'psql'].every((b) => fs.existsSync(path.join(d, b))));
const read = (p: string) => fs.readFileSync(path.resolve(p), 'utf8');

describe.skipIf(!pg)('Super message server rules (local PostgreSQL)', () => {
  let dir = '';
  const port = 54000 + (process.pid % 1000);
  let started = false;

  function sql(input: string): string {
    return execFileSync(path.join(pg!, 'psql'), [
      '-h', dir, '-p', String(port), '-U', 'postgres', '-d', 'postgres',
      '-v', 'ON_ERROR_STOP=1', '-q', '-At', '-f', '-',
    ], { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], timeout: 30000 }).trim();
  }
  function json(input: string): any {
    const out = sql(input);
    return JSON.parse(out.split('\n').filter(Boolean).pop() || 'null');
  }
  const q = (v: string | null) => v === null ? 'NULL' : "'" + v.replace(/'/g, "''") + "'";

  function user(role = 'renter', fresh = false, accept = true, optIn = true): string {
    return sql("INSERT INTO public.users(role, first_name, created_at, open_to_host_messages, accept_super_messages, race_marker, religion_marker, gender_marker) VALUES (" +
      [q(role), q('Test'), "now() - interval '" + (fresh ? '1 hour' : '10 days') + "'", String(optIn), String(accept),
        q('PROTECTED_RACE_MARKER'), q('PROTECTED_RELIGION_MARKER'), q('PROTECTED_GENDER_MARKER')].join(',') + ") RETURNING id;");
  }
  function charging(on: boolean) {
    sql("UPDATE public.app_feature_flags SET value = '" + String(on) + "'::jsonb WHERE key = 'super_message_charging_enabled';");
  }
  function send(sender: string, recipient: string | null, listing: string | null = null, group: string | null = null, note = 'Hello'): any {
    return json("SELECT set_config('request.jwt.claim.sub'," + q(sender) + ",false);\nSELECT public.send_super_message(" +
      [q(recipient) + '::uuid', q(group) + '::uuid', q(listing) + '::uuid', q(note)].join(',') + ");");
  }
  function balance(id: string): any {
    return json("SELECT set_config('request.jwt.claim.sub'," + q(id) + ",false);\nSELECT row_to_json(b) FROM public.get_my_super_message_balance() b;");
  }
  function listingFor(host: string): string {
    return sql("INSERT INTO public.listings(host_id,title) VALUES (" + q(host) + ", 'Sunny room') RETURNING id;");
  }
  function pack(id: string, credits: number) {
    sql("INSERT INTO public.super_message_credit_balances(user_id,pack_credits) VALUES (" + q(id) + "," + credits +
      ") ON CONFLICT(user_id) DO UPDATE SET pack_credits=excluded.pack_credits;");
  }
  function net(messageId: string): number {
    return Number(sql("SELECT coalesce(sum(delta),0) FROM public.super_message_credit_ledger WHERE super_message_id=" + q(messageId)));
  }

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-pg-'));
    execFileSync(path.join(pg!, 'initdb'), ['-D', path.join(dir, 'data'), '-U', 'postgres', '-A', 'trust', '--no-locale', '-E', 'UTF8'], { stdio: 'pipe' });
    execFileSync(path.join(pg!, 'pg_ctl'), ['-D', path.join(dir, 'data'), '-l', path.join(dir, 'log'),
      '-o', "-k " + dir + " -p " + port + " -c listen_addresses='' -c fsync=off", '-w', 'start'], { stdio: 'pipe' });
    started = true;
    sql(read('tests/fixtures/super_messages_schema.sql'));
    sql(read('supabase/migrations/20261229130000_super_messages_credits.sql'));
    sql("ALTER TABLE public.users ADD COLUMN race_marker text, ADD COLUMN religion_marker text, ADD COLUMN gender_marker text;");
    sql(read('tests/fixtures/super_messages_existing.sql'));
  }, 60000);

  afterAll(() => {
    if (started) {
      try { execFileSync(path.join(pg!, 'pg_ctl'), ['-D', path.join(dir, 'data'), '-m', 'immediate', '-w', 'stop'], { stdio: 'pipe' }); } catch {}
    }
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  it.each([
    ['renter', false, 5],
    ['host', false, 5],
    ['renter', true, 2],
    ['host', true, 2],
  ] as const)('gives a free %s (new account: %s) %i free beta Super messages per day', (role, fresh, limit) => {
    charging(false);
    const sender = user(role, fresh);
    const listing = role === 'host' ? listingFor(sender) : null;
    const initial = balance(sender);
    expect(initial.total_remaining).toBe(0);
    expect(initial.charging_enabled).toBe(false);
    expect(initial.daily_limit).toBe(limit);

    for (let i = 0; i < limit; i++) {
      const r = send(sender, user(), listing);
      expect(r.ok).toBe(true);
      expect(r.delivered).toBe(true);
      expect(r.credit_source).toBe('free_beta');
    }
    const capped = send(sender, user(), listing);
    expect(capped.ok).toBe(false);
    expect(capped.code).toBe('daily_limit');
    expect(balance(sender).daily_remaining).toBe(0);
    expect(Number(sql("SELECT count(*) FROM public.super_message_credit_ledger WHERE user_id=" + q(sender)))).toBe(0);

    // Previous-day messages no longer consume today's allowance.
    sql("UPDATE public.super_messages SET created_at = (date_trunc('day', now() AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York') - interval '1 minute' WHERE sender_id=" + q(sender));
    expect(balance(sender).daily_remaining).toBe(limit);
    expect(send(sender, user(), listing).delivered).toBe(true);
  });

  it('records host targets for individual, group and undelivered Super messages without copying protected traits', () => {
    charging(false);
    const host = user('host');
    const listing = listingFor(host);
    const renter = user();
    const optedOut = user('renter', false, false);
    const member = user();
    const group = sql("INSERT INTO public.groups(name,is_visible_to_hosts) VALUES ('Group',true) RETURNING id;");
    sql("INSERT INTO public.group_members(group_id,user_id) VALUES (" + q(group) + "," + q(member) + ");");

    const a = send(host, renter, listing);
    const b = send(host, null, listing, group);
    const c = send(host, optedOut, listing);
    expect(a.delivered).toBe(true);
    expect(b.delivered).toBe(true);
    expect(c.delivered).toBe(false);

    const rows = json("SELECT json_agg(sm ORDER BY sm.created_at)::jsonb FROM public.super_messages sm WHERE sender_id=" + q(host));
    expect(rows).toHaveLength(3);
    const byId = Object.fromEntries(rows.map((r: any) => [r.id, r]));
    expect(byId[a.super_message_id]).toMatchObject({ sender_id: host, recipient_user_id: renter, recipient_group_id: null, listing_id: listing, status: 'delivered' });
    expect(byId[b.super_message_id]).toMatchObject({ sender_id: host, recipient_user_id: null, recipient_group_id: group, listing_id: listing, status: 'delivered' });
    expect(byId[c.super_message_id]).toMatchObject({ sender_id: host, recipient_user_id: optedOut, listing_id: listing, status: 'undelivered', delivered_at: null });
    for (const r of rows) expect(r.created_at).toBeTruthy();

    const cold = user('renter', false, true, false);
    expect(send(host, cold, listing).code).toBe('not_eligible');
    expect(Number(sql("SELECT count(*) FROM public.super_messages WHERE sender_id=" + q(host)))).toBe(3);

    const columns = json("SELECT json_agg(column_name ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema='public' AND table_name='super_messages'");
    expect(columns).toEqual(['id','sender_id','recipient_user_id','recipient_group_id','listing_id','note','status','credit_source','credit_returned','match_id','created_at','delivered_at','responded_at']);

    const stored = sql("SELECT coalesce((SELECT string_agg(to_jsonb(sm)::text,'') FROM public.super_messages sm),'') || " +
      "coalesce((SELECT string_agg(to_jsonb(l)::text,'') FROM public.super_message_credit_ledger l),'') || " +
      "coalesce((SELECT string_agg(to_jsonb(n)::text,'') FROM public.notifications n),'');");
    expect(stored).not.toContain('PROTECTED_RACE_MARKER');
    expect(stored).not.toContain('PROTECTED_RELIGION_MARKER');
    expect(stored).not.toContain('PROTECTED_GENDER_MARKER');

    for (const privilege of ['INSERT', 'UPDATE', 'DELETE']) {
      expect(sql("SELECT has_table_privilege('authenticated','public.super_messages','" + privilege + "')")).toBe('f');
    }
    expect(sql("SELECT relrowsecurity FROM pg_class WHERE oid='public.super_messages'::regclass")).toBe('t');
  });

  it.each(['weekly', 'pack'] as const)('consumes %s credit only when the Super message is delivered', (source) => {
    charging(true);
    try {
      const sender = user('renter');
      if (source === 'weekly') {
        sql("INSERT INTO public.subscriptions(user_id,plan,status,updated_at) VALUES (" + q(sender) + ",'plus','active',now());");
      } else {
        pack(sender, 3);
      }
      expect(balance(sender).total_remaining).toBe(3);

      const renter = user();
      const blocked = user();
      sql("INSERT INTO public.blocked_users(blocker_id,blocked_id) VALUES (" + q(blocked) + "," + q(sender) + ");");
      const optedOut = user('renter', false, false);

      expect(send(sender, renter, null, null, 'See https://example.com').ok).toBe(false);
      expect(balance(sender).total_remaining).toBe(3);

      for (const target of [blocked, optedOut]) {
        const r = send(sender, target);
        expect(r.delivered).toBe(false);
        expect(net(r.super_message_id)).toBe(0);
        expect(balance(sender).total_remaining).toBe(3);
        expect(Number(sql("SELECT count(*) FROM public.notifications WHERE user_id=" + q(target)))).toBe(0);
      }

      const delivered = send(sender, renter);
      expect(delivered.delivered).toBe(true);
      expect(delivered.credit_source).toBe(source);
      expect(net(delivered.super_message_id)).toBe(-1);
      expect(balance(sender).total_remaining).toBe(2);

      expect(send(sender, renter).code).toBe('already_sent');
      expect(balance(sender).total_remaining).toBe(2);

      // If notification/delivery storage fails, the whole transaction, including the debit, rolls back.
      const other = user();
      sql("CREATE OR REPLACE FUNCTION public.test_fail_super_notification() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'notification failed'; END $$;" +
          "CREATE TRIGGER test_fail_super_notification BEFORE INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.test_fail_super_notification();");
      try {
        expect(() => send(sender, other)).toThrow();
      } finally {
        sql("DROP TRIGGER test_fail_super_notification ON public.notifications; DROP FUNCTION public.test_fail_super_notification();");
      }
      expect(balance(sender).total_remaining).toBe(2);
      expect(Number(sql("SELECT count(*) FROM public.super_messages WHERE sender_id=" + q(sender) + " AND recipient_user_id=" + q(other)))).toBe(0);
    } finally {
      charging(false);
    }
  });

  it('debits a host only for a delivered host Super message and leaves beta balances untouched', () => {
    const host = user('host');
    const listing = listingFor(host);
    pack(host, 2);
    charging(false);
    expect(send(host, user(), listing).credit_source).toBe('free_beta');
    expect(balance(host).pack_credits).toBe(2);

    charging(true);
    try {
      const undelivered = send(host, user('renter', false, false), listing);
      expect(undelivered.delivered).toBe(false);
      expect(balance(host).pack_credits).toBe(2);
      const delivered = send(host, user(), listing);
      expect(delivered.delivered).toBe(true);
      expect(balance(host).pack_credits).toBe(1);
      expect(net(delivered.super_message_id)).toBe(-1);
    } finally {
      charging(false);
    }
  });
});