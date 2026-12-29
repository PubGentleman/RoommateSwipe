import {
  laundryNominatimUrl, parseLaundryNominatim, parseOsmApiLaundry, separatePins, showTransitOverride,
} from '../utils/locationMiniMap';
import { haversineMeters as haversine } from '../utils/areaSpotlight';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  PLACES_CACHE_TTL_MS, parkNearestPoint, petCategoryVisibility, visiblePlaceCategories, PLACES_LOAD_ERROR, decodePlacesCache, emptyPlaces, encodePlacesCache, fitZoom, miniMapPhotonToOverpass,
  miniMapWalkMinutes, nearbyBusRoutes, parseMiniMapElements, placesCacheKey, projectPx, rankMiniMapPlaces, tilesForView,
  toViewPx, toggleMiniMapCategory,
} from '../utils/locationMiniMap';
import { clearMiniMapMemoryCache, fetchMiniMapPlaces, lookupMiniMapPlaces } from '../services/locationMiniMapService';

const HOME = { lat: 40.7200173, lng: -73.9541559 };
const photon = (features: any[]) => ({ type: 'FeatureCollection', features });
const feat = (name: string | null, key: string, value: string, lat: number, lng: number, street?: string) => ({
  geometry: { coordinates: [lng, lat] }, properties: { name, osm_key: key, osm_value: value, street },
});

describe('walk minutes', () => {
  it('uses max(1, round(meters / 80))', () => {
    expect(miniMapWalkMinutes(0)).toBe(1);
    expect(miniMapWalkMinutes(30)).toBe(1);
    expect(miniMapWalkMinutes(126.9)).toBe(2);
    expect(miniMapWalkMinutes(379)).toBe(5);
    expect(miniMapWalkMinutes(567.3)).toBe(7);
    expect(miniMapWalkMinutes(1045)).toBe(13);
  });
});

describe('category toggles', () => {
  it('toggles on and off and keeps display order', () => {
    expect(toggleMiniMapCategory(['transit'], 'laundry')).toEqual(['transit', 'laundry']);
    expect(toggleMiniMapCategory(['transit', 'laundry'], 'groceries')).toEqual(['transit', 'groceries', 'laundry']);
    expect(toggleMiniMapCategory(['transit'], 'transit')).toEqual([]);
  });
});

describe('category parsing', () => {
  it('classifies OSM tags into mini map categories', () => {
    const raw = parseMiniMapElements({ elements: [
      { lat: 40.7193, lon: -73.953, tags: { amenity: 'restaurant', name: "Gus and Marty's" } },
      { lat: 40.72, lon: -73.954, tags: { amenity: 'cafe', name: 'The Bean' } },
      { lat: 40.72, lon: -73.954, tags: { amenity: 'pub', name: 'The Bedford' } },
      { lat: 40.72, lon: -73.954, tags: { shop: 'supermarket', name: 'Midoriya' } },
      { lat: 40.72, lon: -73.954, tags: { shop: 'convenience', name: 'Corner Bodega' } },
      { lat: 40.72, lon: -73.954, tags: { shop: 'laundry', name: 'Celsious' } },
      { lat: 40.72, lon: -73.954, tags: { shop: 'dry_cleaning', name: 'Sew Top Cleaners' } },
      { lat: 40.72, lon: -73.954, tags: { leisure: 'park', name: 'McCarren Park' } },
    ] });
    expect(raw.map((p) => p.category + ':' + p.name)).toEqual([
      "restaurants:Gus and Marty's", 'cafes:The Bean', 'bars:The Bedford', 'groceries:Midoriya', 'laundry:Celsious', 'laundry:Sew Top Cleaners', 'parks:McCarren Park',
    ]);
  });

  it('keeps unnamed laundromats with a neutral label', () => {
    const raw = parseMiniMapElements({ elements: [
      { lat: 40.72, lon: -73.954, tags: { shop: 'laundry', self_service: 'yes' } },
      { lat: 40.721, lon: -73.954, tags: { shop: 'laundry', 'addr:street': 'Driggs Avenue' } },
      { lat: 40.722, lon: -73.954, tags: { shop: 'laundry' } },
    ] });
    expect(raw.map((p) => p.name)).toEqual(['Laundromat', 'Laundromat', 'Laundromat']);
  });

  it('converts Photon GeoJSON, keeping unnamed laundries and dropping other unnamed places', () => {
    const conv = miniMapPhotonToOverpass(photon([
      feat("Gus and Marty's", 'amenity', 'restaurant', 40.7193, -73.953),
      feat(null, 'amenity', 'restaurant', 40.719, -73.953),
      feat(null, 'shop', 'laundry', 40.721, -73.955, 'Driggs Avenue'),
    ]));
    expect(conv?.elements.length).toBe(2);
    const raw = parseMiniMapElements(conv);
    expect(raw.map((p) => p.category + ':' + p.name)).toEqual(["restaurants:Gus and Marty's", 'laundry:Laundromat']);
    expect(miniMapPhotonToOverpass({})).toBeNull();
  });

  it('ranks nearest first, within a 10-minute walk, max 5, deduped', () => {
    const mk = (name: string, dLat: number) => ({ category: 'restaurants' as const, name, lat: HOME.lat + dLat, lng: HOME.lng });
    const ranked = rankMiniMapPlaces(HOME, [mk('Far', 0.02), mk('C', 0.003), mk('A', 0.001), mk('A', 0.0012), mk('B', 0.002), mk('D', 0.004), mk('E', 0.005), mk('F', 0.006)]);
    expect(ranked.restaurants.map((p) => p.name)).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
    expect(ranked.restaurants[0].walkMin).toBeGreaterThanOrEqual(1);
    expect(rankMiniMapPlaces(HOME, [mk('Far', 0.02)]).restaurants).toEqual([]);
  });
});

