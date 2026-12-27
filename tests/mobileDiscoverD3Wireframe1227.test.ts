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

  it('mode switcher uses Rooms & Apts | Swipe Roommates and lives in normal flow', () => {
    expect(chrome).toContain('Rooms & Apts');
    expect(chrome).toContain('Swipe Roommates');
    expect(chrome).not.toContain("position: 'sticky'");
    expect(explore).toContain('<MobileDiscoverModeSwitcher');
    expect(explore).toContain("visible={!wholeOrGroupOnly && canAccessRoute(viewerRole, 'WebRoommates')}");
  });

  it('filter strip leads with the black Filters pill and opens the bottom sheet', () => {
    expect(chrome).toContain('mobile-discover-filters-button');
    expect(chrome).toContain('Filters · ');
    expect(explore).toContain('mobile-discover-filters-sheet');
    expect(explore).toContain('Show listings');
    for (const label of ['Move-in', 'Neighborhoods', 'Commute', 'Room type']) expect(explore).toContain(label);
  });

  it('mobile listing cards use Message host and hide Group for solo whole-apartment renters', () => {
    expect(explore).toContain('Message host');
    // Dec 27 (Errol): mobile web went back to the rich original card (Pass / Message host footer).
    expect(explore).toContain("primaryTestID={'message-listing-' + l.id}");
    expect(explore).toContain('groupSeeker && myGroupId && groupEligible');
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

  it('mobile web top bar is the original coral logo plus Search NYC, bottom bar is the 5-tab D3 bar', () => {
    expect(sidebar).toContain('mobile-discover-topbar');
    expect(sidebar).toContain('placeholder="Search NYC"');
    expect(sidebar).toContain('<WebBrandLogo height={30} tone="onLight" />');
    expect(sidebar).not.toContain('RhomeBrandLockup');
    for (const label of ["label: 'Discover'", "label: 'Pi'", "label: 'Groups'", "label: 'Messages'", "label: 'Profile'"]) expect(sidebar).toContain(label);
    expect(sidebar).toContain("'#C62F28'");
    expect(sidebar).toContain("'#FF5A4A'");
    expect(tabs).toContain('? () => null');
  });

  it('native Discover gets the logo + Search NYC top bar, switcher, filter strip and Pass / Save / Connect', () => {
    expect(discover).toContain('NativeTopBarSlot');
    expect(nativeChrome).toContain('placeholder="Search NYC"');
    expect(nativeChrome).toContain('RhomeLogo');
    expect(read('screens/renter/ExploreScreen.tsx')).toContain('native-discover-explore-chrome');
    const nativeRoommates = read('screens/renter/RoommatesScreen.tsx');
    expect(nativeRoommates).toContain('native-roommate-pass');
    expect(nativeRoommates).toContain('native-roommate-save');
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
