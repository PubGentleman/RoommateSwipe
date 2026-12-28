import { beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  HOST_NOTE_MAX, buildAreaSpotlight, clampHostNote, cleanSpotlightText, dedupeStations, formatProximity, haversineMeters,
  isObjectiveCopy, listingStations, mapLegend, parseStoredSpotlight, rankSpotlightPlaces, toggleCategory, walkMinutesFor,
} from '../utils/areaSpotlight';
import {
  CITIBIKE_GBFS_URL, __resetCitiBikeCache, fetchLiveCitiBike, fetchNearestCitiBike, formatCitiBikeCounts, gbfsUpdatedAt,
  liveCitiBike, nearestCitiBike, parseGbfsFeeds, parseStationInformation, parseStationStatus,
} from '../services/citiBikeService';
import { cardAddressLine, cardConcession, concessionMonths, leaseDetailItems, netEffective, priceHistoryLines, streetName } from '../utils/listingFacts';
import { formatNearestAmenity } from '../services/neighborhoodService';
import { lookupSpotlightPlaces } from '../utils/spotlightPlacesLookup';

const origin = { lat: 40.7172, lng: -73.9576 };
const north = (m: number) => origin.lat + m / 111195;
const RAW = /\d\s*(mi|miles?|ft|feet|meters?|km)\b/i;
const read = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

describe('15-minute proximity formatter', () => {
  it('uses walking minutes up to and including 15', () => {
    expect(formatProximity(1)).toBe('1 min walk');
    expect(formatProximity(15)).toBe('15 min walk');
  });
  it('switches to car or transit beyond 15', () => {
    expect(formatProximity(16)).toMatch(/^\d+ min by car$/);
    expect(formatProximity(30, { mode: 'subway', via: 'L train' })).toMatch(/^\d+ min via L train$/);
    expect(formatProximity(40)).not.toContain('walk');
  });
  it('converts meters at 80 m/min', () => {
    expect(walkMinutesFor(240)).toBe(3);
    expect(haversineMeters(origin, { lat: north(1000), lng: origin.lng })).toBeCloseTo(1000, -1);
  });
  it('never emits raw distances', () => {
    expect(cleanSpotlightText('The park is 0.3 miles away')).not.toMatch(RAW);
    expect(formatNearestAmenity([{ name: 'Key Food', type: 'grocery', category: 'grocery', lat: 0, lng: 0, distanceMi: 0.2 } as any])).toBe('Key Food (4 min walk)');
  });
});

describe('CitiBike GBFS', () => {
  const INFO = 'https://gbfs.lyft.com/gbfs/1.1/bkn/en/station_information.json';
  const STATUS = 'https://gbfs.lyft.com/gbfs/1.1/bkn/en/station_status.json';
  const gbfs = { data: { en: { feeds: [{ name: 'station_information', url: INFO }, { name: 'station_status', url: STATUS }] } } };
  const info = { data: { stations: [
    { station_id: 'far', name: 'Far St', lat: north(800), lon: origin.lng },
    { station_id: 'near', name: 'Bedford Ave & N 7th St', lat: north(240), lon: origin.lng },
    { station_id: 'bad', name: 'Broken' },
  ] } };
  const now = Date.now();
  const status = (over: any = {}) => ({ last_updated: Math.floor(now / 1000), data: { stations: [
    { station_id: 'near', num_bikes_available: 18, num_docks_available: 5, is_renting: 1, is_returning: 1, is_installed: 1, ...over },
    { station_id: 'far', num_bikes_available: 2, num_docks_available: 9, is_renting: 1, is_returning: 1, is_installed: 1 },
  ] } });
  beforeEach(() => __resetCitiBikeCache());

  it('parses feeds and rejects foreign hosts', () => {
    expect(parseGbfsFeeds(gbfs)).toEqual({ info: INFO, status: STATUS });
    expect(parseGbfsFeeds({ data: { en: { feeds: [{ name: 'station_information', url: 'https://evil.test/a' }, { name: 'station_status', url: STATUS }] } } })).toBeNull();
  });
  it('finds the nearest dock and its walk time', () => {
    const stations = parseStationInformation(info);
    expect(stations).toHaveLength(2);
    const d = nearestCitiBike(origin, stations)!;
    expect(d.id).toBe('near');
    expect(d.meters).toBeCloseTo(240, -1);
    expect(d.time.label).toBe('3 min walk');
  });
  it('hides docks beyond a 15 minute walk', () => {
    expect(nearestCitiBike(origin, [{ id: 'x', name: 'X', lat: north(1600), lng: origin.lng }])).toBeNull();
  });
  it('formats live counts', () => {
    expect(formatCitiBikeCounts(18, 5)).toBe('18 bikes · 5 docks');
    expect(formatCitiBikeCounts(1, 1)).toBe('1 bike · 1 dock');
    expect(formatCitiBikeCounts(0, 12)).toBe('0 bikes · 12 docks');
  });
  it('skips non-operational stations and stale feeds', () => {
    const stations = parseStationInformation(info);
    const s = status();
    expect(liveCitiBike(origin, stations, parseStationStatus(s), gbfsUpdatedAt(s), now)!.statusLabel).toBe('18 bikes · 5 docks');
    const off = status({ is_renting: 0 });
    expect(liveCitiBike(origin, stations, parseStationStatus(off), gbfsUpdatedAt(off), now)!.id).toBe('far');
    expect(liveCitiBike(origin, stations, parseStationStatus(s), now - 11 * 60 * 1000, now)).toBeNull();
  });
  it('caches station info and only loads status for live counts', async () => {
    const calls: string[] = [];
    const f = async (u: string) => { calls.push(u); return { ok: true, json: async () => (u === CITIBIKE_GBFS_URL ? gbfs : u === INFO ? info : status()) }; };
    await fetchNearestCitiBike(origin, f);
    await fetchNearestCitiBike(origin, f);
    expect(calls).toEqual([CITIBIKE_GBFS_URL, INFO]);
    expect((await fetchLiveCitiBike(origin, { fetchFn: f }))!.bikes).toBe(18);
    expect(calls).toContain(STATUS);
  });
  it('falls back to null when the feed fails', async () => {
    expect(await fetchNearestCitiBike(origin, async () => { throw new Error('down'); })).toBeNull();
    expect(await fetchLiveCitiBike(origin, { fetchFn: async () => ({ ok: false, json: async () => ({}) }) })).toBeNull();
  });
});

