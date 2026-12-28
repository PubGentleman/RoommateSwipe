import { PI_WALK_LIMIT_MIN, PI_PROXIMITY_RULE, piProximityFromWalk, enforcePiProximity } from '../supabase/functions/_shared/piProximity';
import { buildQaPrompt } from '../supabase/functions/_shared/piLiveCore';
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  detectNearbyIntent, haversineMeters, walkingMinutes, formatDistance, formatWalk, resolveListingOrigin,
  parseOverpass, parseGoogleNearby, streetOnly, lookupNearbyPlaces, buildNearbyAnswer, rankPlaces, nearbyAnswerIsSafe,
  NEARBY_UNAVAILABLE_MESSAGE, NEARBY_FAIR_HOUSING_MESSAGE, NEARBY_NEEDS_LISTING_MESSAGE,
} from '../supabase/functions/_shared/piNearbyPlaces';
import { handlePiLiveQa, type PiLiveDeps, type PiLiveStore } from '../supabase/functions/_shared/piLiveHandler';
import { piAskListingParams, readPiListingId, PI_NEARBY_CHIPS } from '../utils/piNearbyChips';

const ROOT = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const LISTING = '11111111-2222-4333-8444-555555555555';
const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const ORIGIN = { lat: 40.6782, lng: -73.9442 };

describe('intent detection', () => {
  const cases: Array<[string, string[]]> = [
    ['How close is the nearest grocery store?', ['grocery']],
    ['nearest supermarket?', ['grocery']],
    ['Closest park nearby?', ['park']],
    ['any bars near here', ['bar']],
    ['Bars & restaurants nearby?', ['bar', 'restaurant']],
    ['good coffee shops close by?', ['cafe']],
    ['is there a gym nearby', ['gym']],
    ['nearest pharmacy', ['pharmacy']],
    ['where is the closest laundromat', ['laundromat']],
    ['Closest subway?', ['transit']],
    ['nearest bus stop', ['transit']],
  ];
  for (const [q, cats] of cases) {
    it('detects: ' + q, () => {
      const i = detectNearbyIntent(q, true);
      expect(i.kind).toBe('nearby');
      if (i.kind === 'nearby') for (const c of cats) expect(i.categories).toContain(c);
    });
  }
  it('detects general nearby questions in listing context', () => {
    expect(detectNearbyIntent("What's nearby?", true).kind).toBe('nearby');
  });
  it('leaves ordinary listing questions alone', () => {
    for (const q of ['Tell me about this apartment: move-in cost, commute and lease terms.', 'How much is the rent?', 'Is the park view nice?']) {
      expect(detectNearbyIntent(q, true).kind).toBe('none');
    }
  });
  it('without a listing, needs a proximity cue', () => {
    expect(detectNearbyIntent('I like grocery shopping on Sundays', false).kind).toBe('none');
    expect(detectNearbyIntent('nearest grocery store?', false).kind).toBe('nearby');
  });
  it('blocks Fair Housing topics', () => {
    for (const q of ['Is it safe near the closest park?', 'What are the demographics near the grocery store?', 'How are the schools near this apartment? What restaurants are nearby?', 'Is the nearest subway in a dangerous area?']) {
      expect(detectNearbyIntent(q, true).kind).toBe('blocked');
    }
  });
});

