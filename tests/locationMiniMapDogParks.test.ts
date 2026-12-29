import bundled from '../assets/data/nyc-dog-parks.json';

import { describe, expect, it, vi } from 'vitest';
import { mergeDogParks, nearbyBundledDogParks, parseOsmApiDogParks } from '../utils/locationMiniMap';
import { fetchSupplementalDogParks } from '../services/locationMiniMapService';

const HOME = { lat: 40.7200173, lng: -73.9541559 };
const osm = { elements: [
  { type: 'node', id: 1, lat: 40.7198, lon: -73.9533 },
  { type: 'node', id: 2, lat: 40.7199, lon: -73.9531 },
  { type: 'node', id: 3, lat: 40.7201, lon: -73.9529 },
  { type: 'node', id: 4, lat: 40.7202, lon: -73.9527 },
  { type: 'way', id: 10, nodes: [1, 2], tags: { leisure: 'dog_park' } },
  { type: 'way', id: 11, nodes: [3, 4], tags: { leisure: 'dog_park' } },
  { type: 'node', id: 5, lat: 40.72, lon: -73.954, tags: { amenity: 'cafe', name: 'Cafe' } },
] };

describe('supplemental dog parks', () => {
  it('uses the official OSM API when Overpass fails and keeps separate unnamed dog parks', async () => {
    const fetchFn = vi.fn(async (url: string) => {
      if (url.includes('api.openstreetmap.org')) return { ok: true, json: async () => osm };
      throw new Error('overpass down');
    });
    const r = await fetchSupplementalDogParks('dog-test', HOME, fetchFn as any);
    expect(r!.map((p) => p.category + ':' + p.name)).toEqual(Array(8).fill('dogparks:Dog park'));
    const merged = mergeDogParks(HOME, [], r!);
    expect(merged.map((p) => p.name)).toEqual(['Dog park', 'Dog park']);
    expect(mergeDogParks(HOME, merged, parseOsmApiDogParks(osm)!)).toHaveLength(2);
    const calls = fetchFn.mock.calls.length;
    await fetchSupplementalDogParks('dog-test', HOME, fetchFn as any);
    expect(fetchFn.mock.calls.length).toBe(calls);
  }, 15000);
});

describe('bundled NYC dog parks', () => {
  it('includes the unnamed dog parks next to 101 Bedford Ave', () => {
    const data = bundled.parks as Array<[number, number, string]>;
    const near = mergeDogParks(HOME, [], nearbyBundledDogParks(HOME, data));
    expect(near.length).toBeGreaterThanOrEqual(2);
    expect(near[0]).toMatchObject({ category: 'dogparks', name: 'Dog park', walkMin: 1 });
  });
});