describe('cache', () => {
  it('round trips and expires after 7 days', () => {
    const places = emptyPlaces();
    places.cafes.push({ category: 'cafes', name: 'The Bean', lat: 40.72, lng: -73.95, walkMin: 1 });
    const now = 1_800_000_000_000;
    const raw = encodePlacesCache(places, now);
    expect(decodePlacesCache(raw, now + 1000)?.cafes[0].name).toBe('The Bean');
    expect(decodePlacesCache(raw, now + PLACES_CACHE_TTL_MS + 1)).toBeNull();
    expect(decodePlacesCache('not json', now)).toBeNull();
    expect(decodePlacesCache(JSON.stringify({ at: now, places: {} }), now)).toBeNull();
  });

  it('keys by listing id, else by rounded point', () => {
    expect(placesCacheKey('abc', HOME)).toBe('rhome.locationMiniMap.v3.id.abc');
    expect(placesCacheKey(null, HOME)).toBe('rhome.locationMiniMap.v3.pt.40.7200,-73.9542');
  });

  it('serves the second call from cache without refetching', async () => {
    clearMiniMapMemoryCache();
    await AsyncStorage.removeItem(placesCacheKey('cache-test', HOME));
    const fetchFn = vi.fn(async (url: string) => ({ ok: true, json: async () => url.includes('nominatim') ? [] : photon([feat('The Bean', 'amenity', 'cafe', 40.7201, -73.9542)]) }));
    const a = await fetchMiniMapPlaces('cache-test', HOME, fetchFn as any);
    expect(a.ok).toBe(true);
    expect(a.places?.cafes[0].name).toBe('The Bean');
    const calls = fetchFn.mock.calls.length;
    clearMiniMapMemoryCache();
    const b = await fetchMiniMapPlaces('cache-test', HOME, fetchFn as any);
    expect(b.source).toBe('cache');
    expect(fetchFn.mock.calls.length).toBe(calls);
  });
});

describe('failure handling', () => {
  beforeEach(() => clearMiniMapMemoryCache());

  it('falls back to Overpass mirrors when Photon fails', async () => {
    const fetchFn = vi.fn(async (url: string) => {
      if (url.includes('photon')) throw new Error('photon down');
      return { ok: true, json: async () => ({ elements: [{ lat: 40.7201, lon: -73.9542, tags: { shop: 'supermarket', name: 'Midoriya' } }] }) };
    });
    const r = await lookupMiniMapPlaces(HOME, fetchFn as any, { overpassBudgetMs: 3000 });
    expect(r.ok).toBe(true);
    expect(r.source).toBe('overpass');
    expect(r.places?.groceries[0].name).toBe('Midoriya');
  });

  it('reports failure when every source fails, and does not cache it', async () => {
    const fetchFn = vi.fn(async () => { throw new Error('offline'); });
    const r = await fetchMiniMapPlaces('fail-test', HOME, fetchFn as any);
    expect(r).toEqual({ ok: false, places: null });
    expect(await AsyncStorage.getItem(placesCacheKey('fail-test', HOME))).toBeNull();
    expect(PLACES_LOAD_ERROR).toBe("Couldn't load nearby places");
  });

  it('uses partial Photon results when Overpass also fails', async () => {
    let n = 0;
    const fetchFn = vi.fn(async (url: string) => {
      if (!url.includes('photon')) throw new Error('overpass down');
      n++;
      if (url.includes('shop%3Alaundry') || url.includes('shop:laundry')) throw new Error('one group down');
      return { ok: true, json: async () => photon([feat('The Bean', 'amenity', 'cafe', 40.7201, -73.9542)]) };
    });
    const r = await lookupMiniMapPlaces(HOME, fetchFn as any, { overpassBudgetMs: 2000 });
    expect(n).toBeGreaterThan(0);
    expect(r.ok).toBe(true);
    expect(r.places?.cafes[0].name).toBe('The Bean');
  });
});

