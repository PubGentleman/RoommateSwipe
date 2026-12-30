import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  USER_PUBLIC_COLUMNS, USER_PRIVATE_COLUMNS, PROFILE_PUBLIC_COLUMNS, PROFILE_PRIVATE_COLUMNS,
  USER_PUBLIC_SELECT, USER_WITH_PROFILE_PUBLIC_SELECT, fetchMyUserRow, fetchMyProfileRow,
  fetchUserAndProfileRows, fetchOwnUserRowIfSelf, findReferrerId, saveOwnProfileRow,
} from '../lib/publicColumns';
import { calls, supabase } from './mocks/supabase';

const root = path.resolve(__dirname, '..');
const migration = fs.readFileSync(
  path.join(root, 'supabase/migrations/20261202005009_restrict_pii_columns_users_profiles.sql'), 'utf8');

// Draft 16 (not applied) adds users.display_name with its own grant; the app lists include it (apply 16 BEFORE deploying this build).
const draft16 = fs.readFileSync(path.join(root, 'supabase/drafts/fixes/16_display_name.sql'), 'utf8');
const draft16Users = (draft16.match(/grant select \(([^)]*)\) on public\.users to authenticated/)?.[1] ?? '').split(',').map((x) => x.trim()).filter(Boolean);

// Draft 24 (migration C, not applied) revokes these two from `authenticated`: the app lists no longer contain them (this build never selects them).
const draft24 = fs.readFileSync(path.join(root, 'supabase/drafts/fixes/24_revoke_last_name_full_name_C.sql'), 'utf8');
const revokedByC = (draft24.match(/^revoke select \(([^)]*)\) on public\.users from authenticated/m)?.[1] ?? '').split(',').map((x) => x.trim()).filter(Boolean);

const draft37 = fs.readFileSync(path.join(root, 'supabase/drafts/fixes/37_users_gender_private.sql'), 'utf8');
const revokedBy37 = (draft37.match(/^revoke select \(([^)]*)\) on public\.users from anon, authenticated/m)?.[1] ?? '').split(',').map((x) => x.trim()).filter(Boolean);

// Draft 89 (draft 37 + roommate preference columns private): revokes the two profiles preference columns from clients.
const draft89 = fs.readFileSync(path.join(root, 'supabase/drafts/fixes/89_gender_privacy_users_and_roommate_preference.sql'), 'utf8');
const revokedBy89Profiles = (draft89.match(/^revoke select \(([^)]*)\) on public\.profiles from anon, authenticated/m)?.[1] ?? '').split(',').map((x) => x.trim()).filter(Boolean);

// Draft 170 (pets, NOT applied yet): grants SELECT on three new profiles columns; the app lists them (apply 170 BEFORE deploying this build).
const draft170 = fs.readFileSync(path.join(root, 'supabase/drafts/fixes/170_pets_profile_fields.sql'), 'utf8');
const draft170Profiles = (draft170.match(/^grant select \(([^)]*)\) on public\.profiles to authenticated/m)?.[1] ?? '').split(',').map((x) => x.trim()).filter(Boolean);

const grantList = (table: string): string[] => {
  const m = migration.match(new RegExp(`grant select \\(([^)]*)\\) on public\\.${table} to authenticated`));
  expect(m, `grant block for ${table}`).toBeTruthy();
  return m![1].split(',').map((s) => s.trim()).filter(Boolean);
};

