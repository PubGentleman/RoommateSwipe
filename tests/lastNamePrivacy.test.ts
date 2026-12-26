import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { computeDisplayName as clientCompute, displayNameOf as clientDisplay } from '../utils/displayName';
import { computeDisplayName as edgeCompute, displayNameOf as edgeDisplay, firstNameOf } from '../supabase/functions/_shared/displayName';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const walk = (dir: string, out: string[] = []): string[] => {
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) { if (!['node_modules', 'tests', 'supabase', 'dist', '.git', 'web', 'assets'].includes(e.name)) walk(rel, out); }
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(rel);
  }
  return out;
};

// ---- business names (Elon decision 1) and client/edge/SQL parity ----
const VECTORS: Array<[string | null, string | null, string | null, string | null, string | null, string]> = [
  ['Jane', 'Doe', null, null, null, 'Jane D.'],
  ['Jane', 'Doe', null, 'individual', 'Acme Realty', 'Jane D.'],
  ['Jane', 'Doe', null, 'agent', 'Acme Realty', 'Jane D.'],
  ['Cora', 'Cee', null, 'company', '  Zz   Realty Group ', 'Zz Realty Group'],
  ['Cora', 'Cee', null, 'company', '   ', 'Cora C.'],
  ['Cora', 'Cee', null, 'company', null, 'Cora C.'],
  [null, null, 'Mary Ann Smith-Jones', null, null, 'Mary S.'],
  ['李', '小龍', null, null, null, '李 小.'],
  [null, null, null, null, null, ''],
];
describe('display names: individuals First L., businesses the business name (same rule client, Edge Functions and SQL draft 21)', () => {
  it.each(VECTORS)('(%j,%j,%j,%j,%j) -> %j', (f, l, full, ht, co, want) => {
    expect(clientCompute(f, l, full, ht, co)).toBe(want);
    expect(edgeCompute(f, l, full, ht, co)).toBe(want);
  });
  it('a company row shows the business name even when a stored display_name still holds the person (draft 21 not applied yet)', () => {
    const row = { display_name: 'Cora C.', host_type: 'company', company_name: 'Zz Realty Group' };
    expect(clientDisplay(row)).toBe('Zz Realty Group');
    expect(edgeDisplay(row)).toBe('Zz Realty Group');
  });
  it('firstNameOf never returns a last name', () => {
    expect(firstNameOf({ first_name: 'Tara', display_name: 'Tara Z.' })).toBe('Tara');
    expect(firstNameOf({ display_name: 'Tara Z.' })).toBe('Tara');
    expect(firstNameOf({ host_type: 'company', company_name: 'Zz Realty' })).toBe('Zz Realty');
    expect(firstNameOf(null, 'Someone')).toBe('Someone');
  });
  it('SQL draft 21 has the same company rule and a rollback', () => {
    const sql = read('supabase/drafts/fixes/21_display_name_business.sql');
    expect(sql).toMatch(/p_host_type = 'company'/);
    expect(sql).toMatch(/update of first_name, last_name, full_name, host_type, company_name/);
    expect(read('supabase/drafts/fixes/21_display_name_business.rollback.sql')).toMatch(/drop function if exists public\.compute_display_name\(text, text, text, text, text\)/);
  });
});

