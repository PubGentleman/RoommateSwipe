import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { calls, supabase } from './mocks/supabase';
import * as gs from '../services/groupService';

const root = path.resolve(__dirname, '..');
const code = (p: string) => fs.readFileSync(path.join(root, p), 'utf8').replace(/^\s*\/\/.*$/gm, '');

describe('Groups Dec 7 2026: web group search / browse and host inquiry paths', () => {
  beforeEach(() => { calls.length = 0; });

  it('getOpenGroupPublic maps the draft-90 preview and returns null when the RPC returns nothing', async () => {
    const orig = supabase.rpc;
    supabase.rpc = (fn: string, args?: any) => { calls.push({ rpc: fn, args }); return Promise.resolve({ data: fn === 'get_open_group_public' && args.p_group_id === 'g1' ? { id: 'g1', name: 'Open', member_count: 2, max_members: 4, city: 'Zz', is_member: false } : null, error: null }); };
    try {
      const p = await gs.getOpenGroupPublic('g1');
      expect(p).toMatchObject({ id: 'g1', isPreview: true, memberCount: 2, memberLimit: 4, members: [], description: '' });
      expect(await gs.getOpenGroupPublic('nope')).toBeNull();
    } finally { supabase.rpc = orig; }
  });

  it('listListingGroups falls back to the old direct read only when the RPC is missing', async () => {
    const orig = supabase.rpc;
    supabase.rpc = (fn: string, args?: any) => { calls.push({ rpc: fn, args }); return Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }); };
    try {
      await gs.listListingGroups('L1');
      expect(calls.some((c) => c.table === 'groups')).toBe(true);
    } finally { supabase.rpc = orig; }
  });

  it('host inquiry screens answer through respond_to_inquiry, not a direct groups UPDATE', () => {
    for (const f of ['screens/web/WebHostInquiriesScreen.tsx', 'screens/host/HostInquiriesScreen.tsx']) {
      const s = code(f);
      expect(s, f).toContain('acceptInquiry(');
      expect(s, f).toContain('declineInquiry(');
      expect(s, f).not.toMatch(/updateGroup\([^)]*inquiry_status/);
    }
    const dash = code('components/host/HostDashboardD3.tsx');
    expect(dash).toContain('await acceptInterestCard(');
    expect(dash).toContain('await rejectInterestCard(');
    expect(dash).toContain('inq.contactMatchId');
    expect(dash).not.toMatch(/updateGroup\([^)]*inquiry_status/);
    expect(dash).not.toMatch(/from\('groups'\)\s*\.\s*update/);
  });

  it('web Open groups: View opens the group page (preview), not the host pre-formed group screen; search box present', () => {
    const s = code('screens/web/WebOpenGroupsScreen.tsx');
    expect(s).not.toContain("'WebRenterGroupDetail'");
    expect(s).toContain("navigate('WebRoommateGroupDetail' as any, { id: g.id, groupId: g.id })");
    expect(s).toContain('accessibilityLabel="Search open groups"');
    expect(s).toContain('g.is_member');
    expect(code('App.tsx')).toContain("WebOpenGroups: 'groups/open'");
  });

  it('web /groups: search, empty states, see-all link, full groups open the preview', () => {
    const s = code('screens/web/WebGroupsScreen.tsx');
    expect(s).toContain('accessibilityLabel="Search groups"');
    expect(s).toContain('No groups match');
    expect(s).toContain('Every public group is full right now');
    expect(s).toContain("navigate('WebOpenGroups' as any)");
    expect(s).toContain('!g.is_member');
  });

  it('getGroupDetails returns the public preview to a non-member even when the row is readable', async () => {
    const s = code('services/groupService.ts');
    expect(s).toMatch(/if \(error \|\| !data \|\| !isInsider\)/);
    expect(code('screens/web/WebGroupInfoScreen.tsx')).toContain('details.isPreview');
    expect(code('screens/web/WebListingGroupsScreen.tsx')).toContain('listListingGroups(');
    expect(code('screens/web/WebListingGroupsScreen.tsx')).not.toMatch(/from\('groups'\)/);
  });
});