describe('bus routes and map math', () => {
  it('lists the nearest stop per route within a 5-minute walk', () => {
    const data = { routes: ['B62', 'B48', 'B32'], stops: [
      [40.72022, -73.95508, [0]], [40.71903, -73.95438, [0]], [40.71941, -73.95022, [1]], [40.72212, -73.95769, [2]], [40.75, -73.95, [2]],
    ] as Array<[number, number, number[]]> };
    const out = nearbyBusRoutes(HOME, data);
    expect(out.map((b) => b.route + ' ' + b.walkMin)).toEqual(['B62 1', 'B48 4', 'B32 5']);
    expect(nearbyBusRoutes(HOME, null)).toEqual([]);
  });

  it('projects the listing to the center and covers the view with tiles', () => {
    const view = { zoom: 15, center: HOME, width: 360, height: 220 };
    const c = toViewPx(HOME, view);
    expect(Math.round(c.x)).toBe(180);
    expect(Math.round(c.y)).toBe(110);
    const tiles = tilesForView(view);
    expect(tiles.length).toBeGreaterThanOrEqual(4);
    expect(tiles.every((t) => t.url.startsWith('https://tile.openstreetmap.org/15/'))).toBe(true);
    const z = fitZoom(HOME, [{ lat: 40.72463, lng: -73.95128 }], 360, 220);
    const p = toViewPx({ lat: 40.72463, lng: -73.95128 }, { zoom: z, center: HOME, width: 360, height: 220 });
    expect(p.y).toBeGreaterThanOrEqual(0);
    expect(projectPx(HOME, 0).x).toBeGreaterThan(0);
  });
});

describe('parks, dog parks and vets', () => {
  it('parses parks, dog parks and veterinarians',
    () => {
      const raw = parseMiniMapElements({ elements: [
        { lat: 40.7212, lon: -73.9529, tags: { leisure: 'park', name: 'McCarren Park' }, bounds: { minlat: 40.7189, minlon: -73.9559, maxlat: 40.7233, maxlon: -73.9487 } },
        { lat: 40.719, lon: -73.95, tags: { leisure: 'dog_park', name: 'McCarren Dog Run' } },
        { lat: 40.719, lon: -73.951, tags: { leisure: 'dog_park' } },
        { lat: 40.72, lon: -73.953, tags: { amenity: 'veterinary', name: 'Williamsburg Vet' } },
      ] });
      expect(raw.map((p) => p.category + ':' + p.name)).toEqual(['parks:McCarren Park', 'dogparks:McCarren Dog Run', 'dogparks:Dog park', 'vets:Williamsburg Vet']);
    });

  it('measures a park walk to its nearest edge, and 0 when inside', () => {
    const park = { category: 'parks' as const, name: 'McCarren Park', lat: 40.7211592, lng: -73.9528793, bounds: { minlon: -73.9558801, maxlat: 40.7233443, maxlon: -73.9486541, minlat: 40.7188867 } };
    const SOUTH = { lat: 40.7175, lng: -73.9525 };
    const edge = parkNearestPoint(SOUTH, park);
    expect(edge.meters).toBeLessThan(haversine(SOUTH, park));
    expect(edge.meters).toBeGreaterThan(0);
    expect(edge.at.lat).toBeCloseTo(40.7188867, 6);
    expect(parkNearestPoint({ lat: 40.721, lng: -73.952 }, park).meters).toBe(0);
    const square = { ...park, bounds: undefined, geometry: [{ lat: 40.7210, lng: -73.9530 }, { lat: 40.7210, lng: -73.9520 }, { lat: 40.7220, lng: -73.9520 }, { lat: 40.7220, lng: -73.9530 }, { lat: 40.7210, lng: -73.9530 }] };
    const e2 = parkNearestPoint(HOME, square);
    expect(e2.meters).toBeGreaterThan(0);
    const center = parkNearestPoint(HOME, { category: 'parks', name: 'x', lat: 40.7211592, lng: -73.9528793 });
    expect(Math.round(center.meters)).toBe(Math.round(haversine(HOME, { lat: 40.7211592, lng: -73.9528793 })));
  });

  it('ranks parks by edge distance and keeps the pin on the edge', () => {
    const ranked = rankMiniMapPlaces(HOME, [
      { category: 'parks', name: 'McCarren Park', lat: 40.7211592, lng: -73.9528793, bounds: { minlon: -73.9558801, maxlat: 40.7233443, maxlon: -73.9486541, minlat: 40.7188867 } },
    ]);
    expect(ranked.parks[0].walkMin).toBe(1);
    expect(ranked.parks[0].lng).toBeLessThan(-73.9541);
  });
});

