import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// The real default is read separately; the mocked module lets each test switch the one constant.
const flag = vi.hoisted(() => ({ value: null as boolean | null }));
vi.mock('../utils/placesFilters/hostFilters', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/placesFilters/hostFilters')>();
  return {
    get HOST_FILTERS_ENABLED() {
      return flag.value ?? actual.HOST_FILTERS_ENABLED;
    },
  };
});
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

import * as hostFilters from '../utils/placesFilters/hostFilters';
import { AllSections } from '../components/placesFilters/PlacesFiltersPanel';
import { countActivePlacesFilters, resetPlacesFilters, sanitizePlacesFilters } from '../utils/placesFilters/model';
import { placesFilterChips } from '../utils/placesFilters/chips';
import { buildPlacesRpcFilters } from '../utils/placesFilters/query';
import { listingMatchesPlacesFilters, type PlacesListingRow } from '../utils/placesFilters/matcher';
import { hasPlacesFilterParams, parsePlacesFiltersFromSearch, placesFiltersToSavedSearch, writePlacesFiltersToSearch } from '../utils/placesFilters/url';
import { placesFiltersFromSavedSearch } from '../utils/placesFilters/listingAdapters';

const listing: PlacesListingRow = { id: 'a', title: 'Sunny loft', rent: 2000, bedrooms: 1, host_type: 'individual', average_rating: 2 };

function renderPanel() {
  return renderToStaticMarkup(createElement(AllSections, {
    d: resetPlacesFilters(), patch: () => undefined, setAmenity: () => undefined, compact: false, hasCommute: false,
  }));
}

beforeEach(() => { flag.value = null; });

describe('HOST_FILTERS_ENABLED', () => {
  it('defaults to true', async () => {
    const actual = await vi.importActual<typeof import('../utils/placesFilters/hostFilters')>('../utils/placesFilters/hostFilters');
    expect(actual.HOST_FILTERS_ENABLED).toBe(true);
    expect(hostFilters.HOST_FILTERS_ENABLED).toBe(true);
    expect(renderPanel()).toContain('Min host rating');
  });

  describe.each([true, false])('when HOST_FILTERS_ENABLED is %s', (enabled) => {
    it('shows or removes the Host section', () => {
      flag.value = enabled;
      const html = renderPanel();
      expect(html).toContain('Amenities');
      for (const text of ['Host type', 'Min host rating']) {
        if (enabled) expect(html).toContain(text);
        else expect(html).not.toContain(text);
      }
    });

    it('keeps or ignores host filters everywhere else', () => {
      flag.value = enabled;
      const raw = { hostType: 'landlord', minHostRating: 4, petsOk: true };
      const s = sanitizePlacesFilters(raw);
      const fromUrl = parsePlacesFiltersFromSearch('?hostType=landlord&minHostRating=4&petFriendly=1');
      const fromSaved = placesFiltersFromSavedSearch({ hostType: 'landlord', minHostRating: 4, petFriendly: true });
      for (const f of [s, fromUrl, fromSaved]) {
        expect(f.hostType).toBe(enabled ? 'landlord' : 'any');
        expect(f.minHostRating).toBe(enabled ? 4 : null);
        expect(f.petsOk).toBe(true);
      }
      const direct = { ...resetPlacesFilters(), hostType: 'landlord', minHostRating: 4 } as typeof s;
      expect(countActivePlacesFilters(s)).toBe(enabled ? 3 : 1);
      expect(placesFilterChips(direct).map((c) => c.key)).toEqual(enabled ? ['hostType', 'minHostRating'] : []);
      const rpc = buildPlacesRpcFilters(direct);
      if (enabled) expect(rpc).toEqual({ host_type: 'landlord', min_host_rating: 4 });
      else expect(rpc).toEqual({});
      expect(listingMatchesPlacesFilters(listing, direct)).toBe(!enabled);

      const written = new URLSearchParams(writePlacesFiltersToSearch('?q=soho&hostType=agent&minHostRating=3', direct));
      expect(written.get('q')).toBe('soho');
      expect(written.get('hostType')).toBe(enabled ? 'landlord' : null);
      expect(written.get('minHostRating')).toBe(enabled ? '4' : null);
      expect(hasPlacesFilterParams('?hostType=landlord')).toBe(enabled);
      const saved = placesFiltersToSavedSearch(direct);
      expect('hostType' in saved).toBe(enabled);
      expect('minHostRating' in saved).toBe(enabled);
    });
  });
});
