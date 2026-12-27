import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import {
  isSupabaseListingOrColdConv,
  filterVisibleConversations,
  getConversationCategory,
} from '../utils/inquiryChatSync';
import {
  isStrictEntireApartmentSeeker,
  shouldShowListingCompatibility,
  NYC_POPULAR_LOCATIONS,
  MAX_BEDROOMS,
  sanitizeBedroomsInput,
  isValidBedroomsCount,
} from '../utils/exploreFilters';
import {
  canShowRoommatesSegment,
  resolveDiscoverTab,
  discoverSegmentLabel,
  DISCOVER_SEGMENT_PRIVACY_RULES,
} from '../utils/discoverTab';
import { RENTER_TABS, RENTER_TAB_LABELS, renterTabsFor } from '../utils/roleAccess';

const ROOT = join(__dirname, '..');
const read = (f: string) => readFileSync(join(ROOT, f), 'utf8');

describe('1. P1 — iOS renter Messages sync (cold / listing-intro threads)', () => {
  const renterId = 'renter-1';
  const hostId = 'host-1';
  const peerId = 'peer-1';
  const blockedId = 'blocked-1';

  const webSentIntroConv = {
    id: 'conv_11111111-1111-1111-1111-111111111111',
    participant: { id: hostId, name: 'Host Name', role: 'host' },
    listingId: 'listing-1',
    listingTitle: 'Sunny 1BR',
    matchType: 'cold',
    lastMessage: 'Hi, I am interested in Sunny 1BR',
    timestamp: new Date(),
    unread: 0,
    messages: [],
  };

  const coldDirectConv = {
    id: 'conv_22222222-2222-2222-2222-222222222222',
    participant: { id: hostId, name: 'Host Two', role: 'host' },
    matchType: 'cold',
    lastMessage: 'Hello!',
    timestamp: new Date(),
    unread: 0,
    messages: [],
  };

  const mutualPeerConv = {
    id: 'conv_33333333-3333-3333-3333-333333333333',
    participant: { id: peerId, name: 'Peer Roommate', role: 'renter' },
    matchType: 'mutual',
    lastMessage: 'Hey roommate!',
    timestamp: new Date(),
    unread: 0,
    messages: [],
  };

  const blockedConv = {
    id: 'conv_44444444-4444-4444-4444-444444444444',
    participant: { id: blockedId, name: 'Blocked User', role: 'host' },
    listingId: 'listing-2',
    matchType: 'cold',
    lastMessage: 'Blocked msg',
    timestamp: new Date(),
    unread: 0,
    messages: [],
  };

  it('identifies Supabase listing-intro and cold direct conversations', () => {
    expect(isSupabaseListingOrColdConv(webSentIntroConv)).toBe(true);
    expect(isSupabaseListingOrColdConv(coldDirectConv)).toBe(true);
    expect(isSupabaseListingOrColdConv(mutualPeerConv)).toBe(false);
    expect(isSupabaseListingOrColdConv({ id: 'conv-interest-123', listingId: 'listing-1' })).toBe(false);
  });

  it('keeps web-sent listing intros visible for place-seeker renters while hiding mutual peer matches and blocked users', () => {
    const visible = filterVisibleConversations(
      [webSentIntroConv, coldDirectConv, mutualPeerConv, blockedConv],
      {
        userId: renterId,
        isHostMode: false,
        isPlaceSeeker: true,
        blockedIds: [blockedId],
      }
    );
    expect(visible.map((c) => c.id)).toEqual([webSentIntroConv.id, coldDirectConv.id]);
  });

  it('keeps host inbox showing listing-based conv_<matchId> threads and roommate seekers seeing all match types', () => {
    const hostVisible = filterVisibleConversations([webSentIntroConv, mutualPeerConv], {
      userId: hostId,
      isHostMode: true,
      isPlaceSeeker: false,
    });
    expect(hostVisible.map((c) => c.id)).toEqual([webSentIntroConv.id]);

    const roommateVisible = filterVisibleConversations([webSentIntroConv, mutualPeerConv], {
      userId: renterId,
      isHostMode: false,
      isPlaceSeeker: false,
    });
    expect(roommateVisible.map((c) => c.id)).toEqual([webSentIntroConv.id, mutualPeerConv.id]);
  });

  it('classifies listing-intro conv_<matchId> threads under direct so they appear in both All and Direct tabs', () => {
    expect(getConversationCategory(webSentIntroConv)).toBe('direct');
    expect(getConversationCategory(coldDirectConv)).toBe('direct');
    expect(getConversationCategory(mutualPeerConv)).toBe('people');
  });

  it('MessagesScreen uses filterVisibleConversations, getConversationCategory, and surfaces Supabase errors', () => {
    const src = read('screens/shared/MessagesScreen.tsx');
    expect(src).toContain('filterVisibleConversations(');
    expect(src).toContain('getConversationCategory(');
    expect(src).toContain('listingTitle: sc.listingTitle || undefined');
    expect(src).toContain('Unable to load messages');
  });
});