describe('Area Spotlight model', () => {
  const listing = { id: 'l1', neighborhood: 'Williamsburg', city: 'Brooklyn', coordinates: origin, transitInfo: { stops: [
    { name: 'Bedford Ave', lines: ['L'], walkMinutes: 4, type: 'subway' },
    { name: 'Bedford Avenue (L)', lines: ['L'], walkMinutes: 5, type: 'subway' },
    { name: 'Marcy Ave', lines: ['J', 'M', 'Z'], walkMinutes: 12, type: 'subway' },
  ] } };
  it('dedupes stations', () => {
    expect(dedupeStations([{ name: 'Bedford Ave', lines: ['L'], walkMin: 4 }, { name: 'Bedford Avenue', lines: ['G'], walkMin: 6 }])).toEqual([{ name: 'Bedford Ave', lines: ['L', 'G'], walkMin: 4 }]);
    expect(listingStations(listing).map((s) => s.name)).toEqual(['Bedford Ave', 'Marcy Ave']);
  });
  it('keeps at least one category on', () => {
    expect(toggleCategory(['parks'], 'parks')).toEqual(['parks']);
    expect(toggleCategory(['parks', 'bars'], 'bars')).toEqual(['parks']);
  });
  it('builds objective copy with one entry per station', () => {
    const places = rankSpotlightPlaces(origin, [
      { name: 'Whole Foods', category: 'grocery', lat: north(480), lng: origin.lng },
      { name: 'McCarren Park', category: 'park', lat: north(560), lng: origin.lng },
    ]);
    const s = buildAreaSpotlight(listing, places, parseStoredSpotlight({ status: 'published', host_note: 'Love the farmers market on Saturdays.' }));
    expect(s.pois.filter((p) => p.category === 'transit')).toHaveLength(2);
    expect(s.hostNote).toBe('Love the farmers market on Saturdays.');
    expect(mapLegend(s)).toEqual(['This listing', 'Bedford Ave', 'McCarren Park']);
    expect(s.writeup).not.toMatch(RAW);
    expect(isObjectiveCopy(s.writeup)).toBe(true);
  });
  it('rejects non-objective copy and clamps the host note', () => {
    expect(isObjectiveCopy('Very safe area with low crime')).toBe(false);
    expect(isObjectiveCopy('120 restaurants nearby')).toBe(false);
    expect(clampHostNote('a'.repeat(400))).toHaveLength(HOST_NOTE_MAX);
    expect(buildAreaSpotlight(listing, [], parseStoredSpotlight({ status: 'published', host_note: 'Safest block in town' })).hostNote).toBeNull();
  });
});

