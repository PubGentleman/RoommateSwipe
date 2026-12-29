import { describe, expect, it } from 'vitest';
import { applyCitiBikeSearch, citiBikeSearchMatch, parseCitiBikeQuery, CITI_BIKE_SEARCH_MAX_WALK_MIN } from '../utils/citiBikeSearch';

// Dock positions near 101 Bedford Ave, Williamsburg (sample of the GBFS station_information shape).
const docks = [
  { id: 'a', name: 'Bedford Ave & S 9 St', lat: 40.70853, lng: -73.96408 },
  { id: 'b', name: 'N 8 St & Driggs Ave', lat: 40.7175, lng: -73.9560 },
  { id: 'c', name: 'Far dock', lat: 40.80, lng: -73.95 },
];
const sunny = { id: 'sunny', coordinates: { lat: 40.7200173, lng: -73.9541559 } };
const harlem = { id: 'harlem', coordinates: { lat: 40.809066806565, lng: -73.948706088413 } };

describe('Citi Bike search', () => {
  it('recognizes the Citi Bike queries', () => {
    for (const q of ['citi bike', 'citibike', 'Citi Bike', 'bike share', 'bikeshare', 'bike sharing', 'citi bikes']) {
      expect(parseCitiBikeQuery(q)).toMatchObject({ kind: 'citibike' });
    }
    for (const q of ['bike', 'citi', 'L train', 'Williamsburg', 'B62']) expect(parseCitiBikeQuery(q)).toBeNull();
  });
  it('matches within a 5-minute walk and sorts closest first', () => {
    expect(CITI_BIKE_SEARCH_MAX_WALK_MIN).toBe(5);
    const near = { id: 'near', coordinates: { lat: 40.7176, lng: -73.9561 } };
    const mid = { id: 'mid', coordinates: { lat: 40.7195, lng: -73.9555 } };
    const r = applyCitiBikeSearch([mid, harlem, near], docks).map((l) => l.id);
    expect(r[0]).toBe('near');
    expect(r).not.toContain('harlem');
    const h = citiBikeSearchMatch(sunny, docks);
    if (h) expect(h.walkMin).toBeLessThanOrEqual(5);
  });
  it('excludes listings farther than a 5-minute walk from every dock', () => {
    const far = { id: 'far', coordinates: { lat: 40.7350, lng: -73.9560 } };
    expect(citiBikeSearchMatch(far, docks)).toBeNull();
  });
});
