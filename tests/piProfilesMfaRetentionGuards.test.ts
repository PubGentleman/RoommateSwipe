import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const MIGRATION = 'supabase/migrations/20261229220000_pi_user_profiles.sql';

describe('Pi profiles — Legal MFA requirement for admin Pi access (Dec 29, 2026)', () => {
  const sql = read(MIGRATION);

  it('defines _require_pi_admin_aal2 that requires auth.jwt()->>\'aal\' = \'aal2\' (missing claim fails)', () => {
    expect(sql).toMatch(/create function public\._require_pi_admin_aal2\(\)/);
    expect(sql).toContain("if coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' then");
    expect(sql).toContain("raise exception 'mfa_required'");
    expect(sql).toContain('revoke all on function public._require_pi_admin_aal2() from public, anon, authenticated;');
  });

  it('every pi_admin_* RPC calls _require_pi_admin_aal2 right after its role check', () => {
    const defs = [...sql.matchAll(/create (?:or replace )?function public\.(pi_admin_[a-z_]+)\(/g)];
    expect(defs.length).toBe(9);
    for (let i = 0; i < defs.length; i++) {
      const start = defs[i].index!;
      const end = i + 1 < defs.length ? defs[i + 1].index! : sql.length;
      const body = sql.slice(start, end);
      expect(body, defs[i][1]).toMatch(/require_admin_role\([^)]*\);\s*\n\s*perform public\._require_pi_admin_aal2\(\);/);
    }
  });

  it('pi-profile-bulk-export verifies the caller token and rejects anything other than aal2 before export work', () => {
    const fn = read('supabase/functions/pi-profile-bulk-export/index.ts');
    expect(fn).toContain('caller.auth.getUser(token)');
    expect(fn).toContain("if (aal !== 'aal2') return respond({ error: 'mfa_required' }, 403);");
    expect(fn.indexOf("aal !== 'aal2'")).toBeLessThan(fn.indexOf("rpc('pi_admin_prepare_bulk_export'"));
  });
});

describe('Pi profiles — retention periods', () => {
  const sql = read(MIGRATION);
  it('pending events 14 days, inactive profiles 180 days', () => {
    expect(sql).toContain("delete from pi_private.pi_profile_events where created_at < now() - interval '14 days';");
    expect(sql).toContain("p.updated_at < now() - interval '180 days'");
  });
  it('admin download copies: ZIP expires 5 minutes after creation, export records removed by 30 days', () => {
    expect(sql).toContain("expires_at timestamptz not null default now() + interval '5 minutes'");
    expect(sql).toContain("delete from pi_private.pi_profile_exports where created_at < now() - interval '30 days';");
    expect(read('supabase/functions/pi-profile-rollup/index.ts')).toContain("rpc('pi_profile_exports_to_clean')");
  });
  it('audit rows for Pi profile access deleted after 3 years; append-only guard otherwise unchanged', () => {
    expect(sql).toContain("and created_at < now() - interval '3 years';");
    expect(sql).toContain("coalesce(current_setting('pi_private.audit_retention', true), '') = 'on'");
    expect(read('supabase/migrations/rollbacks/20261229220000_pi_user_profiles.rollback.sql')).toContain("raise exception 'admin_audit_log is append-only'");
  });
  it('daily purge cron is scheduled', () => {
    expect(sql).toContain("'pi-profile-purge-daily'");
    expect(sql).toContain("'select public.pi_profile_purge();'");
  });
});

describe('Pi profiles — Legal backups line and no copies of pi_private outside admin ZIPs', () => {
  it('Legal source has the settled backups sentence and no [N] placeholder in the Privacy section', () => {
    const p = '/home/box/shared/roommateswipe/pi-profile-legal-copy/EDITED.md';
    if (!fs.existsSync(p)) return;
    const s = fs.readFileSync(p, 'utf8');
    expect(s).toContain("- Backups: We don't currently make backups that include Pi profiles. If we add them, they'll expire within 7 days, and we'll update this policy.");
    expect(s).not.toContain('Backups: expire within [N] days.');
  });

  it('no code path pg_dumps, CSV-exports, or copies the pi_private schema (only the admin bulk ZIP)', () => {
    const files = execSync("git ls-files", { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean)
      .filter((f) => /\.(ts|tsx|js|mjs|cjs|py|sh|sql|yml|yaml|toml)$/.test(f))
      .filter((f) => !f.startsWith('supabase/migrations/rollbacks/') && f !== 'tests/piProfilesMfaRetentionGuards.test.ts');
    const offenders: string[] = [];
    for (const f of files) {
      const s = fs.readFileSync(path.join(root, f), 'utf8');
      if (/pg_dump/.test(s) && /pi_private|pi_profile|pi_user_profile/.test(s)) offenders.push(f + ' (pg_dump)');
      if (/pg_dump[^\n]*(-n|--schema)[= ]+pi_private/.test(s)) offenders.push(f + ' (pg_dump schema)');
      if (/copy\s+pi_private\./i.test(s)) offenders.push(f + ' (COPY)');
      if (f.startsWith('supabase/functions/') && /schema\(\s*['"]pi_private['"]\s*\)/.test(s)) offenders.push(f + ' (schema pi_private)');
    }
    expect(offenders).toEqual([]);
    // pi_private is not exposed through the Data API.
    const cfg = path.join(root, 'supabase/config.toml');
    if (fs.existsSync(cfg)) expect(fs.readFileSync(cfg, 'utf8')).not.toContain('pi_private');
    // The user data export never reads Pi profile tables.
    expect(read('supabase/functions/request-data-export/index.ts')).not.toMatch(/pi_private|pi_user_profile|pi_profile_events/);
    // index.csv exists only inside the admin bulk ZIP builder.
    const csvUsers = files.filter((f) => f.startsWith('supabase/functions/') && read(f).includes('index.csv'));
    expect(csvUsers).toEqual(['supabase/functions/_shared/piProfileZip.ts']);
  });
});