describe('distance and walking time', () => {
  it('haversine matches a known distance', () => {
    const d = haversineMeters({ lat: 40.6782, lng: -73.9442 }, { lat: 40.6882, lng: -73.9442 });
    expect(d).toBeGreaterThan(1100);
    expect(d).toBeLessThan(1125);
  });
  it('walking minutes use ~80 m/min, minimum 1', () => {
    expect(walkingMinutes(10)).toBe(1);
    expect(walkingMinutes(800)).toBe(10);
    expect(formatWalk(400)).toBe('5 min walk');
  });
  it('formats proximity as travel time, never raw distance', () => {
    expect(formatDistance(60)).toBe('1 min walk');
    expect(formatDistance(400)).toBe('5 min walk');
    expect(formatDistance(2400)).toMatch(/min by (car|subway|bus)$/);
  });
  it('switches from walking to car or transit above the 15-minute threshold', () => {
    expect(PI_WALK_LIMIT_MIN).toBe(15);
    expect(formatDistance(15 * 80)).toBe('15 min walk');
    expect(piProximityFromWalk(15)).toBe('15 min walk');
    expect(formatDistance(16 * 80)).toBe('about 5 min by car');
    expect(piProximityFromWalk(16, 'subway')).toMatch(/^\d+ min by subway$/);
    expect(piProximityFromWalk(40)).toMatch(/^\d+ min by subway$/);
    for (const m of [50, 400, 1200, 1280, 5000]) expect(formatDistance(m)).not.toMatch(/\b(ft|feet|m|meters?|mi|miles?)\b/);
  });
  it('enforces the proximity guardrail in the pi-live-qa prompt and answers', () => {
    expect(buildQaPrompt({ question: 'Where is the nearest park?' }).system).toContain(PI_PROXIMITY_RULE);
    expect(enforcePiProximity('The park is 400 meters away.')).toBe('The park is 5 min walk away.');
    expect(enforcePiProximity('Groceries are 1,300 ft from here.')).toBe('Groceries are 5 min walk from here.');
    expect(enforcePiProximity('The museum is a 25 min walk.')).toBe('The museum is about 8 min by car.');
    expect(enforcePiProximity('The cafe is a 15 min walk.')).toBe('The cafe is a 15 min walk.');
    expect(enforcePiProximity('A 600 sq ft studio.')).toBe('A 600 sq ft studio.');
  });
});

describe('origin resolution and privacy', () => {
  it('prefers listing row coordinates', () => {
    const o = resolveListingOrigin({ coordinates: { lat: 40.68, lng: -73.94 }, neighborhood: 'Bedford-Stuyvesant' }, { latitude: 1, longitude: 1 });
    expect(o).toMatchObject({ approx: false, point: { lat: 40.68, lng: -73.94 } });
  });
  it('supports latitude/longitude coordinates and context fallback', () => {
    expect(resolveListingOrigin({ coordinates: { latitude: 40.7, longitude: -73.9 } })?.point).toEqual({ lat: 40.7, lng: -73.9 });
    expect(resolveListingOrigin({ coordinates: null }, { lat: 40.71, lng: -73.95 })?.approx).toBe(false);
  });
  it('falls back to the neighborhood centroid and marks it approximate', () => {
    const o = resolveListingOrigin({ coordinates: null, neighborhood: 'Williamsburg' });
    expect(o?.approx).toBe(true);
    expect(o?.neighborhood).toBe('Williamsburg');
    expect(resolveListingOrigin({ coordinates: null, neighborhood: 'williamsburg' })?.approx).toBe(true);
  });
  it('returns null with no coordinates and no known neighborhood', () => {
    expect(resolveListingOrigin({ coordinates: null, neighborhood: null })).toBeNull();
  });
  it('streetOnly drops house numbers', () => {
    expect(streetOnly('123 Malcolm X Blvd, Brooklyn, NY')).toBe('Malcolm X Blvd');
    expect(streetOnly('Nostrand Ave')).toBe('Nostrand Ave');
  });
});

const OVERPASS_SAMPLE = {
  elements: [
    { type: 'node', id: 1, lat: 40.6790, lon: -73.9440, tags: { shop: 'supermarket', name: 'Food Bazaar', 'addr:housenumber': '500', 'addr:street': 'Nostrand Avenue' } },
    { type: 'way', id: 2, center: { lat: 40.6800, lon: -73.9500 }, tags: { shop: 'grocery', name: 'Key Food' } },
    { type: 'node', id: 3, lat: 40.6795, lon: -73.9430, tags: { shop: 'supermarket' } },
    { type: 'way', id: 4, center: { lat: 40.6750, lon: -73.9400 }, tags: { leisure: 'park', name: 'Herbert Von King Park' } },
    { type: 'node', id: 5, lat: 40.6798863, lon: -73.9407616, tags: { railway: 'station', station: 'subway', name: 'Kingston-Throop Avenues' } },
    { type: 'node', id: 6, lat: 40.6800258, lon: -73.9402369, tags: { railway: 'subway_entrance' } },
    { type: 'node', id: 7, lat: 40.6770, lon: -73.9450, tags: { highway: 'bus_stop', name: 'Nostrand Av/Gates Av' } },
    { type: 'node', id: 8, lat: 40.6775, lon: -73.9445, tags: { amenity: 'bar', name: 'Corner Pub' } },
    { type: 'node', id: 9, lat: 40.6776, lon: -73.9446, tags: { amenity: 'restaurant', name: 'Saraghina' } },
  ],
};

