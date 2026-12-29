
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

describe.skipIf(!pg)('live-in attestation persistence (local PostgreSQL)', () => {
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


  const web4 = 'dc27bcd4-52c1-4e6a-9abd-7e5779cbc5b7';
  const web4Listing = '0bb44595-c50e-44b9-99f3-a4d28db733c8';
  const agent = 'dc27bcd4-52c1-4e6a-9abd-7e5779cbc5b8';
  const lit = (v: string | null) => v === null ? 'NULL' : "'" + v.replace(/'/g, "''") + "'";
  const row = (listingId: string) => JSON.parse(sql("SELECT row_to_json(l) FROM public.listings l WHERE id='" + listingId + "'"));

  function insert(type: string, roomType: string, lives: boolean, attested = true, pref = 'female_only', host = web4): string {
    return sql("INSERT INTO public.listings(host_id,title,listing_type,room_type,host_lives_in,live_in_attested,preferred_tenant_gender,requires_background_check) VALUES (" +
      [lit(host), "'fixture'", lit(type), lit(roomType), String(lives), String(attested), lit(pref), "true"].join(',') + ") RETURNING id");
  }
  function deck(listingId: string): string[] {
    return sql(asUser(web4, "SELECT * FROM public.filter_host_deck_candidates('" + listingId + "'," + all() + ") ORDER BY 1")).split('\n').slice(1);
  }
  const noopRollback = () => sql("BEGIN; UPDATE public.listings SET title=title WHERE id='" + web4Listing + "'; SELECT live_in_attested FROM public.listings WHERE id='" + web4Listing + "'; ROLLBACK;");

  it('reproduces the old trigger clearing web4 attestation, then applies the fix', () => {
    sql("\nalter table public.listings\n  add column title text,\n  add column room_type text,\n  add column live_in_attested_at timestamptz,\n  add column live_in_attestation_version text,\n  add column live_in_pref_suspended_at timestamptz,\n  add column not_publicly_assisted_attested_at timestamptz,\n  add column not_publicly_assisted_attestation_version text,\n  add column requires_background_check boolean default false;\nalter table public.listings add constraint gender_pref_room_only\n check (preferred_tenant_gender = 'any' or (listing_type='room_in_host_home' and live_in_attested is true));\nalter table public.listings add constraint listings_listing_type_check\n check (listing_type = any(array['room','room_in_host_home','entire_apartment']));\n");
    sql("CREATE OR REPLACE FUNCTION public.listings_sync_listing_type()\n RETURNS trigger\n LANGUAGE plpgsql\n SET search_path TO ''\nAS $function$\ndeclare\n  rt text := lower(btrim(coalesce(new.room_type, '')));\n  lt text := lower(btrim(coalesce(new.listing_type, '')));\nbegin\n  if lt = 'room_in_host_home' then\n    new.listing_type := 'room_in_host_home';\n    if rt in ('', 'entire', 'entire_apartment', 'entire_unit', 'entire_place', 'entire place', 'apartment', 'whole', 'studio') then\n      new.room_type := 'room';\n    end if;\n    new.host_lives_in := true;\n  elsif rt in ('entire', 'entire_apartment', 'entire_unit', 'entire_place', 'entire place', 'apartment', 'whole', 'studio') then\n    new.listing_type := 'entire_apartment';\n    new.host_lives_in := false;\n  elsif rt in ('private', 'private_room', 'room', 'shared', 'shared_room') then\n    new.listing_type := 'room';\n  elsif lt in ('shared_room', 'private_room', 'roommate') then\n    new.listing_type := 'room';\n  elsif lt = 'entire' then\n    new.listing_type := 'entire_apartment';\n    new.host_lives_in := false;\n  end if;\n  return new;\nend $function$;\n");
    sql("CREATE OR REPLACE FUNCTION public.enforce_listing_fair_housing_gate()\n RETURNS trigger\n LANGUAGE plpgsql\n SECURITY DEFINER\n SET search_path TO ''\nAS $function$\ndeclare\n  htype text;\n  valid_pref boolean;\nbegin\n  select u.host_type into htype from public.users u where u.id = new.host_id;\n\n  -- Non-individual hosts (landlord, agent, company) can never be live-in shared-home hosts\n  if coalesce(htype, 'individual') <> 'individual' then\n    new.host_lives_in := false;\n    new.live_in_attested := false;\n    new.live_in_attested_at := null;\n    new.live_in_attestation_version := null;\n    if new.listing_type = 'room_in_host_home' then\n      new.listing_type := 'room';\n    end if;\n  end if;\n\n  -- Changing listing_type clears the preference (and clears attestation when leaving room_in_host_home)\n  if tg_op = 'UPDATE' and old.listing_type is distinct from new.listing_type then\n    new.preferred_tenant_gender := 'any';\n    if new.listing_type <> 'room_in_host_home' then\n      new.live_in_attested := false;\n      new.live_in_attested_at := null;\n      new.live_in_attestation_version := null;\n      new.live_in_pref_suspended := false;\n      new.live_in_pref_suspended_at := null;\n    end if;\n  end if;\n\n  -- If listing_type is not room_in_host_home, attestation & preference are always cleared\n  if new.listing_type <> 'room_in_host_home' then\n    new.live_in_attested := false;\n    new.live_in_attested_at := null;\n    new.live_in_attestation_version := null;\n    new.preferred_tenant_gender := 'any';\n  else\n    new.host_lives_in := true;\n    if new.live_in_attested is true then\n      new.live_in_attested_at := coalesce(new.live_in_attested_at, now());\n      new.live_in_attestation_version := coalesce(nullif(btrim(new.live_in_attestation_version), ''), '2026-12-29.v1');\n      -- Keep legacy attestation columns in sync\n      new.not_publicly_assisted_attested_at := coalesce(new.not_publicly_assisted_attested_at, new.live_in_attested_at);\n      new.not_publicly_assisted_attestation_version := coalesce(new.not_publicly_assisted_attestation_version, new.live_in_attestation_version);\n    else\n      new.live_in_attested_at := null;\n      new.live_in_attestation_version := null;\n      new.preferred_tenant_gender := 'any';\n    end if;\n  end if;\n\n  valid_pref := coalesce(new.preferred_tenant_gender, 'any') in (\n    'female_only', 'male_only', 'nonbinary_only', 'women_and_nonbinary', 'men_and_nonbinary', 'women_and_men'\n  );\n\n  -- Hard server-enforced rule: ONLY listing_type = room_in_host_home AND live_in_attested = true (and not suspended)\n  if not (\n    new.listing_type = 'room_in_host_home'\n    and new.live_in_attested is true\n    and new.host_lives_in is true\n    and coalesce(htype, 'individual') = 'individual'\n    and not coalesce(new.live_in_pref_suspended, false)\n  ) or not valid_pref then\n    new.preferred_tenant_gender := 'any';\n  end if;\n\n  new.requires_background_check := false; -- Legal A3\n  return new;\nend $function$;\n");
    sql("CREATE TRIGGER listings_type_sync BEFORE INSERT OR UPDATE OF room_type, listing_type ON public.listings FOR EACH ROW EXECUTE FUNCTION public.listings_sync_listing_type();" +
        "CREATE TRIGGER trg_listing_fair_housing_gate BEFORE INSERT OR UPDATE ON public.listings FOR EACH ROW EXECUTE FUNCTION public.enforce_listing_fair_housing_gate();");
    sql("INSERT INTO public.users(id,role,host_type) VALUES ('" + web4 + "','host','individual'),('" + agent + "','host','agent');" +
        "INSERT INTO public.listings(id,host_id,title,listing_type,room_type,host_lives_in) VALUES ('" + web4Listing + "','" + web4 + "','[TEST] web4','room','room',true);" +
        "ALTER TABLE public.listings DISABLE TRIGGER trg_listing_fair_housing_gate;" +
        "UPDATE public.listings SET live_in_attested=true, live_in_attested_at='2026-12-26T18:10:50Z', live_in_attestation_version='2026-11-30.v1', not_publicly_assisted_attested_at='2026-12-26T18:10:50Z' WHERE id='" + web4Listing + "';" +
        "ALTER TABLE public.listings ENABLE TRIGGER trg_listing_fair_housing_gate;");
    expect(noopRollback()).toBe('f');
    sql(fix);
  });

  it('keeps web4 attestation and gender visibility through a no-op update and an ordinary edit', () => {
    for (const change of ["title=title", "title='[TEST] web4 edited', room_type='room', listing_type='room'"]) {
      sql("UPDATE public.listings SET " + change + " WHERE id='" + web4Listing + "'");
      expect(row(web4Listing)).toMatchObject({ listing_type: 'room', host_lives_in: true, live_in_attested: true, live_in_attestation_version: '2026-11-30.v1' });
      expect(sql("SELECT private.host_can_see_gender('" + web4 + "')")).toBe('t');
      expect(visible(web4).map((v: any) => v.gender).sort()).toEqual(['nonbinary', 'woman']);
    }
  });

  it('persists a new attested live-in room and its valid preference, and filters the deck', () => {
    const l = insert('room', 'shared_room', true);
    try {
      expect(row(l)).toMatchObject({ listing_type: 'room', host_lives_in: true, live_in_attested: true, preferred_tenant_gender: 'female_only', requires_background_check: false });
      expect(row(l).live_in_attested_at).not.toBeNull();
      expect(deck(l)).toEqual([renter]);
      sql("UPDATE public.listings SET preferred_tenant_gender='invalid' WHERE id='" + l + "'");
      expect(row(l).preferred_tenant_gender).toBe('any');
      sql("UPDATE public.listings SET preferred_tenant_gender='female_only', live_in_pref_suspended=true WHERE id='" + l + "'");
      expect(row(l)).toMatchObject({ live_in_attested: true, live_in_pref_suspended: true, preferred_tenant_gender: 'any' });
      sql("UPDATE public.listings SET live_in_pref_suspended=false, preferred_tenant_gender='female_only', live_in_attested=false WHERE id='" + l + "'");
      expect(row(l)).toMatchObject({ live_in_attested: false, live_in_attested_at: null, preferred_tenant_gender: 'any' });
      expect(sql("SELECT private.host_can_see_gender('" + web4 + "')")).toBe('f');
    } finally {
      sql("DELETE FROM public.listings WHERE id='" + l + "'");
    }
  });

  it.each([
    ['whole unit', 'entire_apartment', 'entire', false],
    ['whole unit marked live-in', 'entire_apartment', 'entire', true],
    ['room where host does not live', 'room', 'room', false],
  ] as [string, string, string, boolean][])('strips attestation and preference on insert and update: %s', (_name, type, roomType, lives) => {
    const created = insert(type, roomType, lives);
    const changed = insert('room', 'room', true);
    try {
      expect(row(created)).toMatchObject({ live_in_attested: false, live_in_attested_at: null, live_in_attestation_version: null, preferred_tenant_gender: 'any' });
      sql("UPDATE public.listings SET listing_type=" + lit(type) + ", room_type=" + lit(roomType) + ", host_lives_in=" + lives +
          ", live_in_attested=true, preferred_tenant_gender='female_only' WHERE id='" + changed + "'");
      expect(row(changed)).toMatchObject({ live_in_attested: false, live_in_attested_at: null, preferred_tenant_gender: 'any' });
    } finally {
      sql("DELETE FROM public.listings WHERE id IN ('" + created + "','" + changed + "')");
    }
  });

  it('still strips attestation and preferences for professional hosts', () => {
    const l = insert('room', 'room', true, true, 'female_only', agent);
    try {
      expect(row(l)).toMatchObject({ host_lives_in: false, live_in_attested: false, preferred_tenant_gender: 'any' });
      expect(sql("SELECT private.host_can_see_gender('" + agent + "')")).toBe('f');
    } finally {
      sql("DELETE FROM public.listings WHERE id='" + l + "'");
    }
  });

  it('preserves room_in_host_home behavior and clears a preference when listing type changes', () => {
    const l = insert('room_in_host_home', 'room', true);
    try {
      expect(row(l)).toMatchObject({ listing_type: 'room_in_host_home', host_lives_in: true, live_in_attested: true, preferred_tenant_gender: 'female_only' });
      sql("UPDATE public.listings SET listing_type='room' WHERE id='" + l + "'");
      expect(row(l)).toMatchObject({ listing_type: 'room', live_in_attested: true, preferred_tenant_gender: 'any' });
      sql("ALTER TABLE public.listings DISABLE TRIGGER trg_listing_fair_housing_gate");
      expect(() => sql("UPDATE public.listings SET host_lives_in=false, preferred_tenant_gender='female_only' WHERE id='" + l + "'")).toThrow();
    } finally {
      sql("ALTER TABLE public.listings ENABLE TRIGGER trg_listing_fair_housing_gate; DELETE FROM public.listings WHERE id='" + l + "'");
    }
  });

  it('uses an empty search path and rolls back the trigger and constraint', () => {
    expect(sql("SELECT 'search_path=\"\"' = ANY(proconfig) FROM pg_proc WHERE oid='public.enforce_listing_fair_housing_gate()'::regprocedure")).toBe('t');
    sql("UPDATE public.listings SET preferred_tenant_gender='female_only' WHERE id='" + web4Listing + "'");
    sql(fixRollback);
    expect(row(web4Listing).preferred_tenant_gender).toBe('any');
    expect(sql("SELECT private.host_can_see_gender('" + web4 + "')")).toBe('f');
    expect(noopRollback()).toBe('f');
    sql(fix);
  });
});
