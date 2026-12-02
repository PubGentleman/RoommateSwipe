import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../utils/errorLogger', () => ({ createErrorHandler: () => () => null }));
vi.mock('../utils/dataUtils', () => ({ shouldLoadMockData: () => false }));
import fs from 'node:fs';
import path from 'node:path';
import { calls, supabase } from './mocks/supabase';
import { convertToRealGroup } from '../services/preformedGroupService';
import { getOpenGroups } from '../services/groupJoinService';

const root = path.resolve(__dirname, '..');
const code = (p: string) => fs.readFileSync(path.join(root, p), 'utf8').replace(/^\s*\/\/.*$/gm, '');
const noDirectGroupInsert = (s: string) => !/from\('groups'\)\s*\.(insert|upsert)/.test(s);
const noDirectMemberInsert = (s: string) => !/from\('group_members'\)\s*\.(insert|upsert)/.test(s);

describe('groups round 3: group creation goes through server RPCs (G-03 prerequisite)', () => {
  beforeEach(() => { calls.length = 0; });

  it('agent groups: create_agent_group, no direct groups insert', () => {
    const s = code('services/agentMatchmakerService.ts');
    const fn = s.slice(s.indexOf('export async function createAgentGroup'), s.indexOf('export async function updateAgentGroupStatus'));
    expect(fn).toContain("rpc('create_agent_group'");
    expect(fn).toContain('p_target_listing_id: group.targetListingId || null');
    expect(noDirectGroupInsert(fn)).toBe(true);
  });
  it('company listing outreach: create_listing_outreach_group, no direct groups / group_members insert', () => {
    const s = code('screens/host/CompanyListingAIScreen.tsx');
    expect(s).toContain("rpc('create_listing_outreach_group'");
    expect(s).toContain('p_member_ids: memberIds');
    expect(noDirectGroupInsert(s)).toBe(true);
    expect(noDirectMemberInsert(s)).toBe(true);
  });
  it('Pi claimed intro: start_pi_group_conversation, no direct groups / group_members insert', () => {
    const s = code('screens/host/PiClaimedGroupDetailScreen.tsx');
    expect(s).toContain("rpc('start_pi_group_conversation', { p_pi_group_id: groupId })");
    expect(noDirectGroupInsert(s)).toBe(true);
    expect(noDirectMemberInsert(s)).toBe(true);
    expect(s).toContain('await sendGroupMessage(user!.id, linkedGroupId, introMessage)');
  });
  it('preformed convert calls convert_preformed_group and returns its id', async () => {
    const orig = supabase.rpc;
    supabase.rpc = (fn: string, args?: any) => { calls.push({ rpc: fn, args }); return Promise.resolve({ data: 'new-group-id', error: null }); };
    try {
      expect(await convertToRealGroup('pf1')).toBe('new-group-id');
      expect(calls).toContainEqual({ rpc: 'convert_preformed_group', args: { p_preformed_group_id: 'pf1' } });
      expect(calls.some((c) => c.table === 'groups' || c.table === 'group_members')).toBe(false);
    } finally { supabase.rpc = orig; }
  });
  it('preformed convert returns null when the server refuses', async () => {
    const orig = supabase.rpc;
    supabase.rpc = () => Promise.resolve({ data: null, error: { code: '22023', message: 'At least 2 members need to join first.' } });
    try { expect(await convertToRealGroup('pf1')).toBeNull(); } finally { supabase.rpc = orig; }
  });
  it('no client file inserts into groups directly any more (AIGroupSuggestionCard already uses create_group)', () => {
    for (const f of ['services/agentMatchmakerService.ts', 'screens/host/CompanyListingAIScreen.tsx', 'screens/host/PiClaimedGroupDetailScreen.tsx',
      'services/preformedGroupService.ts', 'components/AIGroupSuggestionCard.tsx']) {
      expect(noDirectGroupInsert(code(f)), f).toBe(true);
    }
    expect(code('components/AIGroupSuggestionCard.tsx')).toContain("rpc('create_group'");
  });
});

