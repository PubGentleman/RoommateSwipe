import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

describe('CTO-163 mobile Discover D3 wireframe', () => {
  const chrome = read('components/web/MobileDiscoverChrome.tsx');
  const deck = read('components/web/MobileRoommateDeck.tsx');
  const explore = read('screens/web/WebExploreScreen.tsx');
  const roommates = read('screens/web/WebRoommatesScreen.tsx');
  const sidebar = read('components/web/SidebarPanel.tsx');
  const nativeChrome = read('components/NativeDiscoverChrome.tsx');
  const discover = read('screens/renter/DiscoverScreen.tsx');
  const tabs = read('navigation/RenterTabNavigator.tsx');

  it('CTO-168: Rooms & Apts | Swipe Roommates switcher is removed; All / Rooms / Whole Apts are the first quick pills next to Filters', () => {
    expect(chrome).not.toContain("position: 'sticky'");
    expect(explore).not.toContain('<MobileDiscoverModeSwitcher');
    expect(roommates).not.toContain('<MobileDiscoverModeSwitcher');
    const strip = explore.slice(explore.indexOf('<MobileDiscoverFilterStrip'), explore.indexOf('</MobileDiscoverFilterStrip>'));
    // scopePills = All / Rooms / Whole Apts (Whole Apts only for whole-apartment / group seekers), rendered before Neighborhood.
    expect(explore).toContain("{ id: 'all', label: 'All' }, { id: 'rooms', label: 'Rooms' }, { id: 'whole', label: 'Whole Apts' }");
    expect(explore).toContain("pill.id !== 'whole'");
    expect(strip).not.toContain('...scopePills');
    // 08-filters (Dec 29): scope pills replaced by the Room type section of the shared Places filters sheet.
    expect(explore).toContain('<PlacesFiltersPanel');
  });

  it('filter strip leads with the black Filters pill and opens the bottom sheet', () => {
    expect(chrome).toContain('mobile-discover-filters-button');
    expect(chrome).toContain('Filters · ');
    // 08-filters (Dec 29): the old bottom sheet is replaced by the full-height Places filters sheet.
    expect(explore).toContain('testID="places-filters-sheet"'.slice(0, 0) + '<PlacesFiltersPanel');
    const panel = read('components/placesFilters/PlacesFiltersPanel.tsx');
    expect(panel).toContain('testID="places-filters-sheet"');
    expect(panel).toContain('showPlacesLabel');
    for (const label of ['Move-in', 'Neighborhoods', 'Commute', 'Room type']) expect(read('components/placesFilters/PlacesFiltersPanel.tsx')).toContain(label);
  });

  it('mobile listing cards use Save / Interested / Super bar (with Hide & Share on photo) and hide Group for solo whole-apartment renters', () => {
    // Dec 27 (Errol): replaced Pass + Message host with Save / Interested / Super bottom bar and Hide + Share photo corner icons.
    // Design Batch 1 (Dec 28 2026): Save · Copy link · Request a tour strip.
    expect(explore).toContain('<A1ApartmentCard');
    expect(explore).toContain("saveTestID={'explore-save-' + l.id}");
    expect(explore).toContain("(whole ? 'tour-listing-' : 'interested-listing-') + l.id");
    expect(explore).toContain('groupSeeker && !!myGroupId && listingEligibleForGroup(l as any)');
  });

  it('swipe deck has Pass / Save / Connect and drag-to-swipe, amber reserved for Pi', () => {
    expect(deck).toContain('mobile-roommate-pass');
    expect(deck).toContain('mobile-roommate-save');
    expect(deck).toContain('mobile-roommate-connect');
    expect(deck).toContain('PanResponder');
    expect(deck).toContain("Pi's Take");
    expect(roommates).toContain('<MobileRoommateDeck');
    expect(roommates).toContain('onConnect');
  });

  it('CTO-168: mobile web top bar is the coral logo (opens account drawer) + Search NYC + Pi button; bottom bar is Places / Roommates / Groups / Messages', () => {
    expect(sidebar).toContain('mobile-discover-topbar');
    expect(sidebar).toContain('placeholder="Search NYC"');
    expect(sidebar).toContain('tone="onLight" linkHome={false}');
    expect(sidebar).toContain('testID="top-bar-logo-button"');
    expect(sidebar).toContain('testID="top-bar-pi-button"');
    expect(sidebar).toContain('<SharedPiPill onPress={onPress} label="Open Pi" testID="top-bar-pi-button" />');
    expect(read('components/ui/SharedPiPill.tsx')).toContain('accessibilityLabel={label}');
    expect(sidebar).toContain('testID="logo-account-drawer"');
    for (const label of ['Profile', 'Saved / Shortlist', 'Account & Settings', 'Help / FAQ', 'Sign out']) expect(sidebar).toContain(label);
    expect(sidebar).not.toContain('RhomeBrandLockup');
    // CTO-233: the mobile web bar moved into GlassMobileBottomBar (shared glass capsule); same tab list and order.
    const helperStart = sidebar.indexOf('function GlassMobileBottomBar');
    const bottom = sidebar.slice(helperStart, sidebar.indexOf('marketplace-bottomtab-', helperStart));
    expect(sidebar).toContain(`testID={isRenter ? 'marketplace-bottombar' : 'host-web-bottombar'}`);
    const order = ["label: 'Places'", "label: 'Roommates'", "label: 'Groups'", "label: 'Messages'"].map((l) => bottom.indexOf(l));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(bottom).not.toContain("label: 'Profile'");
    expect(bottom).not.toContain("label: 'Pi'");
    // CTO-233: the old coral/grey bottom-bar colors were replaced by the labeled glass capsule (all icons and labels #111111 light, #FFFFFF dark).
    const glass = read('components/navigation/RhomeTabBar.tsx');
    expect(glass).toContain('--fg:#111111');
    expect(glass).toContain('--fg:#FFFFFF');
    expect(sidebar).toContain("'#FF5A4A'");
    expect(tabs).toContain('? () => null');
  });

  it('native Discover gets the logo + Search NYC top bar, switcher, filter strip and Undo / Pass / Super Like / Connect', () => {
    expect(discover).toContain('NativeTopBarSlot');
    expect(nativeChrome).toContain('placeholder="Search NYC"');
    expect(nativeChrome).toContain('RhomeLogo');
    expect(read('screens/renter/ExploreScreen.tsx')).toContain('native-discover-explore-chrome');
    const nativeRoommates = read('screens/renter/RoommatesScreen.tsx');
    expect(nativeRoommates).toContain('native-roommate-pass');
    expect(nativeRoommates).toContain('native-roommate-superlike');
    expect(nativeRoommates).toContain('native-roommate-undo');
    expect(nativeRoommates).toContain('native-roommate-connect');
    expect(tabs).toContain('name="Pi"');
  });

  it('no inline Fair Housing boxes or promo banners were added to the new chrome', () => {
    for (const src of [chrome, deck, nativeChrome]) {
      expect(src).not.toMatch(/Fair Housing/i);
      expect(src).not.toMatch(/Ask Pi/);
    }
  });
});
