import { describe, it, expect } from 'vitest';
import { scoreMatch, whyYouMatch, BASE_WEIGHTS, CATEGORIES, fromDbRow, fromClientUser, trainsSim, commuteAreaSim, NO_COMMUTE_OVERLAP_WARNING } from '../supabase/functions/_shared/matching';
import { estimateCommute, findStationByName, stationsWithinCommute, nearestStations, stationCount } from '../utils/subwayCommute';
import { neighborhoodsForStations } from '../utils/stationNeighborhoods';
import { commutePoints, transitFitForListing, blendTransit, listingTransitView, transitForCard } from '../utils/transitFit';
import { exploreLocationLabel } from '../utils/exploreLocationLabel';

const station = (n: string) => { const s = findStationByName(n)!; return { lat: s.lat, lng: s.lng }; };
const base = { city: 'New York', neighborhoods: [] as string[], interests: [] as string[], dealbreakers: [] as any[], quiz: {} };
const P = (o: any) => ({ id: 'x', ...base, ...o });
const geo = { stationNeighborhoods: neighborhoodsForStations };

describe('weights', () => {
  it('sum to 100 and commute is 15 of 100 (10 area + 5 lines)', () => {
    expect(Object.values(BASE_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
    expect(BASE_WEIGHTS.commuteArea + BASE_WEIGHTS.transit).toBe(15);
    expect([...CATEGORIES]).toContain('commuteArea');
  });
});

describe('GTFS commute estimates', () => {
  it('has the whole subway and sensible times', () => {
    expect(stationCount()).toBeGreaterThan(400);
    const ts = station('Times Sq');
    const bedford = estimateCommute({ lat: 40.7177, lng: -73.9573 }, ts)!;
    expect(bedford.minutes).toBeGreaterThan(15); expect(bedford.minutes).toBeLessThan(30);
    const flatbush = estimateCommute({ lat: 40.6501, lng: -73.9496 }, { lat: 40.8075, lng: -73.9626 })!;
    expect(flatbush.minutes).toBeGreaterThan(40); expect(flatbush.minutes).toBeLessThan(75);
    expect(estimateCommute({ lat: 40.93, lng: -73.9 }, ts)).toBeNull();
  });
  it('walks when the destination is a few blocks away', () => {
    const e = estimateCommute({ lat: 40.7580, lng: -73.9855 }, { lat: 40.7527, lng: -73.9772 })!;
    expect(e.minutes).toBeLessThan(20);
  });
});

describe('apartment fit transit points (25 of 100)', () => {
  it('commute curve: full to 0.6 x max, 7 at max, 0 at max + 15', () => {
    expect(commutePoints(15, 30)).toBe(15);
    expect(commutePoints(18, 30)).toBe(15);
    expect(commutePoints(30, 30)).toBeCloseTo(7, 5);
    expect(commutePoints(24, 30)).toBeGreaterThan(7); expect(commutePoints(24, 30)).toBeLessThan(15);
    expect(commutePoints(37.5, 30)).toBeCloseTo(3.5, 5);
    expect(commutePoints(45, 30)).toBe(0);
    expect(commutePoints(90, 30)).toBe(0);
  });
  const prefs = { preferredLines: ['L'], maxWalkMin: 10, maxCommuteMin: 30, dest: station('Times Sq') };
  const onL = { lat: 40.7177, lng: -73.9573, approx: false };      // Bedford Av
  const notL = { lat: 40.6501, lng: -73.9496, approx: false };     // Flatbush, no L
  it('L renter: listing on the L beats one that is not', () => {
    const a = transitFitForListing(onL, prefs), b = transitFitForListing(notL, prefs);
    expect(a.preferredStation?.line).toBe('L');
    expect(a.points.lines).toBe(7); expect(a.points.walk).toBe(3);
    expect(a.earned).toBeGreaterThan(b.earned);
    expect(a.maxPoints).toBe(25);
    expect(blendTransit(70, a)).toBeGreaterThan(blendTransit(70, b));
  });
  it('totals stay 0-100 and unanswered is neutral', () => {
    const a = transitFitForListing(onL, prefs);
    for (const base of [0, 40, 100]) { const t = blendTransit(base, a); expect(t).toBeGreaterThanOrEqual(0); expect(t).toBeLessThanOrEqual(100); expect(Number.isNaN(t)).toBe(false); }
    const none = transitFitForListing(onL, {});
    expect(none.maxPoints).toBe(0);
    expect(blendTransit(63, none)).toBe(63);
    const onlyLines = transitFitForListing(onL, { preferredLines: ['L'] });
    expect(onlyLines.maxPoints).toBe(7);
    expect(blendTransit(100, onlyLines)).toBe(100);
  });
  it('a listing with no known location scores nothing, never NaN', () => {
    const f = transitFitForListing(null, prefs);
    expect(f.earned).toBe(0); expect(blendTransit(55, f)).toBe(55);
  });
});

describe('listing card transit', () => {
  it('uses saved stops (lines + closest stop + walk), else the neighborhood lines', () => {
    const saved = listingTransitView({ stops: [{ name: 'Bedford Av', type: 'subway', distanceMiles: 0.2, walkMinutes: 4, lines: ['L'] }, { name: 'Lorimer St', type: 'subway', distanceMiles: 0.5, lines: ['L', 'G'] }] }, 'Williamsburg')!;
    expect(saved.lines.map((l) => l.line)).toEqual(['G', 'L']);
    expect(saved.stop).toEqual({ name: 'Bedford Av', walkMin: 4 });
    const hood = listingTransitView(undefined, 'Greenpoint')!;
    expect(hood.source).toBe('neighborhood'); expect(hood.lines.map((l) => l.line)).toContain('G');
    expect(listingTransitView(undefined, 'Nowhereville')).toBeNull();
  });
  it('gives "about X min to work" for a listing with a neighborhood and no coordinates (approximate)', () => {
    const t = transitForCard({ neighborhood: 'Greenpoint' }, { dest: station('Times Sq'), maxCommuteMin: 35 });
    expect(t.commuteMin).toBeGreaterThan(15); expect(t.commuteApprox).toBe(true);
  });
});

describe('roommates: shared lines', () => {
  it('both ride the L', () => {
    const r = trainsSim(['L', 'G'], ['L', '7']);
    expect(r.s).toBe(0.85); expect(r.detail).toBe('Both ride the L');
    expect(trainsSim(['L'], undefined).s).toBeNull();
    expect(trainsSim(['A'], ['C']).s).toBe(0.5);
    expect(trainsSim(['L'], ['7']).s).toBe(0.4);
  });
});

describe("roommates: commute areas (Errol's Maya and Jay)", () => {
  const maya = P({ id: 'maya', trains: ['N', 'W'], commuteArea: stationsWithinCommute(station('Times Sq'), 35) });
  const jay = P({ id: 'jay', trains: ['7'], commuteArea: stationsWithinCommute(station('Court Sq'), 30) });
  it('Midtown 35 min N/W vs LIC 30 min 7: high, Astoria and LIC are the reason', () => {
    const r = scoreMatch(maya as any, jay as any, { geo });
    const area = r.categories.find((c) => c.category === 'commuteArea')!;
    expect(area.similarity).toBeGreaterThan(0.8);
    expect(area.detail).toMatch(/Astoria/); expect(area.detail).toMatch(/LIC/);
    expect(area.detail).toMatch(/work for both of your commutes/);
    expect(whyYouMatch(r).reasons.join(' | ')).toMatch(/Astoria and LIC|LIC and Astoria/);
    expect(r.score).toBeGreaterThanOrEqual(58);
    // With the usual lifestyle answers in common as well, the pair is a high match.
    const life = { sleep: 'early', cleanliness: 4, noise: 3, smoking: 'no', budget: 2200 };
    const full = scoreMatch({ ...maya, ...life } as any, { ...jay, ...life } as any, { geo });
    expect(full.score).toBeGreaterThan(80);
  });
  it('never reveals a work location in the reason', () => {
    const r = scoreMatch(maya as any, jay as any, { geo });
    const text = JSON.stringify(whyYouMatch(r));
    expect(text).not.toMatch(/Times Sq|Court Sq|Midtown/);
  });
  it('Bronx 30 min vs Far Rockaway 30 min: low, with the soft warning', () => {
    const a = P({ id: 'a', trains: ['4'], commuteArea: stationsWithinCommute(station('Fordham Rd'), 30) });
    const b = P({ id: 'b', trains: ['A'], commuteArea: stationsWithinCommute(station('Far Rockaway'), 30) });
    const r = scoreMatch(a as any, b as any, { geo });
    const area = r.categories.find((c) => c.category === 'commuteArea')!;
    expect(area.similarity).toBeLessThanOrEqual(0.1);
    expect(area.detail).toBe(NO_COMMUTE_OVERLAP_WARNING);
    expect(whyYouMatch(r).concern).toBe(NO_COMMUTE_OVERLAP_WARNING);
  });
  it('the server overlap (commutePair) scores the same as full areas, and never needs the other area', () => {
    const shared = maya.commuteArea.filter((x: number) => jay.commuteArea.includes(x));
    const viaPair = commuteAreaSim({}, { commutePair: { own: maya.commuteArea.length, their: jay.commuteArea.length, shared } }, neighborhoodsForStations);
    const viaAreas = commuteAreaSim(maya as any, jay as any, neighborhoodsForStations);
    expect(viaPair.s).toBe(viaAreas.s); expect(viaPair.detail).toBe(viaAreas.detail);
  });
  it('unanswered is neutral: no commute area means the category does not count', () => {
    const r = scoreMatch(P({ id: 'p', trains: ['L'] }) as any, P({ id: 'q', trains: ['L'] }) as any, { geo });
    expect(r.categories.find((c) => c.category === 'commuteArea')!.similarity).toBeNull();
    expect(r.categories.find((c) => c.category === 'transit')!.similarity).toBe(0.85);
  });
});

describe('answered guard (the "New" threshold)', () => {
  const starter = { sleep_schedule: 'flexible', smoking: 'no', pets: 'no_pets', drinking: 'sometimes' };
  it('starter profiles with no transit answers are still unanswered', () => {
    const p = fromDbRow({ id: 'u' }, { ...starter });
    expect(p.sleep).toBeUndefined(); expect(p.trains).toBeUndefined();
  });
  it('preferred trains count as an answer', () => {
    const p = fromDbRow({ id: 'u' }, { ...starter, preferred_trains: ['L'] });
    expect(p.trains).toEqual(['L']); expect(p.sleep).toBe('flexible');
  });
  it('work-from-home and car owners do not score train lines', () => {
    expect(fromDbRow({ id: 'u' }, { preferred_trains: ['L'], wfh: true }).trains).toBeUndefined();
    expect(fromClientUser({ id: 'c', profileData: { preferredTrains: ['L'], preferences: {} } }).trains).toEqual(['L']);
  });
  it('two blank profiles still score from nothing but a city, never from transit', () => {
    const r = scoreMatch(fromDbRow({ id: 'a', city: 'New York' }, { ...starter }), fromDbRow({ id: 'b', city: 'New York' }, { ...starter }));
    expect(r.categories.find((c) => c.category === 'transit')!.similarity).toBeNull();
    expect(r.score).toBeLessThanOrEqual(40);
  });
});

describe('explore label', () => {
  it('reflects the search, then the renter, never a hardcoded city', () => {
    expect(exploreLocationLabel('Astoria', null)).toBe('Astoria');
    expect(exploreLocationLabel('', { profileData: { city: 'Chicago', state: 'IL' } })).toBe('Chicago, IL');
    expect(exploreLocationLabel('', { preferred_neighborhoods: ['Bushwick', 'Ridgewood'] })).toBe('Bushwick +1');
    expect(exploreLocationLabel('', null)).not.toMatch(/Brooklyn/);
  });
});

describe('listing location (web form + geocoder fix)', () => {
  it('transit_info from coordinates lists real GTFS stations and lines', async () => {
    const { transitInfoFromPoint } = await import('../utils/transitFit');
    const info = transitInfoFromPoint({ lat: 40.7305, lng: -73.9544 }); // Greenpoint, near Greenpoint Av (G)
    expect(info.stops.length).toBeGreaterThan(0);
    expect(info.stops.some((s: any) => s.lines.includes('G'))).toBe(true);
    expect(info.stops[0].walkMinutes).toBeGreaterThan(0);
    expect(transitInfoFromPoint({ lat: 34.05, lng: -118.24 })).toBeNull(); // outside the subway area: no made-up lines
  });
  it('geocodeAddress uses the free geocoder and needs no Google key', async () => {
    const { geocodeAddress } = await import('../utils/transitService');
    const calls: string[] = [];
    (globalThis as any).fetch = async (url: string) => { calls.push(String(url)); return { ok: true, json: async () => [{ lat: '40.7305', lon: '-73.9544' }] }; };
    const r = await geocodeAddress('77 Commercial St', 'Brooklyn', 'NY');
    expect(r).toEqual({ lat: 40.7305, lng: -73.9544 });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('nominatim.openstreetmap.org');
  });
});

describe('host relevance: preferred lines', () => {
  it('adds points when the listing is on a line the renter asked for, none otherwise', async () => {
    const { calculateRenterRelevance } = await import('../services/agentMatchmakerService');
    const listing: any = { price: 2000, bedrooms: 1, roomType: 'entire', neighborhood: 'Greenpoint', transitInfo: { stops: [{ name: 'Greenpoint Av', type: 'subway', walkMinutes: 12, lines: ['G'] }] } };
    const base: any = { id: 'r', roomType: 'entire_apartment', budgetMax: 2500 };
    const none = calculateRenterRelevance(base, listing);
    const g = calculateRenterRelevance({ ...base, preferredTrains: ['G'] }, listing);
    const other = calculateRenterRelevance({ ...base, preferredTrains: ['L'] }, listing);
    expect(g - none).toBe(12);
    expect(other).toBe(none);
  });
});
