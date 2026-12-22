import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  ACTIVE_LAUNCH_CITIES,
  DEFAULT_FALLBACK_CITY,
  cityFromCoordinates,
  normalizeCityName,
  resolveBrowseCity,
  cityNamedInSearch,
  recordInBrowseCity,
  storedCityValuesFor,
} from '../constants/launchCities';
import {
  browseCityForPosition,
  detectBrowsingCityOnce,
  getGeoCityState,
  resetGeoCityForTests,
  setManualBrowseCity,
  getManualBrowseCity,
  effectiveBrowseCity,
  type PositionResult,
} from '../utils/geoCity';

const COORDS = {
  Manhattan: [40.7580, -73.9855],
  Brooklyn: [40.6782, -73.9442],
  Queens: [40.7282, -73.7949],
  Bronx: [40.8448, -73.8648],
  StatenIsland: [40.5795, -74.1502],
  Miami: [25.7617, -80.1918],
  LosAngeles: [34.0522, -118.2437],
  Chicago: [41.8781, -87.6298],
  Austin: [30.2672, -97.7431],
  Boston: [42.3601, -71.0589],
  SanFrancisco: [37.7749, -122.4194],
  Atlanta: [33.7490, -84.3880],
  Philadelphia: [39.9526, -75.1652],
  WashingtonDC: [38.9072, -77.0369],
  Seattle: [47.6062, -122.3321],
  HobokenNJ: [40.7453, -74.0279],
  MidOcean: [0.0, -30.0],
} as const;

const ok = (c: readonly [number, number] | readonly number[]): PositionResult => ({ status: 'ok', latitude: c[0], longitude: c[1] });

beforeEach(() => {
  resetGeoCityForTests();
  setManualBrowseCity(undefined);
});

describe('launch city config', () => {
  it('beta is NYC only with New York as the fallback', () => {
    expect([...ACTIVE_LAUNCH_CITIES]).toEqual(['New York']);
    expect(DEFAULT_FALLBACK_CITY).toBe('New York');
  });

  it('normalizes boroughs and nicknames', () => {
    for (const b of ['Manhattan', 'Brooklyn', 'Queens', 'Bronx', 'The Bronx', 'Staten Island', 'NYC', 'New York City', 'brooklyn, ny', 'Brooklyn, NY']) {
      expect(normalizeCityName(b)).toBe('New York');
    }
    expect(normalizeCityName('miami')).toBe('Miami');
    expect(normalizeCityName('Washington')).toBe('Washington DC');
    expect(normalizeCityName('')).toBe('');
  });
});

describe('coordinates -> city (offline boxes)', () => {
  it.each(['Manhattan', 'Brooklyn', 'Queens', 'Bronx', 'StatenIsland'] as const)('%s resolves to New York', (b) => {
    expect(cityFromCoordinates(COORDS[b][0], COORDS[b][1])).toBe('New York');
  });

  it.each([
    ['Miami', 'Miami'], ['LosAngeles', 'Los Angeles'], ['Chicago', 'Chicago'], ['Austin', 'Austin'],
    ['Boston', 'Boston'], ['SanFrancisco', 'San Francisco'], ['Atlanta', 'Atlanta'], ['Philadelphia', 'Philadelphia'],
    ['WashingtonDC', 'Washington DC'], ['Seattle', 'Seattle'],
  ] as const)('%s resolves to %s', (k, city) => {
    expect(cityFromCoordinates(COORDS[k][0], COORDS[k][1])).toBe(city);
  });

  it('unknown or invalid coordinates resolve to null', () => {
    expect(cityFromCoordinates(COORDS.MidOcean[0], COORDS.MidOcean[1])).toBeNull();
    expect(cityFromCoordinates(NaN, 10)).toBeNull();
    expect(cityFromCoordinates(120, 10)).toBeNull();
    expect(cityFromCoordinates(0, 0)).toBeNull();
    expect(cityFromCoordinates(undefined, undefined)).toBeNull();
  });
});