describe('pet category visibility', () => {
  const renter = (preferences: any) => ({ role: 'renter', profileData: { preferences } });
  it('hides dog parks and vets for signed-out visitors, hosts and renters without pets', () => {
    expect(petCategoryVisibility(null)).toEqual({ dogparks: false, vets: false });
    expect(petCategoryVisibility(undefined)).toEqual({ dogparks: false, vets: false });
    expect(petCategoryVisibility({ role: 'host', profileData: { preferences: { hasPets: true, petKinds: ['dog'] } } })).toEqual({ dogparks: false, vets: false });
    expect(petCategoryVisibility(renter({ hasPets: false }))).toEqual({ dogparks: false, vets: false });
    expect(petCategoryVisibility(renter({ pets: 'no_pets' }))).toEqual({ dogparks: false, vets: false });
    expect(petCategoryVisibility(renter({}))).toEqual({ dogparks: false, vets: false });
  });
  it('shows vets to any pet-owning renter and dog parks only to dog owners when kinds are known', () => {
    expect(petCategoryVisibility(renter({ hasPets: true, petKinds: ['dog'] }))).toEqual({ dogparks: true, vets: true });
    expect(petCategoryVisibility(renter({ hasPets: true, petKinds: ['cat'] }))).toEqual({ dogparks: false, vets: true });
    expect(petCategoryVisibility(renter({ hasPets: true, petKinds: ['cat', 'dog'] }))).toEqual({ dogparks: true, vets: true });
    expect(petCategoryVisibility(renter({ hasPets: true }))).toEqual({ dogparks: true, vets: true });
    expect(petCategoryVisibility(renter({ pets: 'have_pets' }))).toEqual({ dogparks: true, vets: true });
  });
  it('lists visible categories in display order', () => {
    expect(visiblePlaceCategories(null)).toEqual(['restaurants', 'cafes', 'bars', 'groceries', 'laundry', 'parks']);
    expect(visiblePlaceCategories(renter({ hasPets: true, petKinds: ['cat'] }))).toEqual(['restaurants', 'cafes', 'bars', 'groceries', 'laundry', 'parks', 'vets']);
    expect(visiblePlaceCategories(renter({ hasPets: true, petKinds: ['dog'] }))).toEqual(['restaurants', 'cafes', 'bars', 'groceries', 'laundry', 'parks', 'dogparks', 'vets']);
  });
});

