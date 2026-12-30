
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const candidates = ['/usr/lib/postgresql/17/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin'];
const pg = candidates.find((d) => ['initdb', 'pg_ctl', 'psql'].every((b) => fs.existsSync(path.join(d, b))));
const read = (p: string) => fs.readFileSync(path.resolve(p), 'utf8');
const migration = read('supabase/migrations/20261229190000_shared_living_gender_pref.sql');
const rollback = read('supabase/migrations/rollbacks/20261229190000_shared_living_gender_pref.rollback.sql');
const phase2 = read('supabase/migrations/20261229191000_revoke_users_gender_select.sql');
const phase2Rollback = read('supabase/migrations/rollbacks/20261229191000_revoke_users_gender_select.rollback.sql');
const section = migration.slice(migration.indexOf('-- 11. Server-enforced renter gender visibility'));
const helpers = migration.slice(migration.indexOf('-- 4. Multi-select gender preference helpers'), migration.indexOf('-- 5. Update listings_sync_listing_type'));
const deckFilter = migration.slice(migration.indexOf('-- 9. Live-in host deck gender filter RPC'), migration.indexOf('-- 10. Feature flag: gender_nonbinary_enabled'));

const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const live = id(1), other = id(2), unattested = id(3), whole = id(4), renter = id(5), blank = id(6), skipped = id(7), nb = id(8), noListing = id(9);

const asUser = (viewer: string | null, query: string, role = 'authenticated') =>
  'BEGIN; SELECT set_config(' + "'request.jwt.claim.sub'," + (viewer ? "'" + viewer + "'" : "''") + ",true); SET LOCAL ROLE " + role + '; ' + query + '; COMMIT;';

