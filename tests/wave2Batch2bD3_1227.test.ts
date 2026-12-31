import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { G1, cardFacts, detailFacts, fromGroupRow, fromHostGroup, groupForViewer, isHostView, mosaicRows, stripHostMember, toMember, budgetFigures } from '../utils/groupG1';
import { PI_TABS, PI_PREFILL_NOTE, piTabPills, piInlineCards, piGreeting } from '../utils/piConcierge';
import { rankPiStarterPrompts, type PiStarterAudience } from '../utils/piStarterPrompts';
import { placesMapToggleChip, placesMapToggleLabel, nextPlacesDisplayMode } from '../utils/placesMapToggle';

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');
const pi = read('components/pi/PiDailyFeedView.tsx');

describe('P0-1 / P0-2 Pi copy', () => {
  it('drops "· Free" and the word Verified', () => {
    expect(pi).not.toMatch(/·\s*Free/);
    expect(pi).not.toContain('Verified');
    for (const s of ["'Message'", "'Message host'", "'Use opener in chat'", '<G1Check']) expect(pi).toContain(s);
  });
});

describe('P0-3 / P0-4 group palette', () => {
  const files = ['screens/host/BrowseRenterGroupsScreen.tsx', 'screens/host/HostRenterGroupDetailScreen.tsx', 'screens/host/HostGroupMatchesScreen.tsx',
    'screens/web/WebJoinRequestsScreen.tsx', 'screens/web/WebRequestJoinGroupScreen.tsx', 'screens/web/WebGroupInfoScreen.tsx',
    'screens/web/WebRenterGroupDetailScreen.tsx', 'screens/web/WebPiGroupDetailScreen.tsx', 'screens/web/WebPiInviteScreen.tsx', 'screens/shared/AIGroupInviteScreen.tsx'];
  it.each(files)('%s has no violet avatar gradient', (f) => expect(read(f)).not.toMatch(/#667eea|#764ba2/i));
  it('uses ink on coral', () => {
    expect(G1.coral).toBe('#FF5A4A');
    expect(G1.onCoral).toBe('#111111');
    expect(read('screens/web/WebGroupInfoScreen.tsx')).toContain("<Text style={{ color: '#111111', fontWeight: '700' }}>{pc >= pl ? 'Group is full' : busy ? 'Joining…' : 'Join group'}");
    expect(read('screens/web/WebRequestJoinGroupScreen.tsx')).toMatch(/sendBtnText: \{ color: '#111111'/);
    expect(read('screens/renter/GroupRequestScreen.tsx')).toMatch(/sendBtnText: \{ color: '#111111'/);
    expect(read('screens/web/WebGroupMatchesScreen.tsx')).toMatch(/modalSendText: \{[^}]*color: '#111111'/);
    expect(read('screens/renter/GroupsScreen.tsx')).toContain("const onPrimaryFill = '#111111'");
  });
});

describe('P0-5 / P0-6 host stripping', () => {
  const member: any = { id: 'u1', name: 'Maya R.', photo: null, age: 27, birthday: '1999-01-01', occupation: 'Nurse', zodiac: 'Leo', what_i_do: 'Design', whatIDo: 'Design', bio: 'I work as a nurse', lifestyle: ['Tidy'] };
  it('removes demographics from host members', () => {
    const out = stripHostMember(member);
    for (const k of ['age', 'birthday', 'occupation', 'zodiac', 'what_i_do', 'whatIDo']) expect(out).not.toHaveProperty(k);
    expect(out.bio).toBeNull();
    expect(out.lifestyle).toEqual(['Tidy']);
  });
  it('strips whole groups for host viewers only', () => {
    const g = fromGroupRow({ id: 'g1', name: 'Crew', member_count: 1, max_members: 3 }, [member]);
    expect(groupForViewer(g, false).members[0].age).toBe(27);
    expect(groupForViewer(g, true).members[0]).not.toHaveProperty('age');
    expect(isHostView('host')).toBe(true);
    expect(isHostView('open', { id: 'h', role: 'host' })).toBe(true);
    const h = fromHostGroup({ groupId: 'g1', name: 'Crew', memberCount: 1, maxMembers: 3, members: [member] });
    expect(h.members[0]).not.toHaveProperty('occupation');
  });
  it('host screens no longer carry occupation or age', () => {
    expect(read('screens/host/BrowseRenterGroupsScreen.tsx')).not.toMatch(/occupationTypes:|Young Professionals|Grad School/);
    expect(read('screens/host/HostRenterGroupDetailScreen.tsx')).not.toMatch(/occupation:|age: number/);
    expect(read('screens/host/PiClaimedGroupDetailScreen.tsx')).not.toMatch(/occupation\?|age\?/);
    expect(read('screens/renter/OpenGroupsScreen.tsx')).not.toContain('m.occupation');
    expect(read('screens/web/WebRenterGroupDetailScreen.tsx')).toContain('host');
  });
});

describe('G1 card and detail', () => {
  it('builds facts, combined budget and mosaic', () => {
    const members = ['Maya', 'Jordan', 'Priya'].map((n, i) => toMember({ id: 'u' + i, name: n }));
    const g = fromGroupRow({ id: 'g', name: 'Crew', member_count: 3, max_members: 4, budget_min: 1000, budget_max: 1500, move_in_date: '2027-02-01', neighborhoods: ['Bushwick'], bedrooms: 4 }, members);
    expect(budgetFigures(g)?.combined).toBe(6000);
    expect(budgetFigures({ ...g, budgetIsCombined: true, budgetMax: 6000 })?.perPerson).toBe(1500);
    expect(cardFacts(g, 'swipe').map((f) => f.key)).toEqual(['budget', 'move', 'area', 'looking']);
    expect(detailFacts(g).some((f) => f.key === 'spots')).toBe(true);
    expect(mosaicRows(members, 1).flat().some((t) => t.kind === 'open')).toBe(true);
  });
  it.each([
    'screens/renter/GroupsScreen.tsx', 'screens/renter/OpenGroupsScreen.tsx', 'screens/renter/GroupRequestScreen.tsx',
    'screens/renter/GroupInviteAcceptScreen.tsx', 'screens/renter/GroupRequestReviewScreen.tsx', 'screens/host/BrowseRenterGroupsScreen.tsx',
    'screens/host/HostGroupMatchesScreen.tsx', 'screens/web/WebGroupsScreen.tsx', 'screens/web/WebOpenGroupsScreen.tsx',
    'screens/web/WebGroupSwipeScreen.tsx', 'screens/web/WebRequestJoinGroupScreen.tsx', 'screens/web/WebAcceptGroupInviteScreen.tsx',
    'screens/web/WebJoinRequestsScreen.tsx', 'screens/web/WebGroupMatchesScreen.tsx',
  ])('%s uses the G1 card', (f) => f === 'screens/web/WebGroupSwipeScreen.tsx'
      ? expect(read(f)).toMatch(/<RenterGroupDeckCard/)
      : expect(read(f)).toMatch(/<(Live)?G1(Group)?Card/));
  it('registers Group Detail on native and web', () => {
    expect(read('navigation/GroupsStackNavigator.tsx')).toContain('name="RoommateGroupDetail"');
    expect(read('utils/webRoutePaths.ts')).toContain("WebRoommateGroupDetail: 'group/:id/detail'");
    expect(read('screens/host/HostRenterGroupDetailScreen.tsx')).toContain('Message this group');
    expect(read('screens/web/WebRenterGroupDetailScreen.tsx')).toContain('Message this group');
  });
  it('sign-up back chevron is ink', () => {
    const h = read('components/OnboardingHeader.tsx');
    expect(h).toContain('<Feather name="chevron-left" size={24} color="#111111" />');
    expect(h).toContain('accessibilityLabel="Go back"');
  });
});

describe('chat-first Pi', () => {
  const audiences: PiStarterAudience[] = ['room_renter', 'group_seeker', 'solo_whole', 'host'];
  it('has exactly three tabs and no Fair Housing tab', () => {
    expect(PI_TABS.map((t) => t.label)).toEqual(['Ask Pi', 'Matches', 'Commute & Area']);
    expect(pi).toContain("useState<PiTabId>('ask')");
    expect(pi).not.toMatch(/NYC Rules|Fair Housing tab/);
  });
  it('caps every tab at four safe pills', () => {
    for (const audience of audiences) for (const t of PI_TABS) for (const listingContext of [false, true]) {
      const pills = piTabPills(t.id, { audience, ranked: rankPiStarterPrompts({ audience }), listingContext });
      expect(pills.length).toBeGreaterThan(0);
      expect(pills.length).toBeLessThanOrEqual(4);
      for (const p of pills) expect(p.label + ' ' + p.question).not.toMatch(/fair housing|paywall|free forever/i);
      if (audience === 'solo_whole') expect(pills.map((p) => p.key)).not.toContain('roommates_compatibility');
    }
  });
  it('drops relevant inline cards into the thread', () => {
    const picks = [
      { kind: 'roommate' as const, id: 'r', title: 'Maya', neighborhood: null },
      { kind: 'group' as const, id: 'g', title: 'Crew', neighborhood: 'BUSHWICK' },
      { kind: 'listing' as const, id: 'l', title: 'Sunny room', neighborhood: 'ASTORIA' },
    ];
    expect(piInlineCards('Show me rooms in my budget', '', picks).map((p) => p.id)).toEqual(['l']);
    expect(piInlineCards('Why this roommate fits', '', picks).map((p) => p.id)).toEqual(['r']);
    expect(piInlineCards('Find me a group', '', picks).map((p) => p.id)).toEqual(['g']);
    expect(piInlineCards('Help me write an intro', '', picks)).toEqual([]);
    expect(pi).toContain('<InlineCard');
    expect(piGreeting('Errol Brown', 9)).toBe('Good morning, Errol');
  });
  it('stays prefill-only with learning off by default', () => {
    expect(PI_PREFILL_NOTE).toBe('Prefills your message only. Nothing is sent until you press Send.');
    expect(pi).toContain('{PI_PREFILL_NOTE}');
    expect(pi).toContain('useState(false)');
    expect(pi).toContain('setLearningOn(d.learningOptIn === true)');
    expect(read('components/PiLearningSettingsToggle.tsx')).toContain('data.pi_chat_learning_opt_in === true');
    expect(pi).not.toMatch(/paywall|free forever/i);
    expect(pi).toContain('enforcePiProximity(text)');
  });
});

describe('Places Map / List toggle', () => {
  it('flips between map and list', () => {
    expect(placesMapToggleLabel(false)).toBe('Map');
    expect(placesMapToggleLabel(true)).toBe('List');
    expect(nextPlacesDisplayMode('list')).toBe('map');
    expect(nextPlacesDisplayMode('grid')).toBe('map');
    expect(nextPlacesDisplayMode('map')).toBe('list');
    const set = vi.fn();
    const chip = placesMapToggleChip('list', set);
    expect(chip).toMatchObject({ key: 'map', label: 'Map', active: false });
    chip.onPress();
    expect(set).toHaveBeenCalledWith('map');
    expect(placesMapToggleChip('map', set)).toMatchObject({ label: 'List', active: true });
  });
  it('is wired on native and web', () => {
    const native = read('screens/renter/ExploreScreen.tsx');
    expect(native).toContain('pinned={placesMapToggleChip(displayMode,');
    expect(native).toContain("displayMode === 'map' ? (");
    const web = read('screens/web/WebExploreScreen.tsx');
    expect(web).not.toContain("const showMap = !!(route.params as any)?.focusListingId && width >= 900;");
    expect(web).toContain('const [mapOpen, setMapOpen] = useState(!!routeFocusId);');
    expect(web).toContain('useEffect(() => { if (routeFocusId) setMapOpen(true); }, [routeFocusId]);');
    expect(web).toContain('pinned={mapToggle}');
    expect(web).toContain('{mapToggle}\n');
    expect(web).toContain('<WebGoogleMap pins={realMapPins}');
    expect(web).not.toContain('AIza');
  });
});
