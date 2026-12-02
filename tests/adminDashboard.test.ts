import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { classifyAdminError, adminErrorMessage, canAdminWrite, csvFileName, AdminError } from '../lib/adminErrors';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const sql1 = read('supabase/migrations/20261202030000_admin_users_audit.sql');
const sql2 = read('supabase/migrations/20261202030100_admin_rpcs.sql');

describe('admin error mapping', () => {
  it('maps the messages the database raises', () => {
    expect(classifyAdminError({ message: 'reauth_required', code: '42501' })).toBe('reauth_required');
    expect(classifyAdminError({ message: 'mfa_required' })).toBe('mfa_required');
    expect(classifyAdminError({ message: 'read_only_admin' })).toBe('read_only_admin');
    expect(classifyAdminError({ message: 'forbidden', code: '42501' })).toBe('forbidden');
    expect(classifyAdminError({ message: 'permission denied for function admin_metrics' })).toBe('forbidden');
    expect(classifyAdminError({ message: 'reason_required', code: '22023' })).toBe('reason_required');
    expect(classifyAdminError({ message: 'cannot_target_admin' })).toBe('cannot_target_admin');
    expect(classifyAdminError({ message: 'not_found', code: 'P0002' })).toBe('not_found');
    expect(classifyAdminError({ message: 'bad_kind', code: '22023' })).toBe('bad_input');
    expect(classifyAdminError(new Error('network down'))).toBe('unknown');
    expect(classifyAdminError(null)).toBe('unknown');
  });
  it('has a friendly message for every code and never echoes server text', () => {
    for (const c of ['reauth_required', 'mfa_required', 'read_only_admin', 'forbidden', 'reason_required', 'cannot_target_admin', 'not_found', 'bad_input', 'unknown'] as const) {
      expect(adminErrorMessage(c).length).toBeGreaterThan(10);
    }
    expect(new AdminError('forbidden', 'x').code).toBe('forbidden');
  });
  it('only the admin role may write', () => {
    expect(canAdminWrite('admin')).toBe(true);
    expect(canAdminWrite('read_only')).toBe(false);
    expect(canAdminWrite(null)).toBe(false);
    expect(canAdminWrite(undefined)).toBe(false);
    expect(canAdminWrite('renter')).toBe(false);
  });
  it('names CSV files by kind and date', () => {
    expect(csvFileName('contact', new Date('2026-12-02T10:00:00Z'))).toBe('rhome-contact-2026-12-02.csv');
  });
});

