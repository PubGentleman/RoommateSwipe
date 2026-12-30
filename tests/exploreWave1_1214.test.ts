import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const read = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8');

describe('Explore Wave 1 (CTO-64)', () => {
  const s = read('screens/renter/ExploreScreen.tsx');
  const w = read('screens/web/WebExploreScreen.tsx');
  it('For You is cut on phone and web', () => {
    expect(s).not.toContain('accessibilityLabel="For You"');
    expect(w).toContain("{(['all', 'saved'] as const).map((t) => (");
  });
  it('Lease/Sublet chips appear once; room chips hidden for whole-apartment renters', () => {
    const quick = s.slice(s.indexOf('const QUICK_FILTERS'), s.indexOf('const LISTING_TYPE_CHIPS'));
    expect(quick).not.toContain("key: 'lease'");
    expect(quick).not.toContain("key: 'sublet'");
    // 08-filters (Dec 29): the old sheet's unit-type chips are replaced by Room type in the shared Places filters sheet.
    expect(read('components/placesFilters/PlacesFiltersPanel.tsx')).toContain('Room type');
    expect(s).toContain('leaseTypeFilter.includes(leaseKindOf((p as any).propertyType))');
  });
  it('Saved syncs with saved_listings (server) on load and on toggle', () => {
    expect(s).toContain('await getSavedListingIds(user.id)');
    expect(s).toContain('await saveListing(user.id, id);');
    expect(s).toContain('await unsaveListing(user.id, id);');
  });
  it('web search placeholder only promises what search does; map honors focusListingId', () => {
    expect(w).not.toContain('zip codes');
    expect(w).toContain('(route.params as any)?.focusListingId');
    expect(w).toContain('center={focusCenter}');
  });
  it('Ask Pi button uses the Rhome coral pill (violet retired) and renders once on Listing Detail', () => {
    const piBtn = read('components/pi/PiAskListingBreakdown.tsx');
    expect(piBtn).toContain("backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FF5A4A'");
    // Dec 27 2026: D3 cleanup removed the black keyline from the amber Ask Pi button.
    expect(piBtn).not.toContain("borderColor: '#111111'");
    expect(piBtn).not.toContain("#FFB000");
    expect(s).toContain('<PiAskListingBreakdown');
    expect(s).not.toContain('style={styles.askPiFab}');
  });
});
