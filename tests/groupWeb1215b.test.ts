import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { cleanRouteId, canManageMember, groupInviteUrl, groupInfoParams } from '../utils/groupAdmin';

const G = 'e28a4b35-900e-47ce-8701-179508298d19';

describe('fixes-1215b web groups', () => {
  it('ignores "undefined" / non-uuid route ids (no more /group/undefined/info uuid error)', () => {
    expect(cleanRouteId('undefined')).toBeUndefined();
    expect(cleanRouteId('null')).toBeUndefined();
    expect(cleanRouteId(undefined)).toBeUndefined();
    expect(cleanRouteId(G)).toBe(G);
    expect(groupInfoParams(G)).toEqual({ id: G, groupId: G });
  });

  it('only admins see Remove, never on themselves, other admins, hosts or inquiry groups', () => {
    const member = { id: 'u2', isAdmin: false };
    expect(canManageMember({ viewerIsAdmin: true, viewerId: 'u1', member })).toBe(true);
    expect(canManageMember({ viewerIsAdmin: false, viewerId: 'u1', member })).toBe(false);
    expect(canManageMember({ viewerIsAdmin: true, viewerId: 'u2', member })).toBe(false);
    expect(canManageMember({ viewerIsAdmin: true, viewerId: 'u1', member: { id: 'u3', isAdmin: true } })).toBe(false);
    expect(canManageMember({ viewerIsAdmin: true, viewerId: 'u1', member: { id: 'u4', isHost: true } })).toBe(false);
    expect(canManageMember({ viewerIsAdmin: true, viewerId: 'u1', member, groupType: 'listing_inquiry' })).toBe(false);
  });

  it('builds the group invite link (not the referral link)', () => {
    expect(groupInviteUrl('https://rhome-web-preview.pages.dev', '400F5CB2D1')).toBe('https://rhome-web-preview.pages.dev/groups/accept?code=400F5CB2D1');
    expect(groupInviteUrl('https://x.dev/', 'AB')).toBe('https://x.dev/groups/accept?code=AB');
  });

  it('Invite page never falls back to the referral link for a group', () => {
    const src = fs.readFileSync('screens/web/WebInviteRoommatesScreen.tsx', 'utf8');
    expect(src).not.toMatch(/if \(!link\) \{/);
    expect(src).toContain('groupInviteUrl(origin, code)');
    expect(src).toMatch(/if \(groupId\) \{[\s\S]*?return;\s*\}\s*const code = await getMyReferralCode/);
  });

  it('web group page renders admin Remove + Allow back, and WebMyGroup links with the real id', () => {
    const info = fs.readFileSync('screens/web/WebGroupInfoScreen.tsx', 'utf8');
    expect(info).toContain('testID="group-member-remove"');
    expect(info).toContain('removeMember(user.id, groupId, memberId)');
    expect(info).toContain('unbanGroupMember(groupId, memberId)');
    expect(info).toContain('confirmAction(');
    const my = fs.readFileSync('screens/web/WebMyGroupScreen.tsx', 'utf8');
    expect(my).toContain("navigate('WebGroupInfo' as any, groupInfoParams(group.id))");
    expect(my).not.toContain("navigate('WebGroupInfo' as any, { groupId: group.id })");
  });

  it('web Messages has a real group chat thread on group_messages', () => {
    const web = fs.readFileSync('screens/web/WebMessagesScreen.tsx', 'utf8');
    expect(web).toContain('sendGroupMessage(user.id, activeGroupId, text)');
    expect(web).toContain('subscribeToGroupMessages(groupId');
    expect(web).toContain('getGroupMessages(groupId');
    expect(web).toContain('markGroupMessagesAsRead(user.id, groupId)');
    expect(web).toContain('testID="group-msg-sender"');
    const svc = fs.readFileSync('services/messageService.ts', 'utf8');
    expect(svc).toContain("matchId: 'group-' + g.id");
    expect(svc).toMatch(/g\.type !== 'listing_inquiry' && !g\.is_archived/);
    const gs = fs.readFileSync('services/groupService.ts', 'utf8');
    expect(gs).toMatch(/await assertRoommateChatAllowed\(userId, \{ groupId \}\)/);
  });
});
