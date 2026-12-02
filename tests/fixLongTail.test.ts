import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('map fallback', () => {
  const src = read('components/web/WebGoogleMap.tsx');
  it('shows a message instead of a blank box without a key, on load failure and on key rejection', () => {
    expect(src).toContain('setUnavailable(true)');
    expect(src).toContain('gm_authFailure');
    expect(src).toContain('The map is not available right now');
  });
});

describe('group join + host reassignment go through RPCs', () => {
  const join_ = read('services/groupJoinService.ts');
  const listing = read('services/listingService.ts');
  it('no client inserts into group_members for approve or reassign', () => {
    const a = join_.slice(join_.indexOf('export async function approveAgentGroupRequest'), join_.indexOf('export async function getMyAgentGroupRequests'));
    expect(a).toContain("rpc('approve_group_join_request'");
    expect(a).toContain("rpc('decline_group_join_request'");
    expect(a).not.toContain("from('group_members')");
    const r = listing.slice(listing.indexOf('export async function reassignConversation'), listing.indexOf('export async function uploadListingPhoto'));
    expect(r).toContain("rpc('reassign_group_host'");
    expect(r).not.toContain("from('group_members')");
  });
  it('draft 09 has all three functions, auth checks and a rollback', () => {
    const sql = read('supabase/drafts/fixes/09_group_join_and_host_rpcs.sql');
    for (const f of ['approve_group_join_request', 'decline_group_join_request', 'reassign_group_host']) expect(sql).toContain(`function public.${f}`);
    expect(sql).toMatch(/revoke all on function public\.approve_group_join_request/);
    expect(sql).toContain("errcode = '42501'");
    expect(read('supabase/drafts/fixes/09_group_join_and_host_rpcs.rollback.sql')).toContain('drop function');
  });
});

describe('report moderation queue on the web admin console', () => {
  it('has a Reports tab backed by audited admin RPCs', () => {
    expect(read('screens/web/admin/WebAdminConsoleScreen.tsx')).toContain("['reports', 'Reports']");
    expect(read('services/adminConsoleService.ts')).toContain("'admin_list_reports'");
    expect(read('services/adminConsoleService.ts')).toContain("'admin_resolve_report'");
    const sql = read('supabase/drafts/fixes/08_admin_reports_queue.sql');
    expect(sql).toContain('_admin_gate(true)');
    expect(sql).toContain("_admin_audit('report.'");
    expect(sql).toMatch(/revoke all on function public\.admin_list_reports/);
    expect(read('screens/web/admin/AdminReportsTab.tsx')).toContain('Note (required to resolve or dismiss)');
  });
});

describe('Sentry privacy', () => {
  it('screenshots and view hierarchy stay off', () => {
    const s = read('lib/sentry.ts');
    expect(s).toMatch(/attachScreenshot: false/);
    expect(s).toMatch(/attachViewHierarchy: false/);
    expect(s).toContain('...SENTRY_PRIVACY_OPTIONS');
  });
});
