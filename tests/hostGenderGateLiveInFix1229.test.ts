
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const candidates = ['/usr/lib/postgresql/17/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin'];
const pg = candidates.find((d) => ['initdb', 'pg_ctl', 'psql'].every((b) => fs.existsSync(path.join(d, b))));
const read = (p: string) => fs.readFileSync(path.resolve(p), 'utf8');
const migration = read('supabase/migrations/20261229190000_shared_living_gender_pref.sql');
const section = migration.slice(migration.indexOf('-- 11. Server-enforced renter gender visibility'));
const helpers = migration.slice(migration.indexOf('-- 4. Multi-select gender preference helpers'), migration.indexOf('-- 5. Update listings_sync_listing_type'));
const deckFilter = migration.slice(migration.indexOf('-- 9. Live-in host deck gender filter RPC'), migration.indexOf('-- 10. Feature flag: gender_nonbinary_enabled'));

const fix = read('supabase/migrations/20261229233000_host_gender_gate_live_in_fix.sql');
const fixRollback = read('supabase/migrations/rollbacks/20261229233000_host_gender_gate_live_in_fix.rollback.sql');

const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const live = id(1), other = id(2), unattested = id(3), whole = id(4), renter = id(5), blank = id(6), skipped = id(7), nb = id(8), noListing = id(9);

const asUser = (viewer: string | null, query: string, role = 'authenticated') =>
  'BEGIN; SELECT set_config(' + "'request.jwt.claim.sub'," + (viewer ? "'" + viewer + "'" : "''") + ",true); SET LOCAL ROLE " + role + '; ' + query + '; COMMIT;';

describe.skipIf(!pg)('host gender gate for stored live-in rooms (local PostgreSQL)', () => {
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

  const host = id(100);
  type L = { type: string | null; lives: boolean | null; attested: boolean };
  const room = (lives: boolean | null = true, attested = true): L => ({ type: 'room', lives, attested });
  const lit = (v: string | null) => v === null ? 'NULL' : "'" + v.replace(/'/g, "''") + "'";
  const bool = (v: boolean | null) => v === null ? 'NULL' : String(v);

  function checkCase(listings: L[], hostType: string | null, expected: boolean, hostRole = 'host') {
    sql("DELETE FROM public.listings WHERE host_id='" + host + "'; DELETE FROM public.users WHERE id='" + host + "';" +
      "INSERT INTO public.users(id,role,host_type) VALUES ('" + host + "'," + lit(hostRole) + "," + lit(hostType) + ");" +
      listings.map(l => "INSERT INTO public.listings(host_id,listing_type,host_lives_in,live_in_attested) VALUES ('" +
        host + "'," + lit(l.type) + "," + bool(l.lives) + "," + bool(l.attested) + ");").join(''));
    const before = sql("SELECT md5(coalesce(string_agg(l::text, ',' ORDER BY l.id), '')) FROM public.listings l");
    expect(sql("SELECT private.host_can_see_gender('" + host + "')")).toBe(expected ? 't' : 'f');
    const rows = visible(host).sort((a, b) => a.user_id.localeCompare(b.user_id));
    expect(rows).toEqual(expected
      ? [{ user_id: renter, gender: 'woman' }, { user_id: nb, gender: 'nonbinary' }]
      : []);
    const legacy = sql(asUser(host, 'SELECT gender FROM public.live_in_host_renter_genders(null,' + all() + ') ORDER BY gender'));
    expect(legacy.split('\n').slice(1)).toEqual(expected ? ['nonbinary', 'woman'] : []);
    expect(sql("SELECT md5(coalesce(string_agg(l::text, ',' ORDER BY l.id), '')) FROM public.listings l")).toBe(before);
  }

  it('applies without changing listing data; previously an attested live-in room was hidden', () => {
    checkCase([room()], 'individual', false);
    const before = sql("SELECT md5(coalesce(string_agg(l::text, ',' ORDER BY l.id), '')) FROM public.listings l");
    sql(fix);
    expect(sql("SELECT md5(coalesce(string_agg(l::text, ',' ORDER BY l.id), '')) FROM public.listings l")).toBe(before);
  });

  it.each([
    ['attested live-in room', [room()], 'individual', true],
    ['attested live-in room for live_in_host', [room()], 'live_in_host', true],
    ['multiple attested live-in rooms', [room(), room()], 'individual', true],
    ['unattested live-in room', [room(true, false)], 'individual', false],
    ['attested room where host does not live', [room(false, true)], 'individual', false],
    ['attested room with null host_lives_in', [room(null, true)], 'individual', false],
    ['mixed with a whole unit', [room(), { type: 'entire_apartment', lives: false, attested: false }], 'individual', false],
    ['mixed with a whole unit marked live-in and attested', [room(), { type: 'entire_apartment', lives: true, attested: true }], 'individual', false],
    ['mixed with an unattested room', [room(), room(true, false)], 'individual', false],
    ['mixed with a room where host does not live', [room(), room(false, true)], 'individual', false],
    ['NULL host_type', [room()], null, false],
    ['empty host_type', [room()], '', false],
    ['agent', [room()], 'agent', false],
    ['company', [room()], 'company', false],
    ['broker', [room()], 'broker', false],
    ['landlord', [room()], 'landlord', false],
    ['unknown host_type', [room()], 'unknown', false],
    ['NULL listing type', [{ type: null, lives: true, attested: true }], 'individual', false],
    ['unknown listing type', [{ type: 'unknown', lives: true, attested: true }], 'individual', false],
    ['attested room_in_host_home', [{ type: 'room_in_host_home', lives: true, attested: true }], 'individual', true],
    ['unattested room_in_host_home', [{ type: 'room_in_host_home', lives: true, attested: false }], 'individual', false],
    ['no active listings', [], 'individual', false],
  ] as [string, L[], string | null, boolean][])('%s', (_name, listings, hostType, expected) => {
    checkCase(listings, hostType, expected);
  });

  it('ignores inactive, paused, rented and archived whole units', () => {
    for (const column of ['is_active', 'is_paused', 'is_rented', 'is_archived']) {
      checkCase([room(), { type: 'entire_apartment', lives: false, attested: false }], 'individual', false);
      sql("UPDATE public.listings SET " + column + "=" + (column === 'is_active' ? 'false' : 'true') +
        " WHERE host_id='" + host + "' AND listing_type='entire_apartment'");
      expect(sql("SELECT private.host_can_see_gender('" + host + "')")).toBe('t');
      expect(visible(host)).toHaveLength(2);
    }
  });

  it('keeps the function private and uses an empty search path', () => {
    expect(sql("SELECT private.host_can_see_gender(NULL)")).toBe('f');
    expect(sql("SELECT prosecdef AND proconfig = ARRAY['search_path=\"\"'] FROM pg_proc WHERE oid='private.host_can_see_gender(uuid)'::regprocedure")).toBe('t');
    expect(sql("SELECT has_function_privilege('anon','private.host_can_see_gender(uuid)','execute') OR has_function_privilege('authenticated','private.host_can_see_gender(uuid)','execute')")).toBe('f');
  });

  it('rolls back and can be reapplied', () => {
    checkCase([room()], 'individual', true);
    sql(fixRollback);
    checkCase([room()], 'individual', false);
    checkCase([{ type: 'room_in_host_home', lives: true, attested: true }], 'individual', true);
    sql(fix);
    checkCase([room()], 'individual', true);
  });
});
