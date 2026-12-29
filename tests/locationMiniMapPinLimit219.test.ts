import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  MAP_PIN_LIMIT_PER_CATEGORY, MAP_PIN_MAX_WALK_MIN, PLACE_MAX_WALK_MIN,
  isWithinMapPinWalk, miniMapWalkMinutes, rankMiniMapPlaces, selectMiniMapPins,
  selectMiniMapPlacePins, visiblePlaceCategories, encodePlacesCache, decodePlacesCache,
  type MiniMapPlace, type PlaceCategory,
} from '../utils/locationMiniMap';
import { haversineMeters } from '../utils/areaSpotlight';

const origin = { lat: 40.72, lng: -73.95 };
const at = (name: string, meters: number, category: PlaceCategory = 'restaurants'): MiniMapPlace => {
  const p = { lat: origin.lat + meters / 111195, lng: origin.lng };
  return { category, name, ...p, walkMin: miniMapWalkMinutes(haversineMeters(origin, p)) };
};
const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

describe('Location mini map pin limits', () => {
  it('uses rounded walking minutes and includes 5 minutes but excludes 6', () => {
    expect(MAP_PIN_MAX_WALK_MIN).toBe(5);
    expect(MAP_PIN_LIMIT_PER_CATEGORY).toBe(3);
    for (const m of [0, 1, 80, 400, 439]) expect(isWithinMapPinWalk(m)).toBe(true);
    for (const m of [440, 480, 800, NaN, Infinity, -1]) expect(isWithinMapPinWalk(m)).toBe(false);
  });

  it('keeps only the three closest nearby pins, filtering before limiting', () => {
    const input = Object.freeze([
      at('far', 700), at('six', 440), at('fifth', 420),
      at('fourth', 300), at('second', 100), at('first', 50), at('third', 200),
    ]);
    const before = input.map((p) => p.name);
    expect(selectMiniMapPlacePins(origin, input).map((p) => p.name)).toEqual(['first', 'second', 'third']);
    expect(input.map((p) => p.name)).toEqual(before);
    expect(selectMiniMapPlacePins(origin, [at('five', 430), at('six', 450)]).map((p) => p.name)).toEqual(['five']);
  });

  it('shows no pins when every place is beyond five minutes, while retaining the closest place for the list', () => {
    const ranked = rankMiniMapPlaces(origin, [at('Laundry nearby list', 600, 'laundry')]);
    expect(PLACE_MAX_WALK_MIN).toBe(10);
    expect(ranked.laundry[0]?.name).toBe('Laundry nearby list');
    expect(selectMiniMapPlacePins(origin, ranked.laundry)).toEqual([]);
    expect(selectMiniMapPlacePins(origin, [])).toEqual([]);
  });

  it('applies independently to every place category, including cached data and pet categories', () => {
    const cats: PlaceCategory[] = ['restaurants', 'cafes', 'bars', 'groceries', 'laundry', 'parks', 'dogparks', 'vets'];
    const raw = cats.flatMap((c) => [40, 120, 200, 280, 520].map((m, i) => at(c + i, m, c)));
    const cached = decodePlacesCache(encodePlacesCache(rankMiniMapPlaces(origin, raw)))!;
    for (const c of cats) {
      expect(selectMiniMapPlacePins(origin, cached[c]).map((p) => p.name)).toEqual([c + '0', c + '1', c + '2']);
    }
    expect(visiblePlaceCategories(null)).not.toContain('dogparks');
    expect(visiblePlaceCategories(null)).not.toContain('vets');
  });

  it('limits transit pins without changing the transit source', () => {
    const stations = [13, 1, 5, 3, 7, 4].map((walkMin) => ({ walkMin, lat: at('s', walkMin * 80).lat, lng: origin.lng }));
    expect(selectMiniMapPins(origin, stations).map((s) => s.walkMin)).toEqual([1, 3, 4]);
    expect(stations.map((s) => s.walkMin)).toEqual([13, 1, 5, 3, 7, 4]);
    expect(selectMiniMapPins(origin, [{ walkMin: 6, lat: origin.lat, lng: origin.lng }])).toEqual([]);
  });

  it('uses the shared filter for pins and leaves the lists under the map on the original data', () => {
    const src = read('components/listingDetail/LocationMiniMap.tsx');
    expect(src).toContain('selectMiniMapPlacePins(origin, places[k])');
    expect(src).not.toContain('places[k].slice(0, 8)');
    expect(src).toContain('selectMiniMapPins(origin, buses)');
    expect(src).toContain('const closest = places ? visible.map((k) => places[k][0]).filter(Boolean) : [];');
    expect(src).toContain('{stations.map((s) => (');
    expect(src).toContain('{buses.map((b) => (');
  });
});
