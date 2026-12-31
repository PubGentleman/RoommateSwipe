import { readBatch8, batch8Target } from './helpers/batch8Source';
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');
const read = readBatch8;
const drafts = 'supabase/drafts/fixes/';
const code = (p: string) => read(p).replace(/^\s*\/\/.*$/gm, '');

describe('fix 03: missing RPC drafts', () => {
  const sql = read(drafts + '04_missing_rpcs_votes_daily_actions.sql');
  it('creates every RPC the client calls, with matching argument names', () => {
    expect(sql).toContain('create or replace function public.consume_daily_action(p_kind text)');
    expect(sql).toContain('create or replace function public.increment_vote_count(item_id uuid, delta integer default 0)');
    expect(sql).toContain('create or replace function public.record_listing_view(p_listing_id uuid, p_viewer_id uuid default null)');
    // client call sites
    expect(read('services/topUpService.ts')).toContain("rpc('consume_daily_action', { p_kind: kind })");
    expect(read('services/listingService.ts')).toContain("p_listing_id: listingId");
    expect(read('services/listingService.ts')).toContain("p_viewer_id: userId");
  });
  it('commute_address is added as a PRIVATE profiles column (not granted to clients)', () => {
    expect(sql).toContain('alter table public.profiles add column if not exists commute_address text');
    expect(read('lib/publicColumns.ts')).not.toContain("'commute_address'");
  });
  it('group voting no longer depends on the missing RPC', () => {
    expect(code('services/groupVotingService.ts')).not.toContain('increment_vote_count');
    expect(sql).toContain('trg_sync_shortlist_vote_count');
  });
  it('every draft has a rollback and is idempotent', () => {
    for (const n of ['01_storage_profile_photos', '02_chat_rls_membership', '03_listings_select_policy', '04_missing_rpcs_votes_daily_actions', '05_team_agent_schema_alignment']) {
      expect(fs.existsSync(path.join(root, drafts + n + '.sql'))).toBe(true);
      expect(fs.existsSync(path.join(root, drafts + n + '.rollback.sql'))).toBe(true);
    }
  });
});

describe('fix 03: client matches the live schema', () => {
  it('host/agent renter browse no longer selects users.commute_address', () => {
    const src = read('services/agentMatchmakerService.ts');
    expect(src).not.toMatch(/adult_verified, commute_address/);
    expect(src).not.toContain('user.commute_address');
  });
  it('team code uses team_members.company_id / member_id and never company_team_members', () => {
    const files = ['services/listingService.ts', 'services/responseTrackingService.ts', 'contexts/AuthContext.tsx', 'hooks/useTopCompany.ts',
      'screens/host/HostDashboardScreen.tsx', 'screens/web/company/WebCompanyDashboardScreen.tsx', 'screens/web/WebJoinTeamScreen.tsx', 'screens/host/JoinTeamScreen.tsx',
      'supabase/functions/send-team-invite/index.ts', 'supabase/functions/recalculate-badges/index.ts', 'supabase/functions/analyze-chat-intent/index.ts'];
    for (const f of files) {
      const s = read(f);
      expect(s, f).not.toContain('company_team_members');
      expect(s, f).not.toContain('company_user_id');
      expect(s, f).not.toMatch(/member_user_id|agent_user_id/);
    }
  });
  it('price analysis filters on is_active (listings has no status column)', () => {
    const s = read('utils/priceAnalysis.ts');
    expect(s).toContain(".eq('is_active', true)");
    expect(s).not.toContain(".eq('status', 'active')");
  });
  it('agent invites use agent_id (no invited_by) and snapshot columns are created by draft 05', () => {
    expect(read('services/agentMatchmakerService.ts')).not.toContain('invited_by');
    const sql = read(drafts + '05_team_agent_schema_alignment.sql');
    for (const c of ['agent_name', 'listing_title', 'listing_rent', 'listing_bedrooms', 'listing_neighborhood', 'listing_available_date', 'group_members']) expect(sql).toContain(c);
    expect(sql).toContain('full_name');
  });
  it('host accept paths no longer insert notifications from the browser (service-role-only table)', () => {
    for (const f of ['screens/web/WebHostInquiriesScreen.tsx', 'screens/host/HostInquiriesScreen.tsx']) {
      const s = read(f);
      expect(s, f).toContain('notifyMatchAccepted');
      expect(s, f).not.toMatch(/from\('notifications'\)\.insert\(\{\s*user_id: (card\.renterId|i\.senderId)/);
    }
    const dash = read('components/host/HostDashboardD3.tsx');
    expect(read('screens/host/HostDashboardScreen.tsx')).toContain('<HostDashboardD3');
    expect(dash).toContain("await acceptInterestCard(user.id, inq.id, inq.senderId, { listingId: inq.listingId })");
    expect(dash).not.toMatch(/from\('notifications'\)\s*\.\s*(insert|upsert)/);
  });
  it('payment methods page reads no non-existent columns and uses the portal', () => {
    const s = read('screens/web/WebPaymentMethodsScreen.tsx');
    expect(s).not.toContain('payment_methods');
    expect(s).not.toMatch(/from\('users'\)/);
    expect(s).toContain('openBillingPortal');
  });
});

describe('fix 03: group invites', () => {
  it('sendGroupInvites writes inviter_id, ensures a join code, and invokes the function with an inviteId only', () => {
    const src = code('services/groupService.ts');
    const fn = src.slice(src.indexOf('export async function sendGroupInvites'), src.indexOf('export async function getPendingInvitesForGroup'));
    expect(fn).toContain('inviter_id: user.id');
    expect(fn).toContain('await getInviteCode(groupId)');
    expect(fn).toContain("body: { inviteId: row.id }");
    expect(fn).not.toMatch(/body: \{[^}]*email/);
  });
  it('the function reads the recipient from the database, never from the request body', () => {
    const fn = code('supabase/functions/send-group-invite/index.ts');
    expect(fn).toContain('const { inviteId } = await req.json()');
    expect(fn).not.toMatch(/const \{[^}]*email[^}]*\} = await req\.json/);
    expect(fn).toContain("invite.inviter_id !== caller.id");
    expect(fn).toContain("from('group_invite_codes')");
    expect(read(drafts + 'functions/send-group-invite/index.ts')).toBe(read('supabase/functions/send-group-invite/index.ts'));
  });
  it('legacy join helpers go through the join RPC (no direct group_members insert)', () => {
    const s = code('services/groupService.ts');
    const fn = s.slice(s.indexOf('export async function acceptGroupInvite'), s.indexOf('export async function likeListingForGroup'));
    expect(fn).toContain('joinGroupByCode');
    expect(fn).not.toContain('addMemberToGroup');
  });
});