describe('supplemental OpenStreetMap laundry', () => {
  const laundry = [
    { name: '', category: 'shop', type: 'laundry', lat: '40.7198664', lon: '-73.9574934' },
    { name: '', category: 'shop', type: 'laundry', lat: '40.7162887', lon: '-73.9570910' },
    { name: 'Celsious', category: 'shop', type: 'laundry', lat: '40.7189428', lon: '-73.9592943' },
    { name: 'Laundry Restaurant', category: 'amenity', type: 'restaurant', lat: '40.720', lon: '-73.954' },
  ];
  const ok = (data: any) => ({ ok: true, json: async () => data });

  it('finds the closest unnamed laundromat even when Photon succeeds without it', async () => {
    const fetchFn = vi.fn(async (url: string) => {
      if (url.includes('nominatim')) return ok(laundry);
      if (url.includes('photon')) return ok(photon([feat('Celsious', 'shop', 'laundry', 40.7189428, -73.9592943)]));
      throw new Error('unexpected source');
    });
    const r = await lookupMiniMapPlaces(HOME, fetchFn as any);
    expect(r.ok).toBe(true);
    expect(r.incomplete).toBeUndefined();
    expect(r.places!.laundry.map((p) => p.name)).toEqual(['Laundromat', 'Celsious', 'Laundromat']);
    expect(r.places!.laundry[0].walkMin).toBe(4);
    expect(r.places!.restaurants).toEqual([]);
    const u = new URL(laundryNominatimUrl(HOME));
    expect(u.searchParams.get('bounded')).toBe('1');
    expect(u.searchParams.get('q')).toBe('laundry');
    expect(parseLaundryNominatim({ error: 'bad' })).toBeNull();
  });

  it('falls back to the official OSM map API and reads unnamed nodes and ways', async () => {
    const osm = { elements: [
      { type: 'node', id: 1, lat: 40.7198664, lon: -73.9574934, tags: { shop: 'laundry', self_service: 'yes' } },
      { type: 'node', id: 2, lat: 40.721, lon: -73.954 },
      { type: 'node', id: 3, lat: 40.7212, lon: -73.9542 },
      { type: 'way', id: 4, nodes: [2, 3], tags: { shop: 'laundry', name: 'Wash Way' } },
      { type: 'node', id: 5, lat: 40.72, lon: -73.954, tags: { amenity: 'cafe', name: 'Cafe' } },
    ] };
    expect(parseOsmApiLaundry(osm)!.map((p) => p.name)).toEqual(['Laundromat', 'Wash Way']);
    const fetchFn = vi.fn(async (url: string) => {
      if (url.includes('photon')) return ok(photon([]));
      if (url.includes('api.openstreetmap.org')) return ok(osm);
      return { ok: false, json: async () => null };
    });
    const r = await lookupMiniMapPlaces(HOME, fetchFn as any);
    expect(r.places!.laundry.map((p) => p.name)).toEqual(['Wash Way', 'Laundromat']);
  });

  it('keeps other places but does not cache when the laundry supplement fails', async () => {
    clearMiniMapMemoryCache();
    const fetchFn = vi.fn(async (url: string) => {
      if (url.includes('photon')) return ok(photon([feat('The Bean', 'amenity', 'cafe', 40.7201, -73.9542)]));
      throw new Error('down');
    });
    const r = await fetchMiniMapPlaces('laundry-down', HOME, fetchFn as any);
    expect(r.ok).toBe(true);
    expect(r.incomplete).toBe(true);
    expect(r.places!.cafes[0].name).toBe('The Bean');
    expect(await AsyncStorage.getItem(placesCacheKey('laundry-down', HOME))).toBeNull();
  });
});

describe('pin spacing and transit override', () => {
  it('separates stacked transit pins from each other and the home pin', () => {
    const pins = ['a', 'b', 'c', 'd', 'e'].map((key) => ({ key, x: 170, y: 105, w: key === 'a' ? 36 : 16, h: 18 }));
    const home = { x: 155, y: 71, w: 31, h: 39 };
    const out = separatePins(pins, 342, 220, [home]);
    const boxes = [home, ...pins.map((p) => ({ x: out[p.key].x - p.w / 2, y: out[p.key].y - p.h / 2, w: p.w, h: p.h }))];
    for (let i = 0; i < boxes.length; i++) {
      expect(boxes[i].x).toBeGreaterThanOrEqual(0);
      expect(boxes[i].y).toBeGreaterThanOrEqual(0);
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        expect(overlap).toBe(false);
      }
    }
    expect(separatePins([{ key: 'x', x: 30, y: 30, w: 16, h: 16 }], 342, 220)).toEqual({ x: { x: 30, y: 30 } });
  });

  it('hides the stale no-transit line only when stations are shown', () => {
    const stale = 'No major transit stations found nearby';
    expect(showTransitOverride({ lat: HOME.lat, lng: HOME.lng, transitInfo: { manualOverride: stale } })).toBe(false);
    expect(showTransitOverride({ lat: 10, lng: 10, transitInfo: { manualOverride: stale } })).toBe(true);
    expect(showTransitOverride({ lat: HOME.lat, lng: HOME.lng, transitInfo: { manualOverride: 'Walk to the L at Bedford' } })).toBe(true);
    expect(showTransitOverride({ lat: HOME.lat, lng: HOME.lng, transitInfo: {} })).toBe(false);
  });
});
