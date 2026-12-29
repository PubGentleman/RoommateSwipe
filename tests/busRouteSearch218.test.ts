import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { applyBusSearch, busSearchMatch, parseBusRouteQuery, BUS_SEARCH_MAX_WALK_MIN, type BusStopData } from '../utils/busSearch';
import { parseTransitSearchQuery } from '../utils/transitSearch';

const data = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../assets/data/bus-stops.json'), 'utf8')) as BusStopData;

const sunny = { id: 'sunny', coordinates: { lat: 40.7200173, lng: -73.9541559 } };
const loft = { id: 'loft', coordinates: { lat: 40.718816809805, lng: -73.956766475433 } };
const harlem = { id: 'harlem', coordinates: { lat: 40.809066806565, lng: -73.948706088413 } };
const astoria = { id: 'astoria', coordinates: { lat: 40.761944424059, lng: -73.925181163408 } };
const bedstuy = { id: 'bedstuy', coordinates: { lat: 40.684860552413, lng: -73.950547091366 } };

describe('bus route query parsing', () => {
  it('recognizes borough routes and SBS variants', () => {
    expect(parseBusRouteQuery('B62')).toMatchObject({ kind: 'bus', label: 'B62' });
    expect(parseBusRouteQuery('b62 bus')).toMatchObject({ label: 'B62' });
    expect(parseBusRouteQuery('Bx12')).toMatchObject({ label: 'Bx12' });
    expect(parseBusRouteQuery('M15')).toMatchObject({ label: 'M15' });
    expect(parseBusRouteQuery('Q58')).toMatchObject({ label: 'Q58' });
    expect(parseBusRouteQuery('S79')).toMatchObject({ label: 'S79' });
    expect(parseBusRouteQuery('B44 SBS')).toMatchObject({ label: 'B44 SBS', routes: ['B44-SBS', 'B44'] });
    expect(parseBusRouteQuery('B44+')).toMatchObject({ label: 'B44 SBS', routes: ['B44-SBS', 'B44'] });
  });
  it('does not treat subway, neighborhood or plain text as bus routes', () => {
    for (const q of ['L', 'L train', 'Bedford', 'Williamsburg', 'B', 'M', '']) expect(parseBusRouteQuery(q)).toBeNull();
    expect(parseTransitSearchQuery('B62')).toBeNull();
  });
});

describe('bus route matching', () => {
  it('uses a 5-minute walk cutoff', () => {
    expect(BUS_SEARCH_MAX_WALK_MIN).toBe(5);
  });
  it('B62 includes Sunny Williamsburg (B62 stops on Bedford Ave) and excludes Harlem and Astoria', () => {
    const ids = applyBusSearch([harlem, astoria, loft, sunny], parseBusRouteQuery('B62')!, data).map((l) => l.id);
    expect(ids).toContain('sunny');
    expect(ids).not.toContain('harlem');
    expect(ids).not.toContain('astoria');
    const h = busSearchMatch(sunny, parseBusRouteQuery('B62')!, data)!;
    expect(h.route).toBe('B62');
    expect(h.walkMin).toBeLessThanOrEqual(5);
  });
  it('B44 / B44 SBS match Bed-Stuy and sort by walk', () => {
    expect(busSearchMatch(bedstuy, parseBusRouteQuery('B44')!, data)).not.toBeNull();
    expect(busSearchMatch(bedstuy, parseBusRouteQuery('B44 SBS')!, data)).not.toBeNull();
    const list = [sunny, loft, bedstuy, harlem];
    const q = parseBusRouteQuery('B62')!;
    const r = applyBusSearch(list, q, data);
    const ms = r.map((l) => busSearchMatch(l, q, data)!.meters);
    expect(ms).toEqual([...ms].sort((a, b) => a - b));
  });
  it('enforces the cutoff: a point far from any B62 stop does not match', () => {
    expect(busSearchMatch(harlem, parseBusRouteQuery('B62')!, data)).toBeNull();
  });
});
