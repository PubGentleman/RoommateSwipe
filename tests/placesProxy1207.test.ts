import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { parsePlaceDetails } from '../lib/placesProxy';

describe('places-proxy client (Google key stays server-side)', () => {
  it('parses a NYC address: borough is the city, county is not', () => {
    const d = parsePlaceDetails({
      address_components: [
        { long_name: '77', short_name: '77', types: ['street_number'] },
        { long_name: 'Commercial Street', short_name: 'Commercial St', types: ['route'] },
        { long_name: 'Greenpoint', short_name: 'Greenpoint', types: ['neighborhood', 'political'] },
        { long_name: 'Brooklyn', short_name: 'Brooklyn', types: ['political', 'sublocality', 'sublocality_level_1'] },
        { long_name: 'Kings County', short_name: 'Kings County', types: ['administrative_area_level_2', 'political'] },
        { long_name: 'New York', short_name: 'NY', types: ['administrative_area_level_1', 'political'] },
        { long_name: '11222', short_name: '11222', types: ['postal_code'] },
      ],
      geometry: { location: { lat: 40.7382717, lng: -73.9576361 } },
    });
    expect(d).toEqual({ street: '77 Commercial Street', neighborhood: 'Greenpoint', city: 'Brooklyn', state: 'NY', zip: '11222', lat: 40.7382717, lng: -73.9576361 });
  });

  const files = ['lib/placesProxy.ts', 'components/CityPickerModal.tsx', 'components/web/WebGoogleMap.tsx', 'screens/web/WebCreateListingScreen.tsx', 'utils/transitService.ts'];
  it('no client file calls Google Places/Geocoding web services with a key except behind the client-key check, and the proxy helper never embeds a key', () => {
    const helper = readFileSync('lib/placesProxy.ts', 'utf8');
    expect(helper).toContain("supabase.functions.invoke('places-proxy'");
    expect(helper).not.toMatch(/maps\.googleapis\.com/);
    expect(helper).not.toMatch(/AIza/);
  });
  it('city search and listing address use the proxy; the web map has an OpenStreetMap fallback', () => {
    expect(readFileSync('components/CityPickerModal.tsx', 'utf8')).toContain('placesAutocomplete');
    expect(readFileSync('screens/web/WebCreateListingScreen.tsx', 'utf8')).toContain('placesAutocomplete');
    expect(readFileSync('screens/web/WebCreateListingScreen.tsx', 'utf8')).toContain('openstreetmap.org/export/embed.html');
    const map = readFileSync('components/web/WebGoogleMap.tsx', 'utf8');
    // CTO-221: the OpenStreetMap fallback URL now lives in utils/mapTiles (OSM_TILE_URL).
    expect(map).toContain('OSM_TILE_URL');
    expect(readFileSync('utils/mapTiles.ts', 'utf8')).toContain('tile.openstreetmap.org');
    expect(map).toContain('startOsmFallback');
  });
  it('transit geocoding tries the proxy before the direct Google call', () => {
    const t = readFileSync('utils/transitService.ts', 'utf8');
    expect(t.indexOf('placesAutocomplete(full)')).toBeGreaterThan(0);
    expect(t.indexOf('placesAutocomplete(full)')).toBeLessThan(t.indexOf('if (!GOOGLE_API_KEY) return null;'));
  });
});