describe('PII column privacy for users/profiles', () => {
  beforeEach(() => { calls.length = 0; });

  it('the app column lists match the migration grants exactly', () => {
    expect(revokedByC.sort()).toEqual(['full_name', 'last_name']);
    // Draft 37 (users.gender private, NOT applied yet): the app no longer lists gender as public; the live grant still has it until draft 37 runs (apply the app first).
    expect(revokedBy37).toEqual(['gender']);
    // Draft 90 (users.gender readable by authenticated again, Errol 8:16 PM ET): gender is no longer subtracted.
    const draft90 = fs.readFileSync(path.join(root, 'supabase/drafts/fixes/90_gender_visible_preference_private.sql'), 'utf8');
    expect(draft90.replace(/--.*$/gm, '').trim()).toBe('grant select (gender) on public.users to authenticated;');
    // Dec 29 2026: new clients read gender through the gated RPC. Phase 2 later revokes direct reads.
    const phase1 = fs.readFileSync(path.join(root, 'supabase/migrations/20261229190000_shared_living_gender_pref.sql'), 'utf8');
    expect(phase1).not.toMatch(/revoke\s+select\s*\(\s*gender\s*\)\s+on\s+public\.users/i);
    const gated = fs.readFileSync(path.join(root, 'supabase/migrations/20261229191000_revoke_users_gender_select.sql'), 'utf8');
    expect(gated).toContain('REVOKE SELECT (gender) ON public.users FROM PUBLIC, anon, authenticated;');
    expect([...USER_PUBLIC_COLUMNS].sort()).toEqual([...grantList('users'), ...draft16Users].filter((c) => !revokedByC.includes(c) && c !== 'gender').sort());
    for (const c of revokedByC) expect(USER_PUBLIC_COLUMNS as readonly string[]).not.toContain(c);
    expect(revokedBy89Profiles.sort()).toEqual(['gender_filter_opt_in', 'household_gender_preference']);
    expect(draft170Profiles.sort()).toEqual(['has_pets', 'pet_kinds', 'pets_okay']);
    expect([...PROFILE_PUBLIC_COLUMNS].sort()).toEqual([...grantList('profiles'), ...draft170Profiles].filter((c) => !revokedBy89Profiles.includes(c)).sort());
    for (const c of revokedBy89Profiles) expect(PROFILE_PRIVATE_COLUMNS as readonly string[]).toContain(c);
  });

  it('public and private lists never overlap', () => {
    expect(USER_PUBLIC_COLUMNS.filter((c) => (USER_PRIVATE_COLUMNS as readonly string[]).includes(c))).toEqual([]);
    expect(PROFILE_PUBLIC_COLUMNS.filter((c) => (PROFILE_PRIVATE_COLUMNS as readonly string[]).includes(c))).toEqual([]);
  });

  it('email, birthday, exact location and billing fields are private; deck/badge fields stay public', () => {
    for (const c of ['email', 'birthday', 'referral_code', 'referral_credits', 'premium_until', 'host_plan', 'background_check_status', 'identity_verified_at', 'license_document_url', 'privacy_settings', 'free_message_unlock_used'])
      expect(USER_PRIVATE_COLUMNS).toContain(c);
    for (const c of ['coordinates', 'ideal_roommate_text', 'safety_mode_enabled', 'pi_auto_match_enabled'])
      expect(PROFILE_PRIVATE_COLUMNS).toContain(c);
    for (const c of ['id', 'display_name', 'first_name', 'avatar_url', 'bio', 'age', 'occupation', 'city', 'verification', 'identity_verified', 'selfie_verified', 'adult_verified', 'license_verified', 'onboarding_step', 'role', 'last_active_at', 'host_badge'])
      expect(USER_PUBLIC_COLUMNS).toContain(c);
    for (const c of ['user_id', 'budget_min', 'budget_max', 'cleanliness', 'sleep_schedule', 'photos', 'interests', 'preferred_neighborhoods', 'dealbreakers', 'search_paused'])
      expect(PROFILE_PUBLIC_COLUMNS).toContain(c);
    expect(USER_PUBLIC_SELECT).not.toMatch(/\bemail\b|\bbirthday\b/);
    expect(USER_WITH_PROFILE_PUBLIC_SELECT).not.toMatch(/\*|\bemail\b|\bbirthday\b|\bcoordinates\b/);
  });

  it('migration keeps writes untouched and revokes anon', () => {
    expect(migration).toMatch(/revoke select on public\.users from anon, authenticated/);
    expect(migration).toMatch(/revoke select on public\.profiles from anon, authenticated/);
    expect(migration).not.toMatch(/revoke (insert|update|delete|all)[^;]* on public\.(users|profiles)/i);
    expect(migration).toMatch(/get_my_user[\s\S]*security definer set search_path = ''/);
    expect(migration).toMatch(/revoke all on function public\.get_my_user\(\) from public, anon/);
  });

  it('own-row helpers go through the RPCs', async () => {
    // Pass 22: own-row RPCs are skipped when signed out; this test covers the signed-in path.
    supabase.auth.getSession = async () => ({ data: { session: { user: { id: 'me' } } } });
    await fetchMyUserRow(); await fetchMyProfileRow();
    expect(calls.filter((c) => c.rpc).map((c) => c.rpc)).toEqual(['get_my_user', 'get_my_profile']);
    await findReferrerId('RHOME-ABC123');
    expect(calls.at(-1)).toMatchObject({ rpc: 'find_referrer_id', args: { p_code: 'RHOME-ABC123' } });
  });

  it("someone else's id reads public columns only; private reads of others return nothing", async () => {
    await fetchUserAndProfileRows('11111111-1111-1111-1111-111111111111');
    const selects = calls.filter((c) => c.op === 'select').map((c) => String(c.args[0]));
    expect(selects).toHaveLength(2);
    for (const s of selects) expect(s).not.toMatch(/\*|\bemail\b|\bbirthday\b|\bcoordinates\b/);
    expect(calls.some((c) => c.rpc)).toBe(false);
    expect(await fetchOwnUserRowIfSelf('11111111-1111-1111-1111-111111111111')).toEqual({ data: null, error: null });
  });

  it("client code never reads '*' (or empty select) from users/profiles", () => {
    const skipDirs = new Set(['node_modules', 'dist', 'tests', 'scripts', '.git', 'supabase', 'web', 'static-pages', 'public', 'expo-public', 'assets']);
    const allow = new Set(['services/adminService.ts']); // admin dashboard: no admin role exists yet (CHECK role IN renter,host)
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.isDirectory()) { if (!skipDirs.has(e.name) && !e.name.startsWith('.')) walk(path.join(dir, e.name)); continue; }
        if (!/\.(ts|tsx)$/.test(e.name)) continue;
        const rel = path.relative(root, path.join(dir, e.name));
        if (allow.has(rel)) continue;
        const src = fs.readFileSync(path.join(dir, e.name), 'utf8');
        for (const m of src.matchAll(/from\(\s*['"](users|profiles)['"]\s*\)/g)) {
          const seg = src.slice(m.index!, m.index! + 400).split(/\.from\(/)[1 - 1].split(/;\s*\n/)[0];
          if (/\.select\(\s*(['"`]\*['"`])?\s*\)/.test(seg) && !/\.(update|insert|upsert)\(/.test(seg.split('.select')[0] + '')) offenders.push(`${rel}: ${seg.replace(/\s+/g, ' ').slice(0, 90)}`);
        }
        if (/profile:profiles\(\*\)|users\(\*\)|profiles\(\*\)/.test(src)) offenders.push(`${rel}: embedded (*)`);
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });

  it('saveOwnProfileRow updates first, then inserts when no row exists (no ON CONFLICT upsert)', async () => {
    const r = await saveOwnProfileRow({ user_id: 'u1', coordinates: { latitude: 1, longitude: 2 }, cleanliness: 4 });
    const ops = calls.filter((c) => c.table === 'profiles').map((c) => c.op);
    expect(ops.indexOf('update')).toBeGreaterThanOrEqual(0);
    expect(ops.indexOf('insert')).toBeGreaterThan(ops.indexOf('update'));
    expect(ops).not.toContain('upsert');
    expect(r.error).toBeNull();
  });

  it('no client upsert on users/profiles touches a private column; no client WHERE on a private column', () => {
    const priv = [...USER_PRIVATE_COLUMNS, ...PROFILE_PRIVATE_COLUMNS];
    const skipDirs = new Set(['node_modules', 'dist', 'dist-privacyfix', 'tests', 'scripts', '.git', 'supabase', 'web', 'static-pages', 'public', 'expo-public', 'assets']);
    const bad: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.isDirectory()) { if (!skipDirs.has(e.name) && !e.name.startsWith('.')) walk(path.join(dir, e.name)); continue; }
        if (!/\.(ts|tsx)$/.test(e.name)) continue;
        const rel = path.relative(root, path.join(dir, e.name));
        if (rel === 'services/adminService.ts') continue;
        const src = fs.readFileSync(path.join(dir, e.name), 'utf8');
        for (const m of src.matchAll(/from\(\s*['"](users|profiles)['"]\s*\)/g)) {
          const seg = src.slice(m.index!, m.index! + 700).split(/\.from\(/)[1 - 1].split(/;\s*\n/)[0];
          if (/\.upsert\(/.test(seg) && !/ignoreDuplicates:\s*true/.test(seg) && priv.some((c) => new RegExp(`\\b${c}\\b`).test(seg))) bad.push(`${rel}: upsert with private column`);
          for (const f of seg.matchAll(/\.(eq|neq|is|in|gt|gte|lt|lte|like|ilike|not|order)\(\s*['"`]([a-z_]+)['"`]/g))
            if (priv.includes(f[2] as any)) bad.push(`${rel}: ${f[1]}(${f[2]})`);
        }
      }
    };
    walk(root);
    expect(bad).toEqual([]);
  });
});
