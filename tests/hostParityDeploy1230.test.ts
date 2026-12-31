import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  GROUP_ROOM_FIT_MODE,
  groupFitsListing,
  groupRoomsNeeded,
} from '../utils/hostGroupSwipeD3';
import { HOST_FORBIDDEN_FIELDS } from '../utils/hostTabsD3';

const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

describe('Host dashboard parity after D3 redesign', () => {
  const dash = read('components/host/HostDashboardD3.tsx');
  const tools = [
    'host-tool-listings',
    'host-tool-inquiries',
    'host-tool-tours',
    'host-tool-analytics',
    'host-tool-trends',
    'host-tool-boosts',
    'host-tool-plans',
    'host-tool-reviews',
    'host-tool-notifications',
    'host-tool-verification',
    'host-tool-invite-groups',
    'host-tool-activity',
    'host-tool-support',
  ];

  it('renders Host tools on desktop and mobile with every restored entry point', () => {
    expect(dash).toContain('testID="host-dashboard-tools"');
    expect(dash.split('{toolsCard}').length - 1).toBeGreaterThanOrEqual(2);
    for (const id of tools) {
      const key = id.replace('host-tool-', '');
      expect(dash).toContain("tool('" + key + "'");
    }
  });

  it('keeps first-listing coach mark, verification banner, and reviews', () => {
    expect(dash).toContain('host-first-listing-coach');
    expect(dash).toContain('testID="host-dashboard-verify"');
    expect(dash).toContain('ReviewPromptBanner');
    expect(dash).toContain('HostReviewsScreen');
  });

  it('points company pipeline at the real company pipeline screen', () => {
    expect(dash).toContain("go('WebCompanyPipeline', 'CompanyFillPipeline')");
    expect(dash).not.toContain("go('WebHostDashboard', 'CompanyFillPipeline')");
  });

  it('registers invite-groups and team routes used by Host tools', () => {
    const tabs = read('navigation/HostTabNavigator.tsx');
    const root = read('navigation/RootNavigator.tsx');
    expect(tabs).toContain('name="HostGroupInvites"');
    expect(tabs).toContain('name="TeamManagement"');
    expect(root).toContain('name="WebHostGroupInvites"');
    expect(read('screens/host/HostGroupInvitesScreen.tsx')).toContain('host-group-invites-screen');
  });
});

describe('Host roommates deck parity', () => {
  const deck = read('components/host/HostRoommatesDeckD3.tsx');
  it('restores search, Pi order, verified-only, shortlist, and invite to apply', () => {
    expect(deck).toContain('testID="host-roommates-search"');
    expect(deck).toContain('testID="host-roommates-pi-order-filter"');
    expect(deck).toMatch(/\{HOST_PI_RANKING_ENABLED \? <View style=\{\{ flexDirection: 'row', marginBottom: 12 \}\}>/);
    expect(deck).toContain('testID="host-roommates-verified-only"');
    expect(deck).toContain('<DeckActionRow');
    expect(deck).toContain("testIDPrefix={inProfile ? 'host-profile' : 'host-deck'}");
    expect(read('components/deck/SharedDeckCard.tsx')).toContain("testID={testIDPrefix + '-like-btn'}");
    expect(deck).toContain('testID="host-profile-shortlist-btn"');
    expect(deck).toContain("testID: 'host-profile-invite-btn'");
    expect(deck).toContain('reorderWithPiFirst');
  });
});

describe('Fair Housing on host group cards', () => {
  const forbidden = /\b(gender|sex|age|birthday|birth_date|dob|occupation|job_title|zodiac|zodiac_sign)\b/i;

  it('lists the protected member fields hosts must not see', () => {
    expect([...HOST_FORBIDDEN_FIELDS]).toEqual(expect.arrayContaining([
      'age', 'birthday', 'birth_date', 'dob', 'occupation', 'zodiac', 'zodiac_sign', 'gender', 'sex',
    ]));
  });

  it('host group screens do not read or render member gender, age, birthday, occupation, or zodiac', () => {
    for (const rel of [
      'components/host/HostGroupsDeckD3.tsx',
      'screens/host/HostGroupInvitesScreen.tsx',
      'utils/hostGroupSwipeD3.ts',
    ]) {
      const original = read(rel);
      for (const tag of original.match(/<HostGroupGenderList\b[^>]*\/>/g) ?? []) expect(tag, rel).toContain('liveInGate');
      const src = rel === 'components/host/HostGroupsDeckD3.tsx' || rel === 'utils/hostGroupSwipeD3.ts'
        ? original.replace(/<HostGroupGenderList\b[^>]*\/>/g, '').replace(/\bgender=/g, '').replace(/\/\/ Gender depends.*$/, '')
        : original;
      expect(src, rel).not.toMatch(forbidden);
    }
  });

  it('host group data loaders use public RPCs that return no protected member fields', () => {
    const deck = read('components/host/HostGroupsDeckD3.tsx');
    expect(deck).toContain('getOpenGroupsPublic');
    expect(deck).toContain('getGroupCard');
    expect(deck).not.toContain('getGroup(');
    const open = read('services/groupService.ts');
    const start = open.indexOf('export async function getOpenGroupsPublic');
    const end = open.indexOf('export async function getGroup(', start);
    const slice = open.slice(start, end);
    expect(slice).toContain("rpc('list_open_groups'");
    expect(slice).not.toMatch(forbidden);
    const card = read('services/groupInviteService.ts');
    const cstart = card.indexOf('get_group_card');
    expect(card.slice(Math.max(0, cstart - 200), cstart + 400)).not.toMatch(forbidden);
  });

  it('room-fit uses group size and open rooms only, not budget or protected fields', () => {
    expect(GROUP_ROOM_FIT_MODE).toBe('current_members');
    const group = { memberCount: 2, targetSize: 4 };
    expect(groupRoomsNeeded(group)).toBe(2);
    expect(groupFitsListing(group, { isActive: true, openRooms: 2 })).toBe(true);
    expect(groupFitsListing(group, { isActive: true, openRooms: 1 })).toBe(false);
    expect(groupFitsListing({ memberCount: 3, targetSize: 3 }, { isActive: false, openRooms: 4 })).toBe(false);
    const fitSrc = read('utils/hostGroupSwipeD3.ts');
    const fn = fitSrc.slice(fitSrc.indexOf('export function groupFitsListing'), fitSrc.indexOf('export function fittingListingsForGroup'));
    expect(fn).not.toMatch(/budget|gender|age|occupation|zodiac/i);
  });
});