describe('browsing rule', () => {
  it('NYC boroughs -> New York during the NYC beta', async () => {
    for (const b of ['Manhattan', 'Brooklyn', 'Queens', 'Bronx', 'StatenIsland'] as const) {
      const r = await browseCityForPosition(ok(COORDS[b]));
      expect(r.browseCity).toBe('New York');
      expect(r.detectedCity).toBe('New York');
    }
  });

  it('Miami with NYC-only launch cities falls back to New York (detected Miami is remembered)', async () => {
    const r = await browseCityForPosition(ok(COORDS.Miami));
    expect(r.detectedCity).toBe('Miami');
    expect(r.browseCity).toBe('New York');
  });

  it("Miami when 'Miami' is a launch city resolves to Miami", async () => {
    const r = await browseCityForPosition(ok(COORDS.Miami), { activeCities: ['New York', 'Miami'] });
    expect(r.browseCity).toBe('Miami');
    // NYC users still get NYC after expansion.
    expect((await browseCityForPosition(ok(COORDS.Brooklyn), { activeCities: ['New York', 'Miami'] })).browseCity).toBe('New York');
    // Other non-launch cities still fall back.
    expect((await browseCityForPosition(ok(COORDS.Chicago), { activeCities: ['New York', 'Miami'] })).browseCity).toBe('New York');
  });

  it('resolveBrowseCity handles aliases', () => {
    expect(resolveBrowseCity('Brooklyn')).toBe('New York');
    expect(resolveBrowseCity('Miami Beach', ['New York', 'Miami'])).toBe('Miami');
    expect(resolveBrowseCity(null)).toBe('New York');
  });

  it.each(['denied', 'timeout', 'unavailable', 'error'] as const)('%s falls back to New York', async (status) => {
    const r = await browseCityForPosition({ status });
    expect(r.browseCity).toBe('New York');
    expect(r.detectedCity).toBeNull();
  });

  it('out-of-range / invalid coordinates fall back to New York', async () => {
    expect((await browseCityForPosition({ status: 'ok', latitude: 95, longitude: 0 })).browseCity).toBe('New York');
    expect((await browseCityForPosition({ status: 'ok', latitude: undefined, longitude: undefined })).browseCity).toBe('New York');
    expect((await browseCityForPosition(ok(COORDS.MidOcean))).browseCity).toBe('New York');
  });

  it('uses reverse geocode only when the boxes do not know the spot', async () => {
    const reverse = vi.fn(async () => 'Miami');
    const known = await browseCityForPosition(ok(COORDS.Miami), { reverseGeocode: reverse });
    expect(reverse).not.toHaveBeenCalled();
    expect(known.browseCity).toBe('New York');
    // Hoboken NJ is outside the NYC boxes: reverse geocode says Hoboken, not a launch city -> New York.
    const hj = vi.fn(async () => 'Hoboken');
    expect((await browseCityForPosition(ok(COORDS.HobokenNJ), { reverseGeocode: hj })).browseCity).toBe('New York');
    expect(hj).toHaveBeenCalledTimes(1);
    // A reverse-geocoded launch city counts once that city is live.
    const rm = vi.fn(async () => 'Miami Beach');
    expect((await browseCityForPosition({ status: 'ok', latitude: 25.5, longitude: -80.3 }, { reverseGeocode: rm, activeCities: ['New York', 'Miami'] })).browseCity).toBe('Miami');
    // Reverse geocode failure is harmless.
    const bad = vi.fn(async () => { throw new Error('nope'); });
    expect((await browseCityForPosition(ok(COORDS.MidOcean), { reverseGeocode: bad })).browseCity).toBe('New York');
  });
});

describe('session detection', () => {
  it('runs the position lookup once per session', async () => {
    const getPosition = vi.fn(async () => ok(COORDS.Miami));
    const [a, b] = await Promise.all([
      detectBrowsingCityOnce({ getPosition }),
      detectBrowsingCityOnce({ getPosition }),
    ]);
    await detectBrowsingCityOnce({ getPosition });
    expect(getPosition).toHaveBeenCalledTimes(1);
    expect(a.browseCity).toBe('New York');
    expect(b.browseCity).toBe('New York');
    expect(getGeoCityState().detectedCity).toBe('Miami');
  });

  it('a position lookup that throws or never answers falls back to New York', async () => {
    const t = await browseCityForPosition({ status: 'timeout' });
    expect(t.browseCity).toBe('New York');
    const s = await detectBrowsingCityOnce({ getPosition: async () => { throw new Error('boom'); } });
    expect(s.browseCity).toBe('New York');
    resetGeoCityForTests();
    const hung = await detectBrowsingCityOnce({ getPosition: () => new Promise(() => {}), timeoutMs: 10 });
    expect(hung.browseCity).toBe('New York');
    expect(hung.outcome).toBe('timeout');
  });

  it('starts on New York before location resolves (never blocks first render)', () => {
    expect(getGeoCityState().browseCity).toBe('New York');
  });
});

