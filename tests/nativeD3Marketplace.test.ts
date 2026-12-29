import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  NATIVE_D3_TOKENS,
  MARKETPLACE_MODE_PILLS,
  getVisibleMarketplacePills,
  computeMarketplaceGridLayout,
  formatMarketplacePrice,
  formatMarketplaceRoomKind,
  formatMarketplaceCardSubtitle,
  matchesMarketplaceSearchQuery,
  buildPlaceWithMyGroupSummary,
} from '../utils/nativeMarketplaceLayout';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('Native D3 — Facebook Marketplace & Community Hub', () => {
  it('locks D3 canvas, card, coral, and Pi coral tokens (zero violet, zero white-on-coral)', () => {
    expect(NATIVE_D3_TOKENS.canvas).toBe('#F2F3F5');
    expect(NATIVE_D3_TOKENS.surface).toBe('#FFFFFF');
    expect(NATIVE_D3_TOKENS.hairline).toBe('#E4E6EB');
    expect(NATIVE_D3_TOKENS.coral).toBe('#FF5A4A');
    expect(NATIVE_D3_TOKENS.onCoral).toBe('#111111');
    expect(NATIVE_D3_TOKENS.coralText).toBe('#C62F28');
    expect(NATIVE_D3_TOKENS.piAmber).toBe('#FFE9E6');
    expect(NATIVE_D3_TOKENS.onPiAmber).toBe('#C62F28');
    expect(NATIVE_D3_TOKENS.piAmberTint).toBe('#FFE9E6');
    expect(NATIVE_D3_TOKENS.cardRadius).toBe(16);
    expect(NATIVE_D3_TOKENS.pillRadius).toBe(999);
  });

  it('computes 2-column grid layout at 390px iPhone width with zero clipping or overflow', () => {
    const layout390 = computeMarketplaceGridLayout(390);
    expect(layout390.numColumns).toBe(2);
    expect(layout390.cardWidth).toBe(178);
    expect(layout390.photoHeight).toBe(178);
    const totalWidth =
      layout390.numColumns * layout390.cardWidth +
      (layout390.numColumns - 1) * layout390.columnGap +
      layout390.paddingHorizontal * 2;
    expect(totalWidth).toBeLessThanOrEqual(390);

    const layout320 = computeMarketplaceGridLayout(320);
    expect(layout320.numColumns).toBe(2);
    const totalWidth320 =
      layout320.numColumns * layout320.cardWidth +
      (layout320.numColumns - 1) * layout320.columnGap +
      layout320.paddingHorizontal * 2;
    expect(totalWidth320).toBeLessThanOrEqual(320);

    const layoutTablet = computeMarketplaceGridLayout(1024);
    expect(layoutTablet.numColumns).toBe(3);
  });

  it('exposes D3 mode pills and hides Rooms for whole-apartment-only seekers', () => {
    expect(MARKETPLACE_MODE_PILLS.map((p) => p.label)).toEqual([
      'All',
      'Rooms',
      'Whole Apts',
      'Pi Picks',
      'Saved',
    ]);
    expect(getVisibleMarketplacePills(false).map((p) => p.key)).toEqual([
      'all',
      'rooms',
      'whole',
      'pi',
      'saved',
    ]);
    expect(getVisibleMarketplacePills(true).map((p) => p.key)).toEqual([
      'all',
      'whole',
      'pi',
      'saved',
    ]);
  });

  it('formats listing price and compact 1-line subtitle cleanly', () => {
    expect(formatMarketplacePrice(1450)).toBe('$1,450/mo');
    expect(formatMarketplacePrice(null)).toBe('Price TBD');
    expect(formatMarketplaceRoomKind('entire')).toBe('Whole Apt');
    expect(formatMarketplaceRoomKind('shared_room')).toBe('Shared Room');
    expect(formatMarketplaceRoomKind('room')).toBe('Room');
    expect(
      formatMarketplaceCardSubtitle({ neighborhood: 'Williamsburg', roomType: 'room' }),
    ).toBe('Williamsburg · Room');
    expect(
      formatMarketplaceCardSubtitle({ neighborhood: 'Crown Hts', roomType: 'entire' }),
    ).toBe('Crown Hts · Whole Apt');
  });

  it('filters listings accurately by neighborhood, title, or address query', () => {
    const listing = {
      title: 'Sunny 2BR near L train',
      neighborhood: 'Williamsburg',
      city: 'New York',
      address: '123 Bedford Ave',
    };
    expect(matchesMarketplaceSearchQuery(listing, '')).toBe(true);
    expect(matchesMarketplaceSearchQuery(listing, 'williamsburg')).toBe(true);
    expect(matchesMarketplaceSearchQuery(listing, 'Bedford')).toBe(true);
    expect(matchesMarketplaceSearchQuery(listing, 'Astoria')).toBe(false);
  });

  it('builds factual Place-With-My-Group summaries with zero fake stats or avatars', () => {
    const solo = buildPlaceWithMyGroupSummary({
      activeGroupId: null,
      shortlistedCount: 0,
    });
    expect(solo.title).toBe('Place-With-My-Group');
    expect(solo.subtitle).toBe('Vote on places together');
    expect(solo.ctaLabel).toBe('+ Invite');
    expect(solo.hasGroup).toBe(false);
    expect(solo.memberInitials).toEqual([]);
    expect(solo.voteBadgeText).toBeNull();

    const active = buildPlaceWithMyGroupSummary({
      activeGroupId: 'grp-1',
      shortlistedCount: 2,
      tallies: {
        'l-1': { yes: 2, maybe: 0, no: 0, mine: 'yes' },
        'l-2': { yes: 1, maybe: 0, no: 0, mine: null },
      },
      memberDetails: [
        { id: 'u1', display_name: 'Priya Kapoor' },
        { id: 'u2', display_name: 'Jordan Miller' },
      ],
      listingNeighborhoodById: { 'l-1': 'Crown Hts', 'l-2': 'Astoria' },
    });
    expect(active.hasGroup).toBe(true);
    expect(active.ctaLabel).toBe('Open Group');
    expect(active.subtitle).toBe('2 places shortlisted with your group');
    expect(active.memberInitials.map((m) => m.initials)).toEqual(['PK', 'JM']);
    expect(active.voteBadgeText).toBe('2 votes on Crown Hts');
  });

  it('wires 2-column grid, search bar, mode pills, and Place-With-My-Group card into native ExploreScreen & DiscoverScreen', () => {
    const explore = read('screens/renter/ExploreScreen.tsx');
    expect(explore).toContain("useState<'grid' | 'list' | 'map'>('list')"); // Dec 27 (Errol): default back to the rich original list card
    expect(explore).toContain("numColumns={displayMode === 'grid' ? gridLayout.numColumns : 1}");
    expect(explore).toContain('<MarketplaceGridCard');
    expect(explore).toContain('<PlaceWithMyGroupCard');
    expect(explore).toContain('testID="marketplace-search-bar"');
    expect(explore).toContain('testID="marketplace-mode-pills"');
    expect(explore).not.toContain('BETA: PAYWALL & BOOSTS OFF');

    const discover = read('screens/renter/DiscoverScreen.tsx');
    expect(discover).toContain('backgroundColor: palette.coral');
    expect(discover).toContain('palette.ink');
    expect(discover).toContain('testID="discover-segment-explore"');
    expect(discover).toContain('testID="discover-segment-roommates"');

    const tabs = read('navigation/RenterTabNavigator.tsx');
    expect(tabs).toContain('useSafeAreaInsets');
  });
});