describe('admin migrations', () => {
  it('admin_users is keyed by auth user id, not email, with no client access', () => {
    expect(sql1).toMatch(/create table if not exists public\.admin_users \(\s*user_id\s+uuid primary key references auth\.users \(id\) on delete cascade/);
    expect(sql1).not.toMatch(/admin_users[^;]*\bemail\b/i);
    expect(sql1).toContain("role      text not null default 'read_only' check (role in ('read_only', 'admin'))");
    expect(sql1).toContain('alter table public.admin_users enable row level security;');
    expect(sql1).toContain('revoke all on public.admin_users from anon, authenticated;');
    expect(sql1).not.toMatch(/create policy/i);
    expect(sql2).not.toMatch(/create policy/i);
  });
  it('the audit log is append-only and closed to clients', () => {
    expect(sql1).toContain('revoke all on public.admin_audit_log from anon, authenticated;');
    expect(sql1).toMatch(/before update or delete on public\.admin_audit_log/);
    expect(sql1).toMatch(/before truncate on public\.admin_audit_log/);
  });
  it('no admin email or id is seeded by a migration', () => {
    expect(sql1 + sql2).not.toMatch(/etbrownjr|@gmail\.com/i);
    expect(sql1 + sql2).not.toMatch(/insert into public\.admin_users/i);
  });
  it('is_platform_admin reads admin_users (full admin only)', () => {
    expect(sql1).toMatch(/create or replace function public\.is_platform_admin[\s\S]*?from public\.admin_users a where a\.user_id = \(select auth\.uid\(\)\) and a\.role = 'admin'/);
    expect(sql1).not.toMatch(/u\.role = 'admin'/);
  });
  const fns = [...sql2.matchAll(/create or replace function public\.(admin_[a-z_]+)\(([\s\S]*?)\) returns (?:jsonb|text|void)\s+language plpgsql security definer set search_path = ''\s+as \$\$([\s\S]*?)\n(?:end \$\$|end \$\$;)/g)];
  it('finds every admin function', () => {
    expect(fns.map((m) => m[1]).sort()).toEqual([
      'admin_audit_list', 'admin_export_inbox', 'admin_list_inbox', 'admin_metrics', 'admin_restrict_user',
      'admin_search_users', 'admin_set_inbox_handled', 'admin_set_user_premium', 'admin_set_user_status', 'admin_whoami',
    ]);
  });
  it('every admin RPC (except whoami / the disabled premium stub) calls the gate first; writes use the write gate', () => {
    const writes = new Set(['admin_set_inbox_handled', 'admin_restrict_user', 'admin_set_user_status']);
    for (const m of fns) {
      const [, name, , body] = m;
      if (name === 'admin_whoami' || name === 'admin_set_user_premium') continue;
      const gate = /_admin_gate\((true|false)\)/.exec(body);
      expect(gate, name).toBeTruthy();
      expect(gate![1] === 'true', name).toBe(writes.has(name));
      // gate must come before any table access
      expect(body.indexOf('_admin_gate'), name).toBeLessThan(body.search(/\b(from|update|insert)\s+public\./));
    }
  });
  it('reads of sensitive data and every write are audited', () => {
    for (const name of ['admin_list_inbox', 'admin_set_inbox_handled', 'admin_export_inbox', 'admin_search_users', 'admin_restrict_user', 'admin_set_user_status']) {
      const m = fns.find((f) => f[1] === name)!;
      expect(m[3], name).toContain('_admin_audit(');
    }
  });
  it('premium override is disabled and not granted to any client role', () => {
    const m = fns.find((f) => f[1] === 'admin_set_user_premium')!;
    expect(m[3]).toContain('premium_override_disabled');
    expect(sql2).toContain('revoke all on function public.admin_set_user_premium(uuid, timestamptz) from public, anon, authenticated;');
  });
  it('restrict and status changes need a reason, and admins cannot be targeted', () => {
    for (const name of ['admin_restrict_user', 'admin_set_user_status']) {
      const body = fns.find((f) => f[1] === name)![3];
      expect(body).toContain("'reason_required'");
      expect(body).toContain("'cannot_target_admin'");
    }
  });
  it('all admin functions are revoked from anon and public, granted to authenticated only', () => {
    expect(sql2).toMatch(/revoke all on function %s from public, anon/);
    expect(sql2).toMatch(/grant execute on function %s to authenticated/);
    for (const n of ['admin_whoami()', 'admin_metrics()', 'admin_list_inbox(text,text,text,integer,integer)', 'admin_set_inbox_handled(text,uuid,boolean)', 'admin_export_inbox(text,text,text)', 'admin_search_users(text,integer,integer)', 'admin_restrict_user(uuid,boolean,text)', 'admin_set_user_status(uuid,text,text)', 'admin_audit_list(integer,integer,text)']) {
      expect(sql2).toContain(`'public.${n}'`);
    }
    expect(sql1).toContain('revoke all on function public._admin_gate(boolean) from public, anon, authenticated;');
  });
  it('the gate enforces role, read-only, MFA and recent sign-in with stable messages', () => {
    const gate = /function public\._admin_gate[\s\S]*?end \$\$;/.exec(sql1)![0];
    for (const msg of ["'forbidden'", "'read_only_admin'", "'mfa_required'", "'reauth_required'"]) expect(gate).toContain(msg);
    expect(gate).toContain('900'); // 15 minutes
    expect(gate).toContain("'amr'");
    expect(gate).toContain("'aal2'");
    expect(gate).toContain("v_role <> 'admin'");
  });
  it('csv export defuses spreadsheet formulas and caps rows', () => {
    expect(sql1).toMatch(/_admin_csv_cell[\s\S]*\^\[=\+@/);
    expect(sql2).toContain('limit 20000');
  });
});

describe('admin web surface', () => {
  const root_ = read('navigation/RootNavigator.tsx');
  it('old unguarded admin screens are gone and every /panel route renders the guarded console', () => {
    expect(fs.existsSync(path.join(root, 'screens/web/admin/WebAdminUsersScreen.tsx'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'screens/web/admin/WebAdminDashboardScreen.tsx'))).toBe(false);
    const adminRoutes = [...root_.matchAll(/<Stack\.Screen name="(WebAdmin\w*|WebModerationQueue)" component=\{(\w+)\} \/>/g)];
    expect(adminRoutes.length).toBeGreaterThanOrEqual(18); // 9 names x 2 stacks
    for (const m of adminRoutes) expect(m[2], m[1]).toBe('WebAdminConsoleScreen');
    expect(read('App.tsx')).toContain("WebAdmin: 'admin'");
  });
  it('/diagnostic is admin-only in both stacks', () => {
    const diag = [...root_.matchAll(/name="WebDiagnostic" component=\{(\w+)\}/g)];
    expect(diag).toHaveLength(2);
    for (const d of diag) expect(d[1]).toBe('GuardedDiagnosticScreen');
    expect(root_).toContain('withAdminGuard(WebDiagnosticScreen)');
  });
  it('the console is wrapped in the gate and the gate shows a data-free 403 / sign-in screen', () => {
    expect(read('screens/web/admin/WebAdminConsoleScreen.tsx')).toMatch(/<AdminGate>/);
    const gate = read('screens/web/admin/AdminGate.tsx');
    expect(gate).toMatch(/if \(!user\) return <Denied signedIn=\{false\} \/>/);
    expect(gate).toMatch(/if \(!whoami\?\.role\) return <Denied signedIn \/>/);
    expect(gate).toContain("'noindex, nofollow'");
    // children (all data components) are only rendered after the checks above
    expect(gate.indexOf('children(ctx)')).toBeGreaterThan(gate.indexOf('<Denied signedIn />'));
  });
  it('the admin client only calls admin_* RPCs and never reads tables directly', () => {
    const svc = read('services/adminConsoleService.ts');
    expect(svc).not.toMatch(/\.from\(/);
    const rpcs = [...svc.matchAll(/call(?:<[^(]*>)?\(\s*'(\w+)'/g)].map((m) => m[1]);
    expect(rpcs.length).toBeGreaterThanOrEqual(9);
    for (const r of rpcs) expect(r).toMatch(/^admin_/);
    expect(svc).not.toContain('admin_set_user_premium');
  });
  it('write buttons are hidden for read-only admins', () => {
    expect(read('screens/web/admin/AdminInboxTab.tsx')).toMatch(/canWrite \? \(\s*<View[\s\S]*Mark (?:un)?handled/);
    expect(read('screens/web/admin/AdminUsersTab.tsx')).toContain('canWrite && !u.is_admin');
  });
  it('the Admin link (now in the Profile menu, not the sidebar) renders only for admins', () => {
    expect(read('components/WebSidebar.tsx')).not.toContain('WebAdmin');
    const menu = read('screens/web/_profileMenu.tsx');
    expect(menu).toContain('profileMenuFor(role, !!whoami?.role)');
    expect(read('utils/roleAccess.ts')).toContain("isAdmin ? [...sections, { title: 'Admin'");
  });
});
