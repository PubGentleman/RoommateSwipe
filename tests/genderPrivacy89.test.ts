import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  USER_PUBLIC_SELECT, PROFILE_PUBLIC_SELECT, USER_WITH_PROFILE_PUBLIC_SELECT, PROFILE_HOST_VIEW_SELECT,
  USER_WITH_PROFILE_HOST_VIEW_SELECT, PROFILE_PRIVATE_COLUMNS,
} from '../lib/publicColumns';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const walk = (d: string, out: string[] = []): string[] => {
  if (!fs.existsSync(path.join(root, d))) return out;
  for (const e of fs.readdirSync(path.join(root, d), { withFileTypes: true })) {
    const rel = `${d}/${e.name}`;
    if (e.isDirectory()) { if (!['node_modules', 'migrations', 'drafts'].includes(e.name)) walk(rel, out); }
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(rel);
  }
  return out;
};

const PREF = /\b(household_gender_preference|gender_filter_opt_in)\b/;

describe('draft 89 (+ draft 90: users.gender readable by signed-in users again): the roommate gender-preference columns are private to clients', () => {
  it('no shared column list names the preference columns; users.gender is public again (draft 90), gender_self_description is not', () => {
    for (const s of [USER_PUBLIC_SELECT, PROFILE_PUBLIC_SELECT, USER_WITH_PROFILE_PUBLIC_SELECT, PROFILE_HOST_VIEW_SELECT, USER_WITH_PROFILE_HOST_VIEW_SELECT]) {
      expect(s).not.toMatch(/\bgender_self_description\b/);
      expect(s).not.toMatch(PREF);
    }
    expect(USER_PUBLIC_SELECT).not.toMatch(/\bgender\b/);
    expect(PROFILE_PRIVATE_COLUMNS as readonly string[]).toEqual(expect.arrayContaining(['household_gender_preference', 'gender_filter_opt_in']));
  });

  it('no app file selects the preference columns from the table (direct, template, embedded); own values use the get_my_* RPCs', () => {
    const files = ['screens', 'components', 'services', 'utils', 'contexts', 'hooks', 'navigation', 'lib'].flatMap((d) => walk(d));
    const offenders: string[] = [];
    for (const f of files) {
      const src = read(f);
      const selects = [...src.matchAll(/\.select\(\s*([`'"])([\s\S]*?)\1/g)].map((m) => m[2]);
      const embeds = [...src.matchAll(/(?:users|profiles)(?:!\w+)?\(([^)]*)\)/g)].map((m) => m[1]);
      if ([...selects, ...embeds].some((s) => PREF.test(s))) offenders.push(f);
    }
    expect(offenders).toEqual([]);
  });

  it('the Pi auto-match settings screens read the own preference through fetchMyProfileRow (get_my_profile)', () => {
    for (const f of ['screens/renter/PiAutoMatchSettingsScreen.tsx', 'screens/web/WebPiAutoMatchSettingsScreen.tsx']) {
      expect(read(f), f).toMatch(/fetchMyProfileRow\(\)/);
      expect(read(f), f).not.toMatch(/\.select\('[^']*household_gender_preference/);
    }
  });

  it('draft 89 revokes exactly the three columns and its rollback grants them back to authenticated only', () => {
    const d = read('supabase/drafts/fixes/89_gender_privacy_users_and_roommate_preference.sql').replace(/--.*$/gm, '').trim().split(/\n+/).map((l) => l.trim());
    expect(d).toEqual([
      'revoke select (gender) on public.users from anon, authenticated;',
      'revoke select (household_gender_preference, gender_filter_opt_in) on public.profiles from anon, authenticated;',
    ]);
    const r = read('supabase/drafts/fixes/89_gender_privacy_users_and_roommate_preference.rollback.sql').replace(/--.*$/gm, '').trim().split(/\n+/).map((l) => l.trim());
    expect(r).toEqual([
      'grant select (gender) on public.users to authenticated;',
      'grant select (household_gender_preference, gender_filter_opt_in) on public.profiles to authenticated;',
    ]);
  });
});