describe('provider parsing', () => {
  it('parses Overpass elements, skips unnamed shops and unnamed subway entrances', () => {
    const places = parseOverpass(OVERPASS_SAMPLE, ['grocery', 'park', 'transit', 'bar', 'restaurant']);
    const names = places.map((p) => p.name);
    expect(names).toContain('Food Bazaar');
    expect(names).toContain('Key Food');
    expect(names).toContain('Kingston-Throop Avenues');
    expect(names).toContain('Nostrand Av/Gates Av');
    expect(places.filter((p) => p.category === 'grocery')).toHaveLength(2);
    expect(places.find((p) => p.name === 'Food Bazaar')?.street).toBe('Nostrand Avenue');
    expect(places.find((p) => p.name === 'Kingston-Throop Avenues')?.detail).toBe('Subway');
  });
  it('parses Google Places (New) results and drops closed places', () => {
    const places = parseGoogleNearby({ places: [
      { displayName: { text: 'Trader Joe' }, location: { latitude: 40.72, longitude: -73.95 }, shortFormattedAddress: '21 Broadway', businessStatus: 'OPERATIONAL' },
      { displayName: { text: 'Old Mart' }, location: { latitude: 40.72, longitude: -73.95 }, businessStatus: 'CLOSED_PERMANENTLY' },
    ] }, 'grocery');
    expect(places).toHaveLength(1);
    expect(places[0].street).toBe('Broadway');
  });
});

function fakeFetch(routes: Record<string, { ok: boolean; status: number; body: any }>) {
  return vi.fn(async (url: string) => {
    const key = Object.keys(routes).find((k) => url.includes(k));
    const r = key ? routes[key] : undefined;
    if (!r) throw new Error('network');
    return { ok: r.ok, status: r.status, json: async () => r.body };
  });
}

describe('provider selection and fallback', () => {
  it('uses Overpass directly when no Google key is configured', async () => {
    const f = fakeFetch({ 'overpass-api.de': { ok: true, status: 200, body: OVERPASS_SAMPLE } });
    const r = await lookupNearbyPlaces(ORIGIN, ['grocery'], { googleKey: null, fetchFn: f as any });
    expect(r.ok && r.provider).toBe('overpass');
    expect(f.mock.calls.every((c) => !String(c[0]).includes('googleapis'))).toBe(true);
  });
  it('uses Google when the key works', async () => {
    const f = fakeFetch({ 'places.googleapis.com': { ok: true, status: 200, body: { places: [{ displayName: { text: 'G Mart' }, location: { latitude: 40.679, longitude: -73.944 } }] } } });
    const r = await lookupNearbyPlaces(ORIGIN, ['grocery'], { googleKey: 'server-key', fetchFn: f as any });
    expect(r.ok && r.provider).toBe('google');
  });
  it('falls back to Overpass when Google is denied', async () => {
    const f = fakeFetch({ 'places.googleapis.com': { ok: false, status: 403, body: {} }, 'overpass-api.de': { ok: true, status: 200, body: OVERPASS_SAMPLE } });
    const r = await lookupNearbyPlaces(ORIGIN, ['grocery'], { googleKey: 'server-key', fetchFn: f as any });
    expect(r.ok && r.provider).toBe('overpass');
  });
  it('reports failure when every provider fails', async () => {
    const r = await lookupNearbyPlaces(ORIGIN, ['grocery'], { googleKey: 'server-key', fetchFn: fakeFetch({}) as any });
    expect(r.ok).toBe(false);
  });
});

