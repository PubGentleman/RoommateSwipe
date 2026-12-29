import { describe, expect, it } from 'vitest';
import {
  applyTransitSearch,
  parseTransitSearchQuery,
  transitSearchMatch,
  transitSearchWalkMinutes,
  TRANSIT_SEARCH_MAX_WALK_MIN,
} from '../utils/transitSearch';
import { matchesMarketplaceSearchQuery } from '../utils/nativeMarketplaceLayout';

// Live coordinates (Dec 29 2026).
const sunny = { id: 'sunny', title: 'Sunny Williamsburg', neighborhood: 'Williamsburg', address: '101 Bedford Avenue', coordinates: { lat: 40.7200173, lng: -73.9541559 } };
const loft = { id: 'loft', title: 'Sunny Private Room in Williamsburg Loft', neighborhood: 'Williamsburg', address: '150 Bedford Avenue', coordinates: { lat: 40.7183, lng: -73.9572 } };
const bushwick = { id: 'bushwick', title: 'Spacious Shared Room in Bushwick Creative Loft', neighborhood: 'Bushwick', description: 'near the Jefferson St L', coordinates: { lat: 40.7076, lng: -73.9229 } };
const harlem = { id: 'harlem', title: 'Renovated 1BR in Central Harlem', neighborhood: 'Harlem', coordinates: { lat: 40.8116, lng: -73.9465 } };
const astoria = { id: 'astoria', title: 'Modern Queen Room in Astoria Duplex', neighborhood: 'Astoria', coordinates: { lat: 40.7614, lng: -73.9255 } };
const eastVillage = { id: 'ev', title: 'Sunlit East Village Studio', neighborhood: 'East Village', description: 'between the 1st Ave L and Astor Pl 6', coordinates: { lat: 40.7265, lng: -73.9815 } };
const all = [harlem, astoria, bushwick, loft, eastVillage, sunny];

const ids = (q: string, list = all) => {
  const tq = parseTransitSearchQuery(q)!;
  expect(tq).toBeTruthy();
  return applyTransitSearch(list, tq, (l: any) => matchesMarketplaceSearchQuery(l, q)).map((l) => l.id);
};

describe('subway search parsing', () => {
  it('normalizes line queries for every line', () => {
    for (const q of ['L train', 'L line', 'L subway', 'l', 'the L', 'L trains']) {
      expect(parseTransitSearchQuery(q)).toMatchObject({ kind: 'line', line: 'L' });
    }
    for (const line of ['1', '2', '3', '4', '5', '6', '7', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'J', 'M', 'N', 'Q', 'R', 'S', 'W', 'Z', 'SIR']) {
      expect(parseTransitSearchQuery(line + ' train')).toMatchObject({ kind: 'line', line });
    }
  });
  it('normalizes station queries', () => {
    expect(parseTransitSearchQuery('Bedford L')).toMatchObject({ kind: 'station', line: 'L', label: 'Bedford Av (L)' });
    expect(parseTransitSearchQuery('Bedford Av L')).toMatchObject({ kind: 'station', line: 'L', label: 'Bedford Av (L)' });
    expect(parseTransitSearchQuery('Bedford Avenue L train')).toMatchObject({ kind: 'station', line: 'L' });
    expect(parseTransitSearchQuery('Bedford')).toMatchObject({ kind: 'station', line: null });
    expect(parseTransitSearchQuery('Williamsburg')).toBeNull();
    expect(parseTransitSearchQuery('Bed-Stuy')).toBeNull();
  });
  it('leaves borough and city searches alone', () => {
    for (const q of ['Brooklyn', 'Queens', 'Manhattan', 'Bronx', 'New York']) expect(parseTransitSearchQuery(q)).toBeNull();
  });
});

describe('subway search matching', () => {
  it('"L train" includes Sunny Williamsburg and excludes Harlem and Astoria', () => {
    const r = ids('L train');
    expect(r).toContain('sunny');
    expect(r).not.toContain('harlem');
    expect(r).not.toContain('astoria');
    expect(r).toContain('bushwick');
  });
  it('"Bedford L" includes Sunny Williamsburg, not other L stations far from Bedford Av', () => {
    const r = ids('Bedford L');
    expect(r).toContain('sunny');
    expect(r).not.toContain('bushwick');
    expect(r).not.toContain('ev');
  });
  it('bare "L" is no longer a substring match', () => {
    expect(matchesMarketplaceSearchQuery({ title: 'Sunny Williamsburg', neighborhood: 'Williamsburg' }, 'L')).toBe(false);
    expect(matchesMarketplaceSearchQuery({ title: 'Sunny Williamsburg', neighborhood: 'Williamsburg' }, 'L train')).toBe(false);
    const far = { id: 'far', title: 'Williamsburg-named listing in Harlem', neighborhood: 'Harlem', coordinates: harlem.coordinates };
    expect(ids('L', [far])).toEqual([]);
  });
  it('enforces the 15-minute cutoff', () => {
    expect(TRANSIT_SEARCH_MAX_WALK_MIN).toBe(15);
    // ~1,200 m = 15 min at 80 m/min. Place points north of Bedford Av along a line.
    const base = { lat: 40.7173, lng: -73.95687 };
    const north = (m: number) => ({ coordinates: { lat: base.lat + m / 111_195, lng: base.lng } });
    expect(transitSearchWalkMinutes(1100)).toBe(14);
    expect(transitSearchMatch(north(1100), 'Bedford L')).not.toBeNull();
    expect(transitSearchMatch(north(1300), 'Bedford L')).toBeNull();
    expect(transitSearchMatch(sunny, 'Bedford L')!.walkMin).toBe(5);
  });
  it('sorts by shortest walk', () => {
    const r = ids('Bedford L');
    const walks = r.map((id) => transitSearchMatch(all.find((l) => l.id === id)!, 'Bedford L')?.meters ?? Infinity);
    expect(walks).toEqual([...walks].sort((a, b) => a - b));
    expect(r[0]).toBe('loft');
  });
  it('uses saved stops only when coordinates are missing', () => {
    const saved = { transitInfo: { stops: [{ name: 'Bedford Av', type: 'subway', lines: ['L'], distanceMi: 0.2 }] } };
    expect(transitSearchMatch(saved, 'L train')!.walkMin).toBe(4);
    const stale = { ...sunny, transitInfo: { stops: [], noTransitNearby: true } };
    expect(transitSearchMatch(stale, 'L train')).not.toBeNull();
    expect(transitSearchMatch({ transitInfo: { stops: [{ name: 'Bedford Av', type: 'subway', lines: ['L'], distanceMi: 1.2 }] } }, 'L')).toBeNull();
  });
});