describe('2. P2 — Live web Feather icon font post-export guard', () => {
  it('renames node_modules dirs to _vendor, rewrites URLs without trailing spaces, and passes when font exists', () => {
    const tmp = fs.mkdtempSync(join(os.tmpdir(), 'rhome-font-ok-'));
    try {
      const fontDir = join(tmp, 'assets', 'node_modules', '@expo', 'vector-icons', 'Fonts');
      const jsDir = join(tmp, '_expo', 'static', 'js', 'web');
      fs.mkdirSync(fontDir, { recursive: true });
      fs.mkdirSync(jsDir, { recursive: true });
      fs.writeFileSync(join(fontDir, 'Feather.abc.ttf'), 'font-bytes');
      fs.writeFileSync(
        join(jsDir, 'index.js'),
        'const f="/assets/node_modules/@expo/vector-icons/Fonts/Feather.abc.ttf";'
      );
      const out = execFileSync('node', [join(ROOT, 'scripts', 'postexport-fix-assets.js'), tmp], {
        encoding: 'utf8',
      });
      expect(out).toContain('verified 1 font asset(s) on disk');
      expect(fs.existsSync(join(tmp, 'assets', '_vendor', '@expo', 'vector-icons', 'Fonts', 'Feather.abc.ttf'))).toBe(true);
      const rewritten = fs.readFileSync(join(jsDir, 'index.js'), 'utf8');
      expect(rewritten).toContain('/assets/_vendor/@expo/vector-icons/Fonts/Feather.abc.ttf');
      expect(rewritten).not.toContain('node_modules');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('fails loudly when a JS bundle references a symlinked sibling worktree (_rhome-*) font path or missing font', () => {
    const tmp = fs.mkdtempSync(join(os.tmpdir(), 'rhome-font-bad-'));
    try {
      const jsDir = join(tmp, '_expo', 'static', 'js', 'web');
      fs.mkdirSync(jsDir, { recursive: true });
      fs.writeFileSync(
        join(jsDir, 'index.js'),
        'const f="/assets/_rhome-pass22-fixes-1226/_vendor/@expo/vector-icons/Fonts/Feather.abc.ttf";'
      );
      expect(() =>
        execFileSync('node', [join(ROOT, 'scripts', 'postexport-fix-assets.js'), tmp], {
          encoding: 'utf8',
          stdio: 'pipe',
        })
      ).toThrow(/Disallowed font asset URL/);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('3. P2 — iOS Explore filters, layout, NYC cities, and quick wins', () => {
  it('only restricts Explore to entire-unit listings when user explicitly chooses entire_apartment', () => {
    expect(isStrictEntireApartmentSeeker(undefined, 'solo')).toBe(false);
    expect(isStrictEntireApartmentSeeker(undefined, 'with_partner')).toBe(false);
    expect(isStrictEntireApartmentSeeker(undefined, 'have_group')).toBe(false);
    expect(isStrictEntireApartmentSeeker(undefined, 'with_roommates')).toBe(false);
    expect(isStrictEntireApartmentSeeker(undefined, 'entire_apartment')).toBe(true);
    expect(isStrictEntireApartmentSeeker('entire_apartment', 'solo')).toBe(true);
    expect(isStrictEntireApartmentSeeker('room', 'entire_apartment')).toBe(false);
  });

  it('leads NYC Popular Cities with New York and all five boroughs', () => {
    expect(NYC_POPULAR_LOCATIONS.map((l) => l.label)).toEqual([
      'New York',
      'Manhattan',
      'Brooklyn',
      'Queens',
      'Bronx',
      'Staten Island',
    ]);
    expect(NYC_POPULAR_LOCATIONS.every((l) => l.city === 'New York')).toBe(true);
    const explore = read('screens/renter/ExploreScreen.tsx');
    expect(explore).toContain('NYC_POPULAR_LOCATIONS.map');
    expect(explore).not.toContain('getAllCities().slice(0, 8)');
  });

  it('measures Explore collapsible header dynamically so Sorted by Fit never overlaps', () => {
    const explore = read('screens/renter/ExploreScreen.tsx');
    expect(explore).not.toContain('const COLLAPSIBLE_HEIGHT = 190;');
    expect(explore).toContain('collapsibleHeightSV');
    // Visual polish 1227: the scroll-linked maxHeight collapse was removed entirely so the header never clips.
    expect(explore).not.toContain('maxHeight: maxH');
    const fitBar = read('components/pi/SortedByFitBar.tsx');
    expect(fitBar).toContain('/^\\d{4}-\\d{2}-\\d{2}$/.test(v)');
  });

  it('hides roommate compatibility copy on entire-unit listings with no live-in roommate', () => {
    expect(shouldShowListingCompatibility({ roomType: 'entire', hostLivesIn: false })).toBe(false);
    expect(shouldShowListingCompatibility({ roomType: 'entire_apartment', hostLivesIn: true })).toBe(false);
    expect(shouldShowListingCompatibility({ roomType: 'room', hostLivesIn: false })).toBe(false);
    expect(shouldShowListingCompatibility({ roomType: 'room', hostLivesIn: true })).toBe(true);
    expect(shouldShowListingCompatibility({ room_type: 'shared_room', host_lives_in: true })).toBe(true);

    const explore = read('screens/renter/ExploreScreen.tsx');
    expect(explore).toContain('const showMatch = shouldShowMatchScore(itemHostType) && shouldShowListingCompatibility(item);');
    expect(explore).toContain('const detailShowMatch = shouldShowMatchScore(detailHostType) && shouldShowListingCompatibility(selectedProperty);');
    expect(explore).toContain('visible={showMatchBreakdown && selectedProperty != null && shouldShowListingCompatibility(selectedProperty)}');
  });

  it('renders only one Ask Pi button on iOS Listing Detail', () => {
    const explore = read('screens/renter/ExploreScreen.tsx');
    expect(explore).toContain('<PiAskListingBreakdown');
    expect(explore).not.toContain('style={styles.askPiFab}');
  });

  it('loads iOS Host Profile stats from Supabase listings and interest_cards', () => {
    const profile = read('screens/shared/ProfileScreen.tsx');
    expect(profile).toContain("sb.from('listings').select('id, is_active, is_rented, is_paused').eq('host_id', userId)");
    expect(profile).toContain("sb.from('interest_cards').select('id', { count: 'exact', head: true }).eq('recipient_id', userId)");
  });

  it('caps web Create Listing bedrooms input to 0..20', () => {
    expect(MAX_BEDROOMS).toBe(20);
    expect(sanitizeBedroomsInput('2100')).toBe('20');
    expect(sanitizeBedroomsInput('3')).toBe('3');
    expect(sanitizeBedroomsInput('0')).toBe('0');
    expect(sanitizeBedroomsInput('-2')).toBe('2');
    expect(sanitizeBedroomsInput('abc')).toBe('');
    expect(isValidBedroomsCount('0')).toBe(true);
    expect(isValidBedroomsCount('20')).toBe(true);
    expect(isValidBedroomsCount('21')).toBe(false);
    expect(isValidBedroomsCount('2100')).toBe(false);
    expect(isValidBedroomsCount('-1')).toBe(false);
    expect(isValidBedroomsCount('')).toBe(false);

    const wcl = read('screens/web/WebCreateListingScreen.tsx');
    expect(wcl).toContain('sanitizeBedroomsInput(v)');
    expect(wcl).toContain('isValidBedroomsCount(form.bedrooms)');
  });
});

describe('4. P1 — Discover tab merge (mobile + web, aliases, per-segment privacy)', () => {
  it('merges Explore and Roommates into one Discover tab (4 renter bottom tabs)', () => {
    // CTO-168 (Errol): Rooms / Roommates / Groups / Messages; Pi in the top bar, Profile in the logo drawer.
    expect([...RENTER_TABS]).toEqual(['Discover', 'Roommates', 'Groups', 'Messages']);
    expect(RENTER_TAB_LABELS.Discover).toBe('Places');
    expect(renterTabsFor('with_roommates')).toEqual(['Discover', 'Roommates', 'Groups', 'Messages']);
    expect(renterTabsFor('have_group')).toEqual(['Discover', 'Groups', 'Messages']);
    expect(renterTabsFor('entire_apartment')).toEqual(['Discover', 'Messages']);
  });

  it('resolves /explore, /roommates, and /discover aliases cleanly with role/mode privacy gates', () => {
    expect(resolveDiscoverTab({ paramTab: 'explore', initialTab: 'roommates' })).toBe('rooms');
    expect(resolveDiscoverTab({ paramTab: 'rooms', initialTab: 'roommates' })).toBe('rooms');
    expect(resolveDiscoverTab({ paramTab: 'roommates', initialTab: 'rooms' })).toBe('roommates');
    expect(resolveDiscoverTab({ paramTab: 'ROOMS', initialTab: 'roommates' })).toBe('roommates');
    expect(resolveDiscoverTab({ paramTab: 'bogus', initialTab: 'rooms' })).toBe('rooms');
    expect(resolveDiscoverTab({ paramTab: 'roommates', wholeOnly: true })).toBe('rooms');
    expect(resolveDiscoverTab({ paramTab: 'roommates', allowRoommates: false })).toBe('rooms');

    expect(canShowRoommatesSegment({ wholeOnly: false, allowRoommates: true })).toBe(true);
    expect(canShowRoommatesSegment({ wholeOnly: true, allowRoommates: true })).toBe(false);
    expect(canShowRoommatesSegment({ wholeOnly: false, allowRoommates: false })).toBe(false);
    expect(discoverSegmentLabel('rooms')).toBe('Explore');
    expect(discoverSegmentLabel('roommates')).toBe('Roommates');
  });

  it('enforces strict per-segment Fair Housing and privacy isolation rules', () => {
    expect(DISCOVER_SEGMENT_PRIVACY_RULES.rooms.allowLiveInHostAgeGender).toBe(true);
    expect(DISCOVER_SEGMENT_PRIVACY_RULES.rooms.allowNonExemptDemographics).toBe(false);
    expect(DISCOVER_SEGMENT_PRIVACY_RULES.rooms.allowOccupationScoring).toBe(false);
    expect(DISCOVER_SEGMENT_PRIVACY_RULES.roommates.requirePeerAgeZodiacOptIn).toBe(true);
    expect(DISCOVER_SEGMENT_PRIVACY_RULES.roommates.occupationDisplayOnly).toBe(true);
    expect(DISCOVER_SEGMENT_PRIVACY_RULES.roommates.allowOccupationScoring).toBe(false);
  });

  it('wires DiscoverScreen, RenterTabNavigator, AppHeader, and App.tsx linking cleanly while preserving aliases', () => {
    const discover = read('screens/renter/DiscoverScreen.tsx');
    expect(discover).toContain('ExploreStackNavigator');
    expect(discover).toContain('RoommatesStackNavigator');
    expect(discover).toContain('canShowRoommatesSegment');
    expect(discover).toContain('DiscoverEmbedProvider');
    expect(discover).toContain('testID="discover-segment-explore"');
    expect(discover).toContain('testID="discover-segment-roommates"');

    const nav = read('navigation/RenterTabNavigator.tsx');
    expect(nav).toContain('initialRouteName="Discover"');
    expect(nav).toContain('<Tab.Screen name="Discover" component={DiscoverTab} />');
    expect(nav).toContain('<Tab.Screen name="Explore" component={ExploreTab} />');
    expect(nav).toContain('<Tab.Screen name="Roommates" component={RoommatesTab} />');

    const app = read('App.tsx');
    expect(app).toContain("WebDiscover: 'discover'");
    expect(app).toContain("WebExplore: 'explore'");
    expect(app).toContain("WebRoommates: 'roommates'");
    expect(app).toContain("Discover: 'Discover'");
  });
});