describe('answers', () => {
  const places = parseOverpass(OVERPASS_SAMPLE, ['grocery', 'park', 'transit', 'bar', 'restaurant']);
  it('lists nearest verified places with distance and walk time', () => {
    const a = buildNearbyAnswer({ origin: { point: ORIGIN, approx: false, neighborhood: 'Bedford-Stuyvesant' }, categories: ['grocery'], general: false, lookup: { ok: true, provider: 'overpass', places } });
    expect(a).toContain('Food Bazaar');
    expect(a).toContain('from this listing');
    expect(a).toMatch(/min walk/);
    expect(a).toContain('on Nostrand Avenue');
    expect(a).not.toMatch(/500 Nostrand/);
  });
  it('notes the neighborhood when using the centroid', () => {
    const a = buildNearbyAnswer({ origin: { point: ORIGIN, approx: true, neighborhood: 'Bedford-Stuyvesant' }, categories: ['park'], general: false, lookup: { ok: true, provider: 'overpass', places } });
    expect(a).toContain('from Bedford-Stuyvesant');
    expect(a).toContain("neighborhood's center point");
  });
  it('never fabricates when lookup failed', () => {
    const a = buildNearbyAnswer({ origin: { point: ORIGIN, approx: false, neighborhood: null }, categories: ['grocery'], general: false, lookup: { ok: false, provider: null, places: [] } });
    expect(a).toBe(NEARBY_UNAVAILABLE_MESSAGE);
    expect(a).not.toMatch(/\d+ min walk/);
  });
  it('says none found instead of inventing', () => {
    const a = buildNearbyAnswer({ origin: { point: ORIGIN, approx: false, neighborhood: null }, categories: ['laundromat'], general: false, lookup: { ok: true, provider: 'overpass', places } });
    expect(a).toContain('No laundromat was found');
  });
  it('ranks by distance', () => {
    const r = rankPlaces(ORIGIN, places, 'grocery');
    expect(r[0].meters).toBeLessThanOrEqual(r[r.length - 1].meters);
  });
  it('safety check catches address and coordinate leaks', () => {
    expect(nearbyAnswerIsSafe('near 500 Nostrand Avenue', '500 Nostrand Avenue')).toBe(false);
    expect(nearbyAnswerIsSafe('at 40.678200, -73.944200')).toBe(false);
    expect(nearbyAnswerIsSafe('Food Bazaar on Nostrand Avenue')).toBe(true);
  });
});

function makeDeps(over: Partial<PiLiveStore> = {}, fetchFn?: any, googleKey: string | null = null) {
  const store: any = {
    getProfile: async () => ({}),
    getListing: async () => ({ id: LISTING, title: 'Sunny room', neighborhood: 'Bedford-Stuyvesant', is_active: true }),
    getListingLocation: async () => ({ id: LISTING, neighborhood: 'Bedford-Stuyvesant', coordinates: { lat: ORIGIN.lat, lng: ORIGIN.lng }, address: '500 Nostrand Avenue' }),
    getSavedListings: async () => [],
    countUserCallsToday: async () => 0,
    recordUserCall: async () => {},
    getCachedBreakdown: async () => null,
    putCachedBreakdown: async () => {},
    learningOptIn: async () => false,
    ...over,
  };
  const aiSpy = vi.fn(async () => ({ ok: true, text: 'Regular answer' }));
  const deps = { store, ai: aiSpy as any, parseJson: () => null, featureEnabled: () => true, nyDayStartIso: () => new Date().toISOString(), googlePlacesKey: googleKey, nearbyFetch: fetchFn } as PiLiveDeps;
  return { deps, aiSpy };
}

