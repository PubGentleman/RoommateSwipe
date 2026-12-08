import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { USER_PUBLIC_COLUMNS, USER_PRIVATE_COLUMNS, USER_PUBLIC_SELECT, USER_WITH_PROFILE_PUBLIC_SELECT } from '../lib/publicColumns';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const walk = (d: string, out: string[] = []): string[] => {
  for (const e of fs.readdirSync(path.join(root, d), { withFileTypes: true })) {
    const rel = `${d}/${e.name}`;
    if (e.isDirectory()) { if (!['node_modules', 'migrations', 'drafts'].includes(e.name)) walk(rel, out); }
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(rel);
  }
  return out;
};

describe('draft 37: users.gender is private, so no client selects it (see fixes/37_users_gender_private.sql)', () => {
  it('draft 90: lib/publicColumns lists gender as public again (signed-in users), and gender_self_description stays private', () => {
    expect(USER_PUBLIC_COLUMNS as readonly string[]).toContain('gender');
    expect(USER_PRIVATE_COLUMNS as readonly string[]).not.toContain('gender');
    expect(USER_PRIVATE_COLUMNS as readonly string[]).toContain('gender_self_description');
  });

  it('no app file selects the gender column of users (direct, embedded or joined): other people\'s or your own', () => {
    const files = [...walk('screens'), ...walk('components'), ...walk('services'), ...walk('utils'), ...walk('contexts'), ...walk('hooks'), ...walk('navigation'), ...walk('lib')];
    const offenders: string[] = [];
    for (const f of files) {
      const src = read(f);
      // select strings: .select('... gender ...') / template literals, and embeds users(...gender...) / users!fk(...gender...)
      const selects = [...src.matchAll(/\.select\(\s*([`'"])([\s\S]*?)\1/g)].map((m) => m[2]);
      const embeds = [...src.matchAll(/users(?:!\w+)?\(([^)]*)\)/g)].map((m) => m[1]);
      if ([...selects, ...embeds].some((s) => /\bgender\b/.test(s))) offenders.push(f);
    }
    expect(offenders).toEqual([]);
  });

  it('the screens and services that used to read other people\'s gender no longer ask for it', () => {
    for (const f of ['screens/host/AgentGroupBuilderScreen.tsx', 'services/groupService.ts', 'services/groupJoinService.ts']) expect(read(f), f).not.toMatch(/\.select\([^)]*\bgender\b|users[^`]*\(([^)]*)\bgender\b/);
    expect(read('services/groupService.ts')).toContain("never read from the API");
  });

  it('own value: the signed-in user\'s gender comes from get_my_user() (the RPC returns the whole own row)', () => {
    const pc = read('lib/publicColumns.ts');
    expect(pc).toMatch(/rpc\('get_my_user'\)/);
    expect(read('contexts/AuthContext.tsx')).toMatch(/fetchMyUserRow/);
    expect(read('contexts/AuthContext.tsx')).toMatch(/gender: supabaseUser\.gender/);
  });

  it('writes still work: updates set gender without asking for it back (no RETURNING / select after update)', () => {
    const auth = read('contexts/AuthContext.tsx');
    expect(auth).toMatch(/supabase\.from\('users'\)\.update\(userColumns\)\.eq\('id', user\.id\);/);
    // Branches with the optional gender field: the web save writes the value (or null to clear) without reading it back.
    const web = read('screens/web/WebProfileQuestionnaireScreen.tsx');
    if (web.includes('GENDER_FIELD')) expect(web).toMatch(/gender: normalizeSelfGender\(gender\) \|\| null/);
  });

  it('Edge Functions that run with a user\'s own token never touch gender (only service-role functions read it)', () => {
    const fnDir = 'supabase/functions';
    const userTokenFns = fs.readdirSync(path.join(root, fnDir)).filter((d) => fs.existsSync(path.join(root, fnDir, d, 'index.ts')))
      .filter((d) => /global:\s*\{\s*headers:\s*\{\s*Authorization/.test(read(`${fnDir}/${d}/index.ts`)));
    expect(userTokenFns.length).toBeGreaterThan(0);
    for (const d of userTokenFns) expect(read(`${fnDir}/${d}/index.ts`), d).not.toMatch(/\bgender\b/);
    for (const d of ['pi-auto-assemble', 'pi-host-matchmaker']) expect(read(`${fnDir}/${d}/index.ts`), d).toMatch(/createClient\(SUPABASE_URL, SUPABASE_SERVICE_KEY\)/);
  });

  it('the matching/fairness code that needs a candidate gender only gets it server-side (draft 52 RPC / service role), never from the client', () => {
    expect(read('supabase/functions/_shared/featureFlags.ts')).toMatch(/GENDER_PREFERENCES_ENABLED = true/);
    expect(read('services/discoverService.ts')).toMatch(/filterRoommateCandidateIds/);
    expect(read('utils/groupSuggestions.ts')).toMatch(/filterRoommateCandidateIds/);
    // client deck: candidate gender is undefined now, and the filter is off; with it on, unknown gender is disclosed (existing R6 behaviour), never silently passed
    expect(read('supabase/functions/_shared/matching/deck.ts')).toMatch(/unknown gender hidden only from users who opted in, and disclosed/);
  });

  it('draft 37 files exist with a rollback and an always-aborting test, and only touch the gender column', () => {
    const d = read('supabase/drafts/fixes/37_users_gender_private.sql').replace(/--.*$/gm, '').trim();
    expect(d).toBe('revoke select (gender) on public.users from anon, authenticated;');
    expect(read('supabase/drafts/fixes/37_users_gender_private.rollback.sql').replace(/--.*$/gm, '').trim()).toBe('grant select (gender) on public.users to authenticated;');
    expect(read('supabase/drafts/fixes/37_users_gender_private.test_always_aborts.sql')).toMatch(/raise exception 'RESULT%'/);
  });
});