describe('groups round 3: C-5', () => {
  it("agent cleanup writes 'expired' (allowed) instead of 'cancelled'", () => {
    const s = code('contexts/AuthContext.tsx');
    const fn = s.slice(s.indexOf('const cleanupAgentData'), s.indexOf('const cleanupAgentData') + 900);
    expect(fn).toContain("from('agent_group_invites').update({ status: 'expired' })");
    expect(fn).not.toContain("'cancelled'");
  });
  it('renter opting out of agent offers declines pending invites through respond_to_invite', () => {
    const s = code('screens/shared/PrivacySecurityScreen.tsx');
    expect(s).toContain("rpc('respond_to_invite', { p_invite_id: inv.id, p_status: 'declined' })");
    expect(s).not.toMatch(/agent_group_invites'\)\s*\.update\(\{ status: 'cancelled' \}\)/);
  });
  it('AIGroupInviteScreen no longer tries the service-only notifications insert', () => {
    expect(code('screens/shared/AIGroupInviteScreen.tsx')).not.toMatch(/from\('notifications'\)\.insert/);
  });
});

describe('groups round 3: B-3 agent-group discovery', () => {
  beforeEach(() => { calls.length = 0; });
  it('getOpenGroups uses list_open_agent_groups and maps members without real ids', async () => {
    const orig = supabase.rpc;
    supabase.rpc = (fn: string, args?: any) => {
      calls.push({ rpc: fn, args });
      if (fn === 'list_open_agent_groups') {
        return Promise.resolve({ data: [{ id: 'ag1', name: 'Agent group', city: 'NYC', max_members: 4, member_count: 2, created_by_agent: 'agent1', created_at: 't',
          members: [{ name: 'Bob', age: 30, photo: null, occupation: 'nurse' }, { name: 'Cat' }] }], error: null });
      }
      return Promise.resolve({ data: [], error: null });
    };
    try {
      const r = await getOpenGroups('me', { city: 'NYC' });
      const ag = r.find((g) => g.id === 'ag1')!;
      expect(ag).toBeTruthy();
      expect(ag.groupType).toBe('agent');
      expect(ag.spotsOpen).toBe(2);
      expect(ag.members.map((m) => m.name)).toEqual(['Bob', 'Cat']);
      expect(ag.members[0].user_id).toBe('ag1:0');
      expect(calls).toContainEqual({ rpc: 'list_open_agent_groups', args: { p_city: 'NYC' } });
      expect(calls.some((c) => c.table === 'groups')).toBe(false);
    } finally { supabase.rpc = orig; }
  });
  it('falls back to the old direct read only when the RPC is missing', async () => {
    const orig = supabase.rpc;
    supabase.rpc = (fn: string, args?: any) => { calls.push({ rpc: fn, args }); return Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }); };
    try {
      await getOpenGroups('me', { city: 'NYC' });
      expect(calls.some((c) => c.table === 'groups' && c.op === 'select')).toBe(true);
    } finally { supabase.rpc = orig; }
  });
  it('a real error (not missing) does not fall back to the direct read', async () => {
    const orig = supabase.rpc;
    supabase.rpc = (fn: string, args?: any) => { calls.push({ rpc: fn, args }); return Promise.resolve({ data: null, error: { code: '42501', message: 'denied' } }); };
    try {
      await getOpenGroups('me');
      expect(calls.some((c) => c.table === 'groups')).toBe(false);
    } finally { supabase.rpc = orig; }
  });
});

describe('groups round 3: agent invite response has no direct-write fallback', () => {
  it('respondToInvite only calls respond_to_invite and never writes group_members / invites / groups directly', () => {
    const s = code('services/agentMatchmakerService.ts');
    const fn = s.slice(s.indexOf('export async function respondToInvite'), s.indexOf('export async function recordGroupCompletion'));
    const remote = fn.slice(fn.indexOf("const newStatus"));
    expect(remote).toContain("rpc('respond_to_invite'");
    expect(noDirectMemberInsert(remote)).toBe(true);
    expect(remote).not.toMatch(/from\('agent_group_invites'\)/);
    expect(remote).not.toMatch(/from\('groups'\)/);
    expect(remote).toContain('throw new Error(');
  });
  it('NotificationsScreen does not mark the invite answered when the server refuses', () => {
    const s = code('screens/shared/NotificationsScreen.tsx');
    const h = s.slice(s.indexOf('const handleAgentInviteResponse'), s.indexOf('const renderAgentInviteCard'));
    expect(h).toMatch(/try \{\s*await respondToInvite\(inviteId, accept\);\s*\} catch/);
    expect(h.indexOf('return;')).toBeLessThan(h.indexOf('setNotifications'));
  });
});
