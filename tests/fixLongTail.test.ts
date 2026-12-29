import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('map fallback', () => {
  const src = read('components/web/WebGoogleMap.tsx');
  it('falls back to a free OpenStreetMap map without a key, on load failure and on key rejection (Dec 7 2026 maps task)', () => {
    expect(src).toContain('startOsmFallback');
    expect(src).toContain('gm_authFailure');
    // CTO-221: the OpenStreetMap fallback URL now lives in utils/mapTiles (OSM_TILE_URL), used when Mapbox is unavailable.
    expect(src).toContain('OSM_TILE_URL');
    expect(read('utils/mapTiles.ts')).toContain('tile.openstreetmap.org');
    // Only if the OpenStreetMap fallback itself cannot load does the old message appear.
    expect(src).toContain("setEngine('none')");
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
    expect(read('screens/web/admin/WebAdminConsoleScreen.tsx')).toContain("['moderation', 'Moderation']");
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

describe('drafts 10-12 and their functions', () => {
  const d = (p: string) => read(`supabase/drafts/fixes/${p}`);
  it('every numbered draft has a rollback', () => {
    for (const n of ['10_purge_deleted_accounts', '11_cron_jobs', '12_linter_fixes']) {
      expect(d(`${n}.sql`).length).toBeGreaterThan(200);
      expect(d(`${n}.rollback.sql`).length).toBeGreaterThan(40);
    }
  });
  it('purge is dry-run by default and needs two switches', () => {
    const f = d('functions/purge-deleted-accounts/index.ts');
    expect(f).toContain('PURGE_ENABLED');
    expect(f).toMatch(/dryRun/);
  });
  it('push trigger only forwards match notifications and never blocks the insert', () => {
    const s = d('11_cron_jobs.sql');
    expect(s).toContain("new.type = 'match'");
    expect(s).toContain('exception when others');
    expect(s).toContain("'pushOnly', true");
    expect(read('supabase/functions/send-push-notification/index.ts')).toContain('payload.pushOnly === true');
  });
  it('conversations view stops bypassing RLS and anon loses access', () => {
    const s = d('12_linter_fixes.sql');
    expect(s).toContain('security_invoker = true');
    expect(s).toContain('revoke all on public.conversations from anon');
  });
  it('no draft prints or hardcodes a secret', () => {
    for (const p of ['11_cron_jobs.sql', 'functions/staff-alert/index.ts', 'functions/saved-search-alerts/index.ts', 'functions/purge-deleted-accounts/index.ts']) {
      expect(d(p)).not.toMatch(/eyJ[A-Za-z0-9_-]{20,}|sk_live_|re_[A-Za-z0-9]{20,}/);
    }
  });
});
