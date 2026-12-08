import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { calls, supabase } from './mocks/supabase';
import * as gs from '../services/groupService';

const root = path.resolve(__dirname, '..');
const code = (p: string) => fs.readFileSync(path.join(root, p), 'utf8').replace(/^\s*\/\/.*$/gm, '');
const rpcCalls = () => calls.filter((c) => c.rpc);

describe('groups e2e client patch: service calls go through RPCs', () => {
  beforeEach(() => { calls.length = 0; });

  it('C-1 sendGroupInvite calls invite_to_group and writes no group_invites row', async () => {
    await gs.sendGroupInvite('ua', 'g1', 'ub');
    expect(rpcCalls()).toContainEqual({ rpc: 'invite_to_group', args: { p_group_id: 'g1', p_invitee_id: 'ub' } });
    expect(calls.some((c) => c.table === 'group_invites' && c.op === 'insert')).toBe(false);
  });

  it('C-2 accept/decline inquiry call respond_to_inquiry (no direct groups/members writes)', async () => {
    await gs.acceptInquiry('g1', 'host');
    await gs.declineInquiry('g2', 'host');
    expect(rpcCalls()).toContainEqual({ rpc: 'respond_to_inquiry', args: { p_group_id: 'g1', p_accept: true } });
    expect(rpcCalls()).toContainEqual({ rpc: 'respond_to_inquiry', args: { p_group_id: 'g2', p_accept: false } });
    expect(calls.some((c) => (c.table === 'groups' || c.table === 'group_members') && ['update', 'insert', 'delete'].includes(c.op))).toBe(false);
  });

  it('B-3 getDiscoverableGroupsForListing uses list_listing_groups and keeps only open groups', async () => {
    const orig = supabase.rpc;
    supabase.rpc = (fn: string, args?: any) => {
      calls.push({ rpc: fn, args });
      return Promise.resolve({ data: [
        { id: 'a', name: 'Open', member_count: 2, max_members: 4, is_discoverable: true, is_member: false },
        { id: 'b', name: 'Mine', member_count: 1, max_members: 3, is_discoverable: false, is_member: true },
      ], error: null });
    };
    try {
      const r = await gs.getDiscoverableGroupsForListing('L1');
      expect(r).toEqual([{ id: 'a', name: 'Open', memberCount: 2 }]);
      expect(rpcCalls()).toContainEqual({ rpc: 'list_listing_groups', args: { p_listing_id: 'L1' } });
      expect(calls.some((c) => c.table === 'groups')).toBe(false);
    } finally { supabase.rpc = orig; }
  });

  it('B-3 listListingGroups falls back to the old read while the RPC is not deployed', async () => {
    const orig = supabase.rpc;
    supabase.rpc = (fn: string, args?: any) => { calls.push({ rpc: fn, args }); return Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }); };
    try {
      await gs.listListingGroups('L1');
      expect(calls.some((c) => c.table === 'groups' && c.op === 'select')).toBe(true);
    } finally { supabase.rpc = orig; }
  });

  it('B-3 getOpenGroupPublic maps the preview without member ids or description', async () => {
    const orig = supabase.rpc;
    supabase.rpc = (fn: string, args?: any) => { calls.push({ rpc: fn, args }); return Promise.resolve({ data: { id: 'g', name: 'Open', city: 'NYC', member_count: 2, max_members: 4, budget_min: 1200, is_member: false }, error: null }); };
    try {
      const p = await gs.getOpenGroupPublic('g');
      expect(p).toMatchObject({ id: 'g', name: 'Open', memberCount: 2, memberLimit: 4, minBudget: 1200, targetNeighborhood: 'NYC', isPreview: true, members: [], description: '' });
      expect(rpcCalls()).toContainEqual({ rpc: 'get_open_group_public', args: { p_group_id: 'g' } });
    } finally { supabase.rpc = orig; }
  });

  it('isMissingRpc recognises PostgREST and Postgres "function missing" errors only', () => {
    expect(gs.isMissingRpc({ code: 'PGRST202' })).toBe(true);
    expect(gs.isMissingRpc({ code: '42883' })).toBe(true);
    expect(gs.isMissingRpc({ code: '42501', message: 'permission denied' })).toBe(false);
  });
});

describe('groups e2e client patch: screens', () => {
  it('B-3 getGroupDetails falls back to the public preview for non-members', () => {
    const s = code('services/groupService.ts');
    const fn = s.slice(s.indexOf('export async function getGroupDetails'), s.indexOf('export async function getOpenGroupPublic'));
    expect(fn).toContain('await getOpenGroupPublic(groupId)');
    expect(fn).toContain('isPreview: false');
  });
  it('B-3 web group info renders a preview with Join and no member list', () => {
    const s = code('screens/web/WebGroupInfoScreen.tsx');
    expect(s).toContain('if (details.isPreview)');
    const pv = s.slice(s.indexOf('if (details.isPreview)'), s.indexOf('const memberCount = details.memberCount'));
    expect(pv).toContain('joinGroup(user.id, groupId)');
    expect(pv).not.toContain('details.members');
    expect(pv).not.toContain('details.description');
  });
  it('B-3 web listing groups reads through listListingGroups, not the groups table', () => {
    const s = code('screens/web/WebListingGroupsScreen.tsx');
    expect(s).toContain('listListingGroups(listingId)');
    expect(s).not.toContain("from('groups')");
    expect(s).not.toContain("from('group_members')");
  });
  it('C-3 GroupsScreen removes members on the server and has no local leave fallback', () => {
    const s = code('screens/renter/GroupsScreen.tsx');
    expect(s).toContain('removeMemberSupabase(user!.id, groupId, memberId)');
    expect(s).not.toContain('StorageService.removeMemberFromGroup(');
    expect(s).not.toContain('StorageService.leaveGroup(group.id, user.id)');
  });
  it('C-4 AI group screens create and invite through RPCs only', () => {
    const card = code('components/AIGroupSuggestionCard.tsx');
    expect(card).not.toMatch(/from\('group_invites'\)\.insert/);
    expect(card).toContain("rpc('invite_to_group'");
    const inv = code('screens/shared/AIGroupInviteScreen.tsx');
    expect(inv).toContain("rpc('respond_to_group_invite', { p_invite_id: inviteRow.id, p_accept: true })");
    expect(inv).toContain("rpc('respond_to_group_invite', { p_invite_id: inviteRow.id, p_accept: false })");
    expect(inv).not.toMatch(/from\('group_members'\)\.(upsert|insert)/);
    expect(inv).not.toContain('invited_user_id');
    expect(code('components/AIGroupSuggestionCard.tsx')).not.toMatch(/from\('notifications'\)\.insert/);
    expect(code('components/AIGroupSuggestionCard.tsx')).toContain("rpc('create_group'");
    expect(code('components/AIGroupSuggestionCard.tsx')).not.toMatch(/from\('groups'\)\s*\.insert/);
  });
});
