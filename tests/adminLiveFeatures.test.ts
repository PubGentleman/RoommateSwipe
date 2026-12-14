import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const sql = read('supabase/drafts/fixes/150_admin_live_features_readonly.sql');
const rollback = read('supabase/drafts/fixes/150_admin_live_features_readonly.rollback.sql');

describe('draft 150: read-only admin views for live features', () => {
  const fns = [...sql.matchAll(/create or replace function public\.(admin_list_(?:addon_purchases|groups|host_invites))\(([\s\S]*?)\) returns jsonb[\s\S]*?as \$\$([\s\S]*?)\nend \$\$;/g)];

  it('defines the three new read-only functions', () => {
    expect(fns.map((f) => f[1]).sort()).toEqual(['admin_list_addon_purchases', 'admin_list_groups', 'admin_list_host_invites']);
  });
  it('each gates on the admin role before touching a table, and audits the read', () => {
    for (const [, name, , body] of fns) {
      expect(body, name).toContain('perform public._admin_gate(false);');
      expect(body.indexOf('_admin_gate'), name).toBeLessThan(body.search(/\bfrom\s+public\./));
      expect(body, name).toContain('_admin_audit(');
    }
  });
  it('is read-only: no insert/update/delete/truncate in the new functions', () => {
    for (const [, name, , body] of fns) expect(body, name).not.toMatch(/\b(insert\s+into|update\s+public|delete\s+from|truncate)\b/i);
  });
  it('never reads commute data or street addresses', () => {
    const code = sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
    expect(code).not.toMatch(/commute/i);
    expect(code).not.toMatch(/listing_address|\bl\.address|\bg\.address|dest_lat|dest_lng/i);
  });
  it('is closed to anon and granted to authenticated only', () => {
    expect(sql).toMatch(/revoke all on function %s from public, anon/);
    expect(sql).toMatch(/grant execute on function %s to authenticated/);
  });
  it('has a rollback that drops exactly the three functions', () => {
    for (const n of ['admin_list_addon_purchases', 'admin_list_groups', 'admin_list_host_invites']) expect(rollback).toContain(`drop function if exists public.${n}`);
    expect(rollback).not.toMatch(/drop table|delete from/i);
  });
  it('the console has the new tab and the client only calls admin_* RPCs', () => {
    expect(read('screens/web/admin/WebAdminConsoleScreen.tsx')).toContain("'Passes, groups & invites'");
    const svc = read('services/adminConsoleService.ts');
    for (const n of ['admin_list_addon_purchases', 'admin_list_groups', 'admin_list_host_invites']) expect(svc).toContain(`'${n}'`);
    expect(svc).not.toMatch(/\.from\(/);
  });
  it('the new tab has no write actions', () => {
    const tab = read('screens/web/admin/AdminLiveFeaturesTab.tsx');
    expect(tab).not.toMatch(/useAdminCtx|write\(|restrict|restore|resolve/i);
  });
});