describe('manual city override', () => {
  it('manual choice is preserved and never clobbered by a late geolocation result', async () => {
    let deliver: (p: PositionResult) => void = () => {};
    const pending = detectBrowsingCityOnce({ getPosition: () => new Promise<PositionResult>((res) => { deliver = res; }) });
    // Renter searches Miami while location is still being read.
    setManualBrowseCity('Miami');
    expect(effectiveBrowseCity()).toBe('Miami');
    await new Promise((r) => setTimeout(r, 0));
    deliver(ok(COORDS.Brooklyn));
    await pending;
    expect(getGeoCityState().browseCity).toBe('New York');
    expect(effectiveBrowseCity()).toBe('Miami');
    expect(getManualBrowseCity()).toBe('Miami');
  });

  it('clearing the city manually (show all) is also kept', async () => {
    setManualBrowseCity(null);
    await detectBrowsingCityOnce({ getPosition: async () => ok(COORDS.Manhattan) });
    expect(effectiveBrowseCity()).toBeNull();
  });

  it('without a manual choice the geolocation default is used; borough picks normalize', async () => {
    await detectBrowsingCityOnce({ getPosition: async () => ok(COORDS.Queens) });
    expect(effectiveBrowseCity()).toBe('New York');
    setManualBrowseCity('Brooklyn');
    expect(effectiveBrowseCity()).toBe('New York');
    setManualBrowseCity(undefined);
    expect(effectiveBrowseCity()).toBe('New York');
  });

  it('recognizes a typed city search but not a neighborhood', () => {
    expect(cityNamedInSearch('Miami')).toBe('Miami');
    expect(cityNamedInSearch('miami, fl')).toBe('Miami');
    expect(cityNamedInSearch('Miami FL')).toBe('Miami');
    expect(cityNamedInSearch('in Chicago')).toBe('Chicago');
    expect(cityNamedInSearch('New York City')).toBe('New York');
    expect(cityNamedInSearch('Brooklyn')).toBe('New York');
    expect(cityNamedInSearch('Williamsburg')).toBeNull();
    expect(cityNamedInSearch('Miami Beach boardwalk')).toBeNull();
    expect(cityNamedInSearch('')).toBeNull();
  });
});

describe('records in the browse city', () => {
  it('NYC includes borough spellings; records without a city are kept', () => {
    for (const c of ['New York', 'Brooklyn', 'Queens', 'Brooklyn, NY', 'The Bronx', 'Manhattan']) expect(recordInBrowseCity(c, 'New York')).toBe(true);
    expect(recordInBrowseCity('Miami', 'New York')).toBe(false);
    expect(recordInBrowseCity(null, 'New York')).toBe(true);
    expect(recordInBrowseCity('Brooklyn', 'Miami')).toBe(false);
    expect(recordInBrowseCity('Miami', null)).toBe(true);
    expect(storedCityValuesFor('New York')).toContain('Brooklyn');
    expect(storedCityValuesFor('Miami')).toEqual(['Miami']);
  });
});

describe('wiring', () => {
  const read = (p: string) => readFileSync(p, 'utf8');
  it('native city context defaults from geolocation and keeps manual choices', () => {
    const src = read('contexts/CityContext.tsx');
    expect(src).toContain('detectBrowsingCityOnce()');
    expect(src).toContain('setManualBrowseCity(next)');
    expect(src).toContain('getGeoCityState().browseCity || DEFAULT_FALLBACK_CITY');
  });
  it('web Explore and Roommates use the browsing city', () => {
    expect(read('screens/web/WebExploreScreen.tsx')).toContain('useBrowseCity()');
    expect(read('screens/web/WebRoommatesScreen.tsx')).toContain('useBrowseCity()');
  });
  it('adds no native module and leaves host NYC-only listing rules alone', () => {
    const pkg = JSON.parse(read('package.json'));
    expect(pkg.dependencies['expo-location']).toBeTruthy();
    expect(read('utils/geoCity.ts')).toContain("import('expo-location')");
    expect(read('utils/nycAddress.ts')).not.toContain('launchCities');
  });
});