// ---- no client code reads last_name / full_name of other people from the API (Elon decision 5) ----
describe('no last names from the API (client)', () => {
  const files = walk('.').filter((f) => !f.startsWith('supabase') && !f.startsWith('tests'));
  const selectsOf = (src: string): string[] => [...src.matchAll(/\.select\(\s*(['"`])([\s\S]*?)\1/g)].map((m) => m[2]);

  // team_members has its own full_name column (a name the company typed for an invitee); documented exception in plan-last-name-privacy.md.
  const TEAM_TABLE_READERS = ['contexts/AuthContext.tsx'];

  it('no .select(...) string names full_name or last_name, except the team_members table read', () => {
    const offenders: string[] = [];
    for (const f of files) {
      const src = read(f);
      for (const sel of selectsOf(src)) {
        if (/\b(full_name|last_name)\b/.test(sel) && !TEAM_TABLE_READERS.includes(f)) offenders.push(`${f}: ${sel.replace(/\s+/g, ' ').slice(0, 80)}`);
      }
    }
    expect(offenders).toEqual([]);
  });
  it('no filter or ordering names those columns', () => {
    const offenders = files.filter((f) => /\.(or|ilike|eq|order|in)\(\s*[`'"][^`'"]*\b(full_name|last_name)\b/.test(read(f)));
    expect(offenders).toEqual([]);
  });
  it('the public column lists and select strings do not contain them', async () => {
    const mod = await import('../lib/publicColumns');
    expect(mod.USER_PUBLIC_SELECT).not.toMatch(/\b(full_name|last_name)\b/);
    expect(mod.USER_WITH_PROFILE_PUBLIC_SELECT).not.toMatch(/\b(full_name|last_name)\b/);
  });
  it('the group-join name that other members see is "First L." (also enforced in SQL draft 25)', () => {
    const src = read('screens/renter/GroupInviteAcceptScreen.tsx');
    expect(src).toContain('joinLiveGroupByCode(user.id, inviteCode)');
    expect(src).not.toMatch(/\bfull_name\b|\blast_name\b/);
  });
  it('the former profiles-table name reads (columns that never existed there) now read users display names', () => {
    for (const f of ['screens/renter/PiGroupInviteScreen.tsx', 'screens/renter/PiReplacementVoteScreen.tsx', 'screens/host/PiClaimedGroupDetailScreen.tsx']) {
      const src = read(f);
      expect(src).not.toMatch(/\.from\('profiles'\)\s*\.select\('[^']*full_name/);
      expect(src).toContain('displayNameOf');
    }
  });
  it('own name reads go through the RPC (a column select of your own full_name is denied after draft 24)', () => {
    expect(read('screens/web/WebHostOnboardingScreen.tsx')).toContain('fetchMyUserRow()');
  });
});

// ---- staff names only through the gated RPC ----
const rpcCalls: any[] = [];
let rpcImpl: (fn: string, args: any) => Promise<any> = async () => ({ data: [], error: null });
vi.mock('../lib/supabase', () => ({
  supabase: {
    rpc: (fn: string, args: any) => { rpcCalls.push({ fn, args }); return rpcImpl(fn, args); },
    from: () => { throw new Error('direct table read'); },
  },
  isSupabaseConfigured: true,
}));

describe('staff-only names (admin_user_names, draft 23)', () => {
  beforeEach(() => { rpcCalls.length = 0; rpcImpl = async () => ({ data: [], error: null }); });
  it('fetchAdminNames calls the RPC in chunks of 200 and keys the result by id', async () => {
    const { fetchAdminNames } = await import('../services/adminNames');
    rpcImpl = async (_fn, args) => ({ data: args.p_ids.map((id: string) => ({ id, full_name: `N ${id}`, email: null, avatar_url: null })), error: null });
    const ids = Array.from({ length: 450 }, (_, i) => `u${i}`);
    const out = await fetchAdminNames([...ids, null, undefined, 'u0']);
    expect(rpcCalls.map((c) => c.fn)).toEqual(['admin_user_names', 'admin_user_names', 'admin_user_names']);
    expect(rpcCalls.map((c) => c.args.p_ids.length)).toEqual([200, 200, 50]);
    expect(Object.keys(out)).toHaveLength(450);
    expect(out.u7.full_name).toBe('N u7');
  });
  it('a denied call (normal user) returns {} and never throws', async () => {
    const { fetchAdminNames } = await import('../services/adminNames');
    rpcImpl = async () => ({ data: null, error: { message: 'forbidden' } });
    expect(await fetchAdminNames(['a'])).toEqual({});
    expect(await fetchAdminNames([])).toEqual({});
    expect(rpcCalls).toHaveLength(1);
  });
  it('admin screens read people through the RPCs, not the users table', () => {
    for (const f of ['services/adminService.ts', 'services/moderationService.ts', 'services/supportChatService.ts', 'services/affiliateService.ts']) {
      expect(read(f)).toContain('fetchAdminNames');
    }
    expect(read('services/adminService.ts')).toContain("rpc('admin_search_users'");
  });
});

// ---- Edge Functions: no last name goes out (Elon decisions 3 and 5) ----
describe('Edge Functions send "First L." / first names only', () => {
  const TEN = ['pi-auto-notify', 'pi-auto-assemble', 'pi-auto-expire', 'pi-host-matchmaker', 'agent-pair-group', 'company-pair-group', 'generate-group-suggestions', 'send-push-notification', 'send-group-invite', 'send-team-invite'];
  it.each(TEN)('%s imports the shared name helper and reads no full_name/last_name column', (fn) => {
    const src = read(`supabase/functions/${fn}/index.ts`);
    expect(src).toContain('_shared/displayName.ts');
    expect(src).not.toMatch(/\.select\([^)]*\b(full_name|last_name)\b/);
    expect(src).not.toMatch(/\b(u|r|sender|inviterRow|companyUser|userMap\.get\([^)]*\))\??\.(full_name|last_name)\b/);
  });
  it('the outside-the-app invite emails use displayNameOf for the inviter', () => {
    expect(read('supabase/functions/send-group-invite/index.ts')).toMatch(/inviterName = displayNameOf\(inviterRow/);
    expect(read('supabase/functions/send-team-invite/index.ts')).toMatch(/inviterName = displayNameOf\(companyUser/);
    expect(read('supabase/functions/send-group-invite/index.ts')).not.toMatch(/user_metadata\?\.full_name/);
  });
  it('the AI group endpoints return display_name, not a full name, to the browser', () => {
    const src = read('supabase/functions/company-pair-group/index.ts');
    expect(src).toMatch(/display_name: displayNameOf\(u, 'Renter'\)/);
    expect(src).not.toMatch(/full_name: u\.full_name/);
  });
  it('mirrors of the changed functions match the live source', () => {
    for (const f of ['agent-pair-group', 'company-pair-group', 'pi-auto-assemble', 'send-group-invite', 'send-push-notification', 'send-team-invite'])
      expect(read(`supabase/drafts/fixes/functions/${f}/index.ts`), f).toBe(read(`supabase/functions/${f}/index.ts`));
    expect(read('supabase/drafts/fixes/functions/_shared/displayName.ts')).toBe(read('supabase/functions/_shared/displayName.ts'));
  });
});

// ---- SQL packages 21-25 exist with rollbacks and always-aborting tests ----
describe('draft packages 21-28 (last-name privacy)', () => {
  const f = 'supabase/drafts/fixes/';
  const PKG = ['21_display_name_business', '22_slugs_and_host_names', '23_admin_user_names_rpc', '24_revoke_last_name_full_name_C', '25_member_name_columns', '26_min_app_version', '27_storage_stage1_chat_private', '28_storage_stage2_profile_photos_private'];
  for (const base of PKG) {
    it(`${base}: draft, rollback and always-aborting test`, () => {
      expect(fs.existsSync(path.join(root, f + base + '.sql'))).toBe(true);
      expect(fs.existsSync(path.join(root, f + base + '.rollback.sql'))).toBe(true);
      const t = read(f + base + '.test_always_aborts.sql');
      expect(t).toMatch(/raise exception 'RESULT%'/);
      expect(t).not.toMatch(/^\s*commit\s*;/im);
    });
  }
  it('migration C is only a column revoke from authenticated and says it must not be applied early', () => {
    const c = read(f + '24_revoke_last_name_full_name_C.sql');
    expect(c).toMatch(/DO NOT APPLY/);
    const stmts = c.split('\n').filter((l) => /^\s*(revoke|grant|alter|drop|create|update|delete|insert)\b/i.test(l));
    expect(stmts.every((l) => /^revoke select \(last_name, full_name\) on public\.users from (authenticated, anon|public);$/.test(l.trim()))).toBe(true);
    expect(read(f + '24_revoke_last_name_full_name_C.rollback.sql')).toMatch(/grant select \(last_name, full_name\) on public\.users to authenticated/);
  });
  it('slug draft: random suffix, backup table, no direct client writes to profile_slug', () => {
    const s = read(f + '22_slugs_and_host_names.sql');
    expect(s).toMatch(/gen_random_uuid\(\)::text, '-', ''\), 1, 8/);
    expect(s).toMatch(/profile_slug_backup/);
    expect(s).toMatch(/revoke insert \(profile_slug\), update \(profile_slug\) on public\.users from authenticated/);
  });
});
