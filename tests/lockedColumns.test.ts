import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { LOCKED_USER_COLUMNS, LOCKED_PROFILE_COLUMNS, stripLockedUserColumns } from '../lib/lockedColumns';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    if (['node_modules', '.git', 'dist', 'tests', 'supabase', '.expo'].includes(e.name)) continue;
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) walk(rel, out);
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(rel);
  }
  return out;
}

describe('locked trust/billing columns', () => {
  const sql = read('supabase/migrations/20261202020000_lock_trust_billing_columns.sql');

  it('the TypeScript list matches the migration list exactly', () => {
    const users = /v_users_locked text\[\] := array\[([\s\S]*?)\];/.exec(sql)![1].match(/'([a-z_]+)'/g)!.map((s) => s.replace(/'/g, ''));
    expect([...users].sort()).toEqual([...LOCKED_USER_COLUMNS].sort());
    const profiles = /v_profiles_locked text\[\] := array\[([\s\S]*?)\];/.exec(sql)![1].match(/'([a-z_]+)'/g)!.map((s) => s.replace(/'/g, ''));
    expect([...profiles].sort()).toEqual([...LOCKED_PROFILE_COLUMNS].sort());
  });

  it('migration removes table-level write grants and dangerous privileges', () => {
    expect(sql).toMatch(/revoke insert, update, truncate, references, trigger, maintain on public\.users from anon, authenticated/);
    expect(sql).toMatch(/revoke insert, update, truncate, references, trigger, maintain on public\.profiles from anon, authenticated/);
    expect(sql).toMatch(/grant insert \(%1\$s\), update \(%1\$s\) on public\.users to authenticated/);
  });

  it('every SECURITY DEFINER function pins search_path and is not callable by anon', () => {
    const defs = sql.match(/create or replace function public\.[a-z_]+\([\s\S]*?\$\$;/g)!;
    expect(defs.length).toBeGreaterThanOrEqual(13);
    for (const d of defs) {
      if (/security definer/.test(d)) expect(d).toMatch(/set search_path = ''/);
    }
    expect(sql).toMatch(/revoke all on function %s from public, anon/);
  });

  it('signup trigger only trusts renter/host from metadata', () => {
    expect(sql).toMatch(/in \('renter', 'host', 'agent', 'company'\)|in \('renter', 'host'\)/);
    const fix = read('supabase/migrations/20261202020200_signup_role_whitelist_matches_check.sql');
    expect(fix).toMatch(/in \('renter', 'host'\)/);
  });

  it('stripLockedUserColumns drops locked keys and keeps public ones', () => {
    const out = stripLockedUserColumns({ bio: 'x', role: 'admin', premium_until: 'x', referral_credits: 9, city: 'NY' });
    expect(out).toEqual({ bio: 'x', city: 'NY' });
  });

  it('no client code writes a locked column to public.users with a literal payload', () => {
    const offenders: string[] = [];
    for (const f of walk('.')) {
      const src = fs.readFileSync(path.join(root, f), 'utf8');
      const re = /from\(\s*['"]users['"]\s*\)\s*\.(update|insert|upsert)\(/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(src))) {
        let depth = 1; let i = m.index + m[0].length;
        while (i < src.length && depth > 0) { depth += src[i] === '(' ? 1 : src[i] === ')' ? -1 : 0; i++; }
        const arg = src.slice(m.index + m[0].length, i - 1);
        for (const col of LOCKED_USER_COLUMNS) {
          if (new RegExp(`(^|[\\s{,])${col}\\s*:`).test(arg)) offenders.push(`${f}: ${col}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('client writes of derived/locked values go through RPCs', () => {
    expect(read('services/adminService.ts')).toContain("rpc('admin_set_user_status'");
    expect(read('services/adminService.ts')).toContain("rpc('admin_set_user_premium'");
    expect(read('services/moderationService.ts')).toContain("rpc('admin_restrict_user'");
    expect(read('services/reviewService.ts')).toContain("rpc('recompute_user_ratings'");
    expect(read('services/referralService.ts')).toContain("rpc('claim_referral'");
    expect(read('services/referralService.ts')).toContain("rpc('advance_my_referral'");
    expect(read('services/referralService.ts')).toContain("rpc('spend_my_referral_credits'");
    expect(read('services/subscriptionService.ts')).toContain("rpc('set_my_agent_plan'");
    expect(read('services/accountSetupService.ts')).toContain("rpc('set_my_host_setup'");
    const auth = read('contexts/AuthContext.tsx');
    expect(auth).toContain('stripLockedUserColumns(supabaseFields)');
    expect(auth).not.toMatch(/supabaseFields\.(role|host_type|host_type_locked_at|license_verified|license_verified_at|license_verification_status|verification)\s*=/);
  });
});