describe.skipIf(!pg)('live-in host renter gender visibility (local PostgreSQL)', () => {
  let dir = '';
  let started = false;
  const port = 55000 + (process.pid % 1000);
  function sql(input: string): string {
    return execFileSync(path.join(pg!, 'psql'), ['-h', dir, '-p', String(port), '-U', 'postgres', '-d', 'postgres',
      '-v', 'ON_ERROR_STOP=1', '-q', '-At', '-f', '-'], { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], timeout: 30000 }).trim();
  }
  const all = () => 'ARRAY[' + [renter, blank, skipped, nb].map((x) => "'" + x + "'::uuid").join(',') + ']';
  function visible(viewer: string | null): any[] {
    const out = sql(asUser(viewer, 'SELECT public.get_visible_user_genders(' + all() + ')'));
    return JSON.parse(out.split('\n').filter(Boolean).pop()!);
  }

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gender-pg-'));
    execFileSync(path.join(pg!, 'initdb'), ['-D', path.join(dir, 'data'), '-U', 'postgres', '-A', 'trust', '--no-locale', '-E', 'UTF8'], { stdio: 'pipe' });
    execFileSync(path.join(pg!, 'pg_ctl'), ['-D', path.join(dir, 'data'), '-l', path.join(dir, 'log'),
      '-o', "-k " + dir + " -p " + port + " -c listen_addresses='' -c fsync=off", '-w', 'start'], { stdio: 'pipe' });
    started = true;
    sql(
      "create role anon; create role authenticated; create role service_role;" +
      "create schema auth; create schema private; grant usage on schema public, auth, private to anon, authenticated;" +
      "create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;" +
      "create table public.users(id uuid primary key, role text, host_type text default 'individual', gender text, is_deleted boolean default false);" +
      "create table public.listings(id uuid primary key default gen_random_uuid(), host_id uuid, listing_type text, live_in_attested boolean not null default false, is_active boolean default true, is_paused boolean default false, is_rented boolean default false, is_archived boolean not null default false, preferred_tenant_gender text default 'any', host_lives_in boolean default false, live_in_pref_suspended boolean not null default false);alter table public.users add column account_restricted boolean default false;" +
      "grant select(id, role, gender, is_deleted) on public.users to authenticated;" +
      "grant select(id, role) on public.users to anon;" +
      "grant update(gender) on public.users to authenticated;" +
      "insert into public.users(id,role,gender) values " +
      [[live,'host',null],[other,'host',null],[unattested,'host',null],[whole,'host',null],[renter,'renter','woman'],[blank,'renter',null],[skipped,'renter','prefer_not_to_say'],[nb,'renter','nonbinary'],[noListing,'host',null]]
        .map(([i,r,g]) => "('" + i + "','" + r + "'," + (g ? "'" + g + "'" : 'null') + ")").join(',') + ";" +
      "insert into public.listings(host_id,listing_type,live_in_attested) values " +
      "('" + live + "','room_in_host_home',true)," +
      "('" + unattested + "','room_in_host_home',false),('" + whole + "','entire_apartment',true);"
    );
    sql("CREATE OR REPLACE FUNCTION private.norm_self_gender(v text)\n RETURNS text\n LANGUAGE sql\n IMMUTABLE\n SET search_path TO ''\nAS $function$\n  select case lower(regexp_replace(btrim(coalesce(v, '')), '[\\\\s-]+', '_', 'g'))\n    when 'female' then 'woman' when 'woman' then 'woman' when 'f' then 'woman'\n    when 'male' then 'man' when 'man' then 'man' when 'm' then 'man'\n    when 'other' then 'nonbinary' when 'nonbinary' then 'nonbinary' when 'non_binary' then 'nonbinary' when 'enby' then 'nonbinary'\n    when 'self_describe' then 'self_describe' when 'self_described' then 'self_describe'\n    when 'prefer_not_to_say' then 'prefer_not_to_say'\n    else null end\n$function$;\n");
    sql(helpers);
    sql(deckFilter);
    sql(section);
  }, 60000);

  afterAll(() => {
    if (started) {
      try { execFileSync(path.join(pg!, 'pg_ctl'), ['-D', path.join(dir, 'data'), '-m', 'immediate', '-w', 'stop'], { stdio: 'pipe' }); } catch {}
    }
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  it('phase 1 keeps old-client gender reads working and anonymous users denied', () => {
    for (const viewer of [live, other, renter]) {
      const out = sql(asUser(viewer, "SELECT gender FROM public.users WHERE id='" + renter + "'"));
      expect(out.split('\n').pop()).toBe('woman');
      expect(sql(asUser(viewer, "SELECT count(id) FROM public.users"))).toContain('9');
    }
    expect(() => sql(asUser(null, 'SELECT gender FROM public.users', 'anon'))).toThrow();
    expect(() => sql(asUser(renter, "UPDATE public.users SET gender='woman' WHERE id='" + renter + "'"))).not.toThrow();
  });

  it('phase 2 blocks direct gender reads for every signed-in user while keeping other columns, own updates and RPCs', () => {
    try {
      sql(phase2);
      for (const viewer of [live, other, renter]) {
        expect(() => sql(asUser(viewer, 'SELECT gender FROM public.users'))).toThrow();
        expect(() => sql(asUser(viewer, 'SELECT * FROM public.users'))).toThrow();
        expect(() => sql(asUser(viewer, "SELECT id FROM public.users WHERE gender = 'woman'"))).toThrow();
        expect(sql(asUser(viewer, "SELECT count(id) FROM public.users"))).toContain('9');
      }
      expect(visible(live)).toHaveLength(2);
      expect(visible(other)).toEqual([]);
      expect(() => sql(asUser(renter, "UPDATE public.users SET gender='woman' WHERE id='" + renter + "'"))).not.toThrow();
    } finally {
      sql(phase2Rollback);
    }
    expect(sql(asUser(renter, "SELECT gender FROM public.users WHERE id='" + renter + "'")).split('\n').pop()).toBe('woman');
    expect(sql("SELECT has_column_privilege('anon','public.users','gender','SELECT')")).toBe('f');
  });

  it('returns only self-reported values by default to a host whose active listings are all attested live-in rooms', () => {
    const rows = visible(live).sort((a, b) => a.user_id.localeCompare(b.user_id));
    expect(rows).toEqual([{ user_id: renter, gender: 'woman' }, { user_id: nb, gender: 'nonbinary' }]);
    const legacy = sql(asUser(live, 'SELECT gender FROM public.live_in_host_renter_genders(null,' + all() + ') ORDER BY gender'));
    expect(legacy.split('\n').slice(1)).toEqual(['nonbinary', 'woman']);
  });

  it('returns no gender to hosts without an attested live-in listing, including when they name another host listing', () => {
    const listing = sql("SELECT id FROM public.listings WHERE host_id='" + live + "' AND live_in_attested LIMIT 1");
    for (const viewer of [other, unattested, whole, noListing]) {
      expect(visible(viewer)).toEqual([]);
      const legacy = sql(asUser(viewer, "SELECT gender FROM public.live_in_host_renter_genders('" + listing + "'," + all() + ')'));
      expect(legacy.split('\n').slice(1)).toEqual([]);
    }
    expect(visible(null)).toEqual([]);
    expect(() => sql(asUser(null, 'SELECT public.get_visible_user_genders(' + all() + ')', 'anon'))).toThrow();
    expect(() => sql(asUser(null, 'SELECT public.live_in_host_renter_genders(null,' + all() + ')', 'anon'))).toThrow();
  });

  it('preserves renter roommate visibility and lets every user read their own gender', () => {
    expect(visible(renter)).toHaveLength(2);
    sql("UPDATE public.users SET gender='man' WHERE id='" + other + "'");
    const own = sql(asUser(other, "SELECT public.get_visible_user_genders(ARRAY['" + other + "'::uuid])"));
    expect(JSON.parse(own.split('\n').pop()!)).toEqual([{ user_id: other, gender: 'man' }]);
  });

  it('hides gender when the same host adds an active whole-unit listing and restores it when that listing is deactivated', () => {
    sql("insert into public.listings(host_id,listing_type,live_in_attested) values ('" + live + "','room_in_host_home',true)");
    expect(visible(live)).toHaveLength(2);
    const mixed = sql("insert into public.listings(host_id,listing_type,live_in_attested,is_active) values ('" + live + "','entire_apartment',false,true) returning id");
    expect(visible(live)).toEqual([]);
    expect(sql(asUser(live, 'SELECT gender FROM public.live_in_host_renter_genders(null,' + all() + ')')).split('\n').slice(1)).toEqual([]);

    sql("update public.listings set is_active=false where id='" + mixed + "'");
    expect(visible(live)).toHaveLength(2);
    sql("update public.listings set is_active=true where id='" + mixed + "'");
    expect(visible(live)).toEqual([]);

    // Editing the other listing into an attested live-in room restores visibility; removing attestation hides it again.
    sql("update public.listings set listing_type='room_in_host_home', live_in_attested=true where id='" + mixed + "'");
    expect(visible(live)).toHaveLength(2);
    sql("update public.listings set live_in_attested=false where id='" + mixed + "'");
    expect(visible(live)).toEqual([]);
    sql("update public.listings set listing_type='room' where id='" + mixed + "'");
    expect(visible(live)).toEqual([]);

    for (const col of ['is_paused', 'is_rented', 'is_archived']) {
      sql("update public.listings set " + col + "=true where id='" + mixed + "'");
      expect(visible(live), col).toHaveLength(2);
      sql("update public.listings set " + col + "=false where id='" + mixed + "'");
      expect(visible(live), col).toEqual([]);
    }
    sql("delete from public.listings where id='" + mixed + "'");
    expect(visible(live)).toHaveLength(2);

    sql("update public.listings set is_active=false where host_id='" + live + "'");
    expect(visible(live)).toEqual([]);
    sql("update public.listings set is_active=true where host_id='" + live + "'");
    expect(visible(live)).toHaveLength(2);
  });

  it('stops returning gender when the host clears attestation or changes the listing type, and omits cleared renter gender', () => {
    sql("UPDATE public.listings SET live_in_attested=false WHERE host_id='" + live + "'");
    expect(visible(live)).toEqual([]);
    sql("UPDATE public.listings SET live_in_attested=true WHERE host_id='" + live + "' AND listing_type='room_in_host_home'");
    expect(visible(live)).toHaveLength(2);
    sql("UPDATE public.listings SET listing_type='room' WHERE host_id='" + live + "' AND listing_type='room_in_host_home'");
    expect(visible(live)).toEqual([]);
    sql("UPDATE public.listings SET listing_type='room_in_host_home' WHERE host_id='" + live + "' AND listing_type='room'");
    sql("UPDATE public.users SET gender='   ' WHERE id='" + nb + "'");
    expect(visible(live)).toEqual([{ user_id: renter, gender: 'woman' }]);
  });

  it.each([
    ['individual', true],
    ['live_in_host', true],
    ['agent', false],
    ['company', false],
    ['broker', false],
    ['landlord', false],
    [null, false],
    ['', false],
    ['unknown', false],
    ['Individual', false],
    ['property_manager', false],
  ] as [string | null, boolean][])('host_type %j with attested live-in listings returns gender visibility %s', (hostType, allowed) => {
    const value = hostType === null ? 'NULL' : "'" + hostType.replace(/'/g, "''") + "'";
    const listing = sql("SELECT id FROM public.listings WHERE host_id='" + live + "' AND live_in_attested LIMIT 1");
    try {
      sql("UPDATE public.users SET host_type=" + value + " WHERE id='" + live + "'");
      expect(sql("SELECT private.host_can_see_gender('" + live + "')")).toBe(allowed ? 't' : 'f');
      const expected = allowed ? [renter] : [];
      expect(visible(live).map((x: any) => x.user_id)).toEqual(expected);
      const legacy = sql(asUser(live, "SELECT renter_id FROM public.live_in_host_renter_genders('" + listing + "'," + all() + ")"));
      expect(legacy.split('\n').filter(Boolean).slice(1)).toEqual(expected);

      if (allowed) {
        sql("INSERT INTO public.listings(id,host_id,listing_type,live_in_attested) VALUES ('" + id(99) + "','" + live + "','entire_apartment',false)");
        expect(sql("SELECT private.host_can_see_gender('" + live + "')")).toBe('f');
        expect(visible(live)).toEqual([]);
        sql("UPDATE public.listings SET is_active=false WHERE id='" + id(99) + "'");
        expect(sql("SELECT private.host_can_see_gender('" + live + "')")).toBe('t');
      }
    } finally {
      sql("DELETE FROM public.listings WHERE id='" + id(99) + "'; UPDATE public.users SET host_type='individual' WHERE id='" + live + "'");
    }
  });

  it('fails closed for missing or NULL host ids', () => {
    expect(sql("SELECT private.host_can_see_gender(NULL)")).toBe('f');
    expect(sql("SELECT private.host_can_see_gender('" + id(999) + "')")).toBe('f');
  });

  it.each([
    ['individual', true],
    ['live_in_host', true],
    ['agent', false],
    ['company', false],
    ['broker', false],
    ['landlord', false],
    [null, false],
    ['', false],
    ['unknown', false],
  ] as [string | null, boolean][])('host deck filter for host_type %j applies gender filtering %s', (hostType, filters) => {
    const value = hostType === null ? 'NULL' : "'" + hostType.replace(/'/g, "''") + "'";
    const listing = sql("SELECT id FROM public.listings WHERE host_id='" + live + "' AND live_in_attested LIMIT 1");
    const ids = [renter, blank, skipped, nb];
    try {
      sql("UPDATE public.listings SET preferred_tenant_gender='female_only', host_lives_in=true, live_in_pref_suspended=false WHERE id='" + listing + "'");
      sql("UPDATE public.users SET host_type=" + value + ", gender='woman' WHERE id='" + live + "'");
      const out = sql(asUser(live, "SELECT * FROM public.filter_host_deck_candidates('" + listing + "'," + all() + ") ORDER BY 1"));
      const got = out.split('\n').filter(Boolean).slice(1);
      const expected = filters ? [renter] : ids.slice().sort();
      expect(got).toEqual(expected);
    } finally {
      sql("UPDATE public.users SET host_type='individual', gender=NULL WHERE id='" + live + "'; UPDATE public.listings SET preferred_tenant_gender='any', host_lives_in=false WHERE id='" + listing + "'");
    }
  });

  it('contains the matching rollback', () => {
    const start = rollback.indexOf('-- Restore previous renter gender visibility.');
    const endMarker = '-- Phase 1 did not change permissions on public.users.gender.';
    const end = rollback.indexOf(endMarker, start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    sql(rollback.slice(start, end + endMarker.length));
    expect(sql("SELECT has_column_privilege('authenticated','public.users','gender','SELECT')")).toBe('t');
    expect(sql("SELECT to_regprocedure('public.get_visible_user_genders(uuid[])') IS NULL")).toBe('t');
  });
});
