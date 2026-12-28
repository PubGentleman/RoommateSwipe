import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { firstNameOf, formatMemberNames, memberFactsForViewer, spotsFilledLabel } from '../utils/groupCardMembers';
import { goToGroupsAfterLeave } from '../utils/groupLeaveNavigation';

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');
const tid = (v: string) => 'testID={`group-card-${' + v + '.id}`}';

describe('group card member previews', () => {
  it('formats first names as "Maya, Jordan" and "Maya, Jordan + 1"', () => {
    expect(firstNameOf('Maya R.')).toBe('Maya');
    expect(formatMemberNames([{ name: 'Maya R.' }])).toBe('Maya');
    expect(formatMemberNames([{ name: 'Maya R.' }, { name: 'Jordan' }])).toBe('Maya, Jordan');
    expect(formatMemberNames([{ name: 'Maya' }, { name: 'Jordan K.' }, { name: 'Sam' }])).toBe('Maya, Jordan + 1');
    expect(formatMemberNames([])).toBe('');
  });

  it('shows age/occupation to renters but never to host, broker, agent or company accounts', () => {
    const m = { id: 'u2', role: 'renter', age: 27, occupation: 'Nurse', bio: 'Early riser, loves cooking' };
    const renter = memberFactsForViewer({ id: 'u1', role: 'renter' }, m);
    expect(renter.age).toBe(27);
    expect(renter.occupation).toBe('Nurse');
    for (const viewer of [
      { id: 'h1', role: 'host' },
      { id: 'h2', role: 'host', hostType: 'broker' },
      { id: 'h3', role: 'host', host_type: 'agent' },
      { id: 'h4', role: 'host', hostType: 'company' },
    ]) {
      const f = memberFactsForViewer(viewer as any, m);
      expect(f.age).toBeNull();
      expect(f.occupation).toBeNull();
    }
  });

  it('drops bio snippets that contain contact details', () => {
    expect(memberFactsForViewer({ id: 'u1', role: 'renter' }, { id: 'u2', bio: 'text me at 917 555 1234' }).bio).toBeNull();
    expect(memberFactsForViewer({ id: 'u1', role: 'renter' }, { id: 'u2', bio: 'mail me@example.com' }).bio).toBeNull();
  });

  it('labels spots filled', () => {
    expect(spotsFilledLabel(2, 4)).toBe('2 of 4 spots filled');
  });

  it('reads only public member columns', () => {
    const svc = read('services/groupMemberPreviewService.ts');
    expect(svc).toContain('getGroupCard');
    const sel = svc.slice(svc.indexOf('USER_PREVIEW_SELECT'), svc.indexOf(';', svc.indexOf('USER_PREVIEW_SELECT')));
    for (const priv of ['email', 'phone', 'work_location', 'income', 'credit']) expect(sel).not.toContain(priv);
  });
});

describe('group cards are tappable on every surface', () => {
  it('web Groups Discover / my-group cards open the group detail and show member previews', () => {
    const s = read('screens/web/WebGroupsScreen.tsx');
    expect(s).toContain(tid('group'));
    expect(s).toContain("navigation.navigate('WebGroupInfo' as any, { id, groupId: id })");
    expect(s).toContain("navigation.navigate('WebRoommateGroupDetail' as any, { id, groupId: id })");
    expect(s).toContain('<LiveG1Card');
    expect(s).toContain('pointerCursor');
  });

  it('web Open groups and listing groups cards open the group detail', () => {
    expect(read('screens/web/WebOpenGroupsScreen.tsx')).toContain(tid('g'));
    expect(read('screens/web/WebListingGroupsScreen.tsx')).toContain("navigation.navigate('WebGroupInfo' as any, { id: g.id, groupId: g.id })");
  });

  it('native (iOS + Android) Groups cards open GroupInfo and show member previews', () => {
    const s = read('screens/renter/GroupsScreen.tsx');
    expect(s).toContain("navigation.navigate('GroupInfo', { groupId: group.id, groupName: group.name })");
    expect(s).toContain('<LiveG1Card');
    expect(s).toContain("navigate('RoommateGroupDetail', { groupId: currentGroup.id })");
    expect(read('screens/shared/ListingGroupsScreen.tsx')).toContain("navigation.navigate('GroupInfo', { groupId: item.id, groupName: item.name })");
  });

  it('group detail lists every member and members open their profile', () => {
    const web = read('screens/web/WebGroupInfoScreen.tsx');
    expect(web).toContain('<GroupMembersDetailList groupId={groupId} />');
    const list = read('components/groups/GroupMembersDetailList.tsx');
    expect(list).toContain("navigation.navigate('WebRoommateDetail' as any, { userId: m.id })");
    const native = read('screens/shared/GroupInfoScreen.tsx');
    expect(native).toContain('<GroupMembersDetailList groupId={groupId} />');
    expect(native).toContain('setPreviewMemberId(member.id)');
  });
});

describe('join -> leave state cleanup', () => {
  function fakeNav(routes: { name: string; params?: any }[]) {
    let state: any = { routes };
    return {
      reset: (s: any) => { state = { routes: s.routes }; },
      navigate: () => { throw new Error('should reset'); },
      getState: () => state,
    };
  }

  it('web: leaving removes the left group pages and lands on Groups without a stale groupId', () => {
    const nav = fakeNav([{ name: 'WebDiscover' }, { name: 'WebGroups' }, { name: 'WebMyGroup', params: { groupId: 'g1' } }, { name: 'WebGroupInfo', params: { id: 'g1' } }]);
    goToGroupsAfterLeave(nav);
    const st = nav.getState();
    expect(st.routes.map((r: any) => r.name)).toEqual(['WebDiscover', 'WebGroups']);
    expect(st.routes[st.routes.length - 1].params).toBeUndefined();
  });

  it('web: leaving when Groups was not in the stack still lands on Groups', () => {
    const nav = fakeNav([{ name: 'WebMessages' }, { name: 'WebMyGroup', params: { groupId: 'g1' } }]);
    goToGroupsAfterLeave(nav);
    expect(nav.getState().routes.map((r: any) => r.name)).toEqual(['WebMessages', 'WebGroups']);
  });

  it('web leave handlers redirect to Groups; Groups only shows the spinner on first load', () => {
    expect(read('screens/web/WebMyGroupScreen.tsx')).toContain('goToGroupsAfterLeave(navigation)');
    expect(read('screens/web/WebGroupInfoScreen.tsx')).toContain('goToGroupsAfterLeave(navigation, back)');
    const g = read('screens/web/WebGroupsScreen.tsx');
    expect(g).toContain('if (!loadedOnce.current) setLoading(true);');
    expect(g).toContain('!myIds.has(g.id)');
  });

  it('native: Groups reloads on every focus so a left group leaves My Groups and returns to Discover', () => {
    const s = read('screens/renter/GroupsScreen.tsx');
    expect(s).not.toContain('if (!isStale && myGroups.length > 0)');
    expect(read('screens/shared/GroupInfoScreen.tsx')).toContain('navigation.popToTop()');
  });
});
