import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { genderDisplayLabel } from '../constants/genderFieldCopy';
import { USER_PUBLIC_COLUMNS, USER_PRIVATE_COLUMNS, PROFILE_PUBLIC_COLUMNS } from '../lib/publicColumns';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const stmts = (p: string) => read(p).replace(/--.*$/gm, '').split(';').map((s) => s.trim()).filter(Boolean);

describe('draft 90: users.gender visible to signed-in users; preference columns private', () => {
  it('draft grants select on users.gender to authenticated only; rollback revokes it', () => {
    expect(stmts('supabase/drafts/fixes/90_gender_visible_preference_private.sql')).toEqual(['grant select (gender) on public.users to authenticated']);
    expect(stmts('supabase/drafts/fixes/90_gender_visible_preference_private.rollback.sql')).toEqual(['revoke select (gender) on public.users from anon, authenticated']);
    expect(fs.existsSync(path.join(root, 'supabase/drafts/fixes/90_gender_visible_preference_private.test_always_aborts.sql'))).toBe(true);
  });

  it('client lists gender as public; preference columns and gender_self_description stay private', () => {
    expect(USER_PUBLIC_COLUMNS as readonly string[]).toContain('gender');
    for (const c of ['gender_self_description']) expect(USER_PRIVATE_COLUMNS as readonly string[]).toContain(c);
    for (const c of ['household_gender_preference', 'gender_filter_opt_in']) {
      expect(PROFILE_PUBLIC_COLUMNS as readonly string[]).not.toContain(c);
      expect(USER_PUBLIC_COLUMNS as readonly string[]).not.toContain(c);
    }
  });

  it('display label uses Legal wording and shows nothing for blank / Prefer not to say', () => {
    expect(genderDisplayLabel('woman')).toBe('Female');
    expect(genderDisplayLabel('man')).toBe('Male');
    expect(genderDisplayLabel('prefer_not_to_say')).toBeNull();
    expect(genderDisplayLabel('')).toBeNull();
    expect(genderDisplayLabel(null)).toBeNull();
    expect(genderDisplayLabel(undefined)).toBeNull();
    expect(genderDisplayLabel('nonbinary')).toBeNull();
  });

  it('gender is shown on the roommate deck card, roommate detail, host renter detail and host browse renters (web) and native deck', () => {
    for (const f of [
      'screens/web/WebRoommatesScreen.tsx', 'screens/web/WebRoommateDetailScreen.tsx', 'screens/web/WebRenterProfileDetailScreen.tsx',
      'screens/web/host/WebHostBrowseRentersScreen.tsx', 'screens/renter/RoommatesScreen.tsx',
    ]) expect(read(f), f).toMatch(/genderDisplayLabel\(/);
  });

  it('Legal: no gender or gender preference is added to any AI function payload (client invoke bodies and AI prompts)', () => {
    const client = ['services', 'utils', 'screens', 'components', 'contexts'].flatMap((d) => walk(d));
    const bad: string[] = [];
    for (const f of client) {
      const src = read(f);
      for (const m of src.matchAll(/functions\.invoke\(\s*['"]([\w-]+)['"]\s*,\s*\{([\s\S]*?)\n\s*\}/g)) {
        if (/ai|pi-|match|pair|assemble|explain/i.test(m[1]) && /\bgender/i.test(m[2])) bad.push(`${f} -> ${m[1]}`);
      }
    }
    expect(bad).toEqual([]);
  });
});

function walk(d: string, out: string[] = []): string[] {
  if (!fs.existsSync(path.join(root, d))) return out;
  for (const e of fs.readdirSync(path.join(root, d), { withFileTypes: true })) {
    const rel = `${d}/${e.name}`;
    if (e.isDirectory()) walk(rel, out);
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(rel);
  }
  return out;
}