describe('pi-live-qa handler integration', () => {
  it('answers a nearby grocery question from verified data without calling the model', async () => {
    const f = fakeFetch({ 'overpass-api.de': { ok: true, status: 200, body: OVERPASS_SAMPLE } });
    const { deps, aiSpy } = makeDeps({}, f);
    const r = await handlePiLiveQa(USER, { question: 'How close is the nearest grocery store?', listingId: LISTING }, deps);
    expect(r.status).toBe(200);
    expect(String(r.body.answer)).toContain('Food Bazaar');
    expect(String(r.body.answer)).not.toContain('500 Nostrand');
    expect(r.body.live).toBe(true);
    expect(aiSpy).not.toHaveBeenCalled();
  });
  it('says lookup unavailable when providers fail, with no invented places', async () => {
    const { deps, aiSpy } = makeDeps({}, fakeFetch({}));
    const r = await handlePiLiveQa(USER, { question: 'Closest subway?', listingId: LISTING }, deps);
    expect(r.body.answer).toBe(NEARBY_UNAVAILABLE_MESSAGE);
    expect(aiSpy).not.toHaveBeenCalled();
  });
  it('refuses Fair Housing topics', async () => {
    const { deps } = makeDeps({}, fakeFetch({}));
    const r = await handlePiLiveQa(USER, { question: 'Is the area near the closest park safe?', listingId: LISTING }, deps);
    expect(r.body.answer).toBe(NEARBY_FAIR_HOUSING_MESSAGE);
  });
  it('asks the renter to start from the listing when no listing id is sent', async () => {
    const { deps } = makeDeps({}, fakeFetch({}));
    const r = await handlePiLiveQa(USER, { question: 'nearest grocery store?' }, deps);
    expect(r.body.answer).toBe(NEARBY_NEEDS_LISTING_MESSAGE);
  });
  it('uses the neighborhood centroid when the listing has no coordinates', async () => {
    const f = fakeFetch({ 'overpass-api.de': { ok: true, status: 200, body: OVERPASS_SAMPLE } });
    const { deps } = makeDeps({ getListingLocation: async () => ({ id: LISTING, neighborhood: 'Bedford-Stuyvesant', coordinates: null }) } as any, f);
    const r = await handlePiLiveQa(USER, { question: 'Closest park nearby?', listingId: LISTING }, deps);
    expect(String(r.body.answer)).toMatch(/from Bedford-Stuyvesant|No park was found/);
  });
  it('leaves non-nearby listing questions on the normal AI path', async () => {
    const { deps, aiSpy } = makeDeps({}, fakeFetch({}));
    const r = await handlePiLiveQa(USER, { question: 'What should I ask before touring?', listingId: LISTING }, deps);
    expect(aiSpy).toHaveBeenCalled();
    expect(r.body.answer).toBe('Regular answer');
  });
});

describe('client wiring across all four surfaces', () => {
  it('ListingDetail passes listingId with the Ask Pi prefill', () => {
    const src = read('screens/web/WebListingDetailScreen.tsx');
    expect(src).toContain('piAskListingParams(piAskListingPrompt(');
    expect(src).toContain('}), property.id)');
    expect(piAskListingParams('Tell me', LISTING)).toEqual({ initialPrompt: 'Tell me', listingId: LISTING });
    expect(piAskListingParams('Tell me', 'bad')).toEqual({ initialPrompt: 'Tell me' });
  });
  it('reads listingId from params or web query string', () => {
    expect(readPiListingId({ listingId: LISTING })).toBe(LISTING);
    expect(readPiListingId({}, '?initialPrompt=hi&listingId=' + LISTING)).toBe(LISTING);
    expect(readPiListingId({}, '?listingId=nope')).toBeNull();
  });
  it('Pi feed sends listingId and shows nearby chips in listing context', () => {
    const src = read('components/pi/PiDailyFeedView.tsx');
    expect(src).toContain('listingId: listingContextId ?? areaContext');
    expect(src).toContain('PI_NEARBY_CHIPS');
    expect(PI_NEARBY_CHIPS.map((c) => c.label)).toEqual(['Nearest grocery store?', 'Closest park nearby?', 'Bars & restaurants nearby?', 'Closest subway?']);
    expect(read('screens/renter/AIAssistantScreen.tsx')).toContain('PiDailyFeedView');
    expect(read('screens/web/WebAIAssistantScreen.tsx')).toContain('PiDailyFeedView');
  });
  it('keeps map keys server-side', () => {
    expect(read('supabase/functions/pi-live-qa/index.ts')).toContain("Deno.env.get('GOOGLE_PLACES_API_KEY')");
    for (const f of ['utils/piNearbyChips.ts', 'components/pi/PiDailyFeedView.tsx', 'services/piLiveAiService.ts']) {
      expect(read(f)).not.toMatch(/AIza|GOOGLE_PLACES_API_KEY|GOOGLE_MAPS_API_KEY/);
    }
  });
});
