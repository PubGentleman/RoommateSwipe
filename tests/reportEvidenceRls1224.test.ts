import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const fwd = read('supabase/migrations/20261224230000_tighten_report_evidence_storage_rls.sql');
const rb = read('supabase/migrations/rollbacks/20261224230000_tighten_report_evidence_storage_rls.rollback.sql');
const code = fwd.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');

describe('report-evidence storage RLS tightening (20261224230000)', () => {
  it('uses SECURITY DEFINER private.has_admin_role instead of raw admin_users query', () => {
    expect(code).toContain('create or replace function private.has_admin_role');
    expect(code).toContain("security definer set search_path = ''");
    expect(code).toContain('revoke all on function private.has_admin_role(uuid, text[]) from public, anon;');
    expect(code).toContain('grant execute on function private.has_admin_role(uuid, text[]) to authenticated;');
  });

  it('restricts SELECT to super_admin/moderator + uploader own folder (excludes support and read_only)', () => {
    expect(code).toContain("private.has_admin_role((select auth.uid()), array['super_admin', 'moderator'])");
    expect(code).toContain('(storage.foldername(name))[1] = (select auth.uid())::text');
    expect(code).not.toMatch(/array\['super_admin',\s*'moderator',\s*'support'/);
    expect(code).not.toMatch(/'read_only'/);
  });

  it('keeps reporter owner INSERT policy intact and drops legacy 086 names', () => {
    expect(code).toContain('drop policy if exists "Admins can view report evidence" on storage.objects;');
    expect(code).toContain('create policy "report_evidence_owner_insert" on storage.objects');
    expect(code).toContain('for insert to authenticated');
    expect(read('services/moderationService.ts')).toContain(".from('report-evidence')");
  });

  it('does not touch listing-photos or re-open wide-open 086 SELECT in rollback', () => {
    expect(code).not.toMatch(/listing-photos/i);
    expect(rb).toContain('private.is_staff((select auth.uid()))');
    const rbCode = rb.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
    expect(rbCode).not.toMatch(/using\s*\(\s*bucket_id\s*=\s*'report-evidence'\s*\)/i);
  });
});