describe('listing facts', () => {
  it('computes net effective rent', () => {
    const ne = netEffective({ rent: 3100, description: '1 month free on a 12-month lease', leaseTerm: '12_months' })!;
    expect(ne.netLabel).toBe('$2,841.67/mo');
    expect(ne.formula).toBe('$3,100 × 11 months paid = $34,100 ÷ 12 months = $2,841.67/mo net effective.');
    expect(netEffective({ rent: 3100, description: 'Sunny loft', leaseTerm: '12_months' })).toBeNull();
  });
  it('only shows stated concessions', () => {
    expect(concessionMonths({ description: 'Free laundry' })).toBeNull();
    expect(cardConcession({ description: 'One month free!' })).toBe('1 month free');
    expect(cardConcession({ amenities: ['no_fee'] })).toBe('No Fee');
    expect(cardConcession({ description: 'Nice place' })).toBeNull();
  });
  it('builds lease details', () => {
    const items = leaseDetailItems({ rent: 3100, petPolicy: 'cats_and_dogs', amenities: ['utilities_included', 'no_fee'], depositMode: 'amount', securityDeposit: 3100 });
    expect(items.map((i) => i.value)).toEqual(['Cats & dogs OK', 'Included', '1st month + 1 mo. security · No broker fee']);
  });
  it('formats address and price history', () => {
    expect(streetName('123 N 7th St, Brooklyn')).toBe('N 7th St');
    expect(streetName('50 7th Ave')).toBe('7th Ave');
    expect(cardAddressLine('123 N 7th St', 'Williamsburg', 'New York')).toBe('N 7th St · Williamsburg, Brooklyn');
    expect(priceHistoryLines([], { rent: 3100, createdAt: '2026-12-14T12:00:00Z' })).toEqual([{ label: 'Listed · Dec 14, 2026', value: '$3,100/mo' }]);
  });
});

describe('Design Batch 1 placement', () => {
  it('keeps CitiBike off A1 cards and live counts off Location & transit', () => {
    const card = read('components/listingDetail/A1ApartmentCard.tsx');
    expect(card).not.toMatch(/citi|bike/i);
    const loc = read('components/listingDetail/GettingAround.tsx');
    expect(loc).toContain('fetchNearestCitiBike');
    expect(loc).not.toMatch(/fetchLiveCitiBike|statusLabel|docks/);
    expect(read('components/listingDetail/AreaSpotlightCard.tsx')).toContain('fetchLiveCitiBike');
  });
  it('mounts the shared components on web and native', () => {
    for (const f of ['screens/web/WebListingDetailScreen.tsx', 'screens/renter/ExploreScreen.tsx']) {
      const s = read(f);
      for (const c of ['<AreaSpotlightCard', '<LeaseDetailsCard', '<GettingAround', '<DetailThumbnails', '<ShowAllPhotosBadge', '<AskPiPill']) expect(s).toContain(c);
      expect(s).not.toContain('ASK PI ABOUT THIS');
    }
    for (const f of ['screens/web/WebExploreScreen.tsx', 'screens/renter/ExploreScreen.tsx', 'components/MarketplaceGridCard.tsx']) expect(read(f)).toContain('<A1ApartmentCard');
    for (const f of ['screens/host/HostListingDetailScreen.tsx', 'screens/web/WebHostListingDetailScreen.tsx']) expect(read(f)).toContain('<HostAreaSpotlightEditor');
  });
});

describe('nearby places lookup', () => {
  const ok = (b: unknown) => ({ ok: true, json: async () => b });
  const bad = { ok: false, json: async () => ({}) };
  const photon = (url: string) => {
    const [k, v] = (url.match(/osm_tag=([^&]+)/) || [])[1].split(':');
    return { features: [{ properties: { osm_key: k, osm_value: v, name: 'Spot ' + v, street: 'Bedford Ave' }, geometry: { coordinates: [origin.lng, north(200)] } }] };
  };
  it('uses Photon and covers every place category', async () => {
    const calls: string[] = [];
    const r = await lookupSpotlightPlaces(origin, async (u) => { calls.push(u); return ok(photon(u)); });
    expect(r.complete).toBe(true);
    expect(calls.every((u) => u.includes('photon.komoot.io'))).toBe(true);
    expect(new Set(rankSpotlightPlaces(origin, r.places).map((p) => p.category))).toEqual(new Set(['groceries', 'restaurants', 'bars', 'parks']));
    expect(r.places[0].street).toBe('Bedford Ave');
  });
  it('falls back to the first working Overpass mirror', async () => {
    const r = await lookupSpotlightPlaces(origin, async (u) => (u.includes('mail.ru')
      ? ok({ elements: [{ lat: north(100), lon: origin.lng, tags: { leisure: 'park', name: 'McCarren Park' } }] }) : bad), { staggerMs: 1, overpassBudgetMs: 500 });
    expect(r.complete).toBe(true);
    expect(r.places.map((p) => p.name)).toEqual(['McCarren Park']);
  });
  it('keeps partial Photon results and reports incomplete when everything else fails', async () => {
    const r = await lookupSpotlightPlaces(origin, async (u) => (u.includes('leisure:park') ? ok(photon(u)) : bad), { staggerMs: 1, overpassBudgetMs: 500 });
    expect(r.complete).toBe(false);
    expect(r.places).toHaveLength(1);
  });
});
