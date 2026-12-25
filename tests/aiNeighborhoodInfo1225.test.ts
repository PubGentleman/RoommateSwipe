import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  LISTING_SELECT_COLUMNS, listingLatLng, listingFullAddress, disabledResponseBody,
} from '../supabase/functions/ai-neighborhood-info/listingQuery';
import { featureEnabled } from '../supabase/functions/_shared/ai';

const root = path.resolve(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'supabase/functions/ai-neighborhood-info/index.ts'), 'utf8');

describe('ai-neighborhood-info: listing columns match the live schema', () => {
  it('selects zip_code and coordinates, never the missing zip / lat / lng columns', () => {
    const cols = LISTING_SELECT_COLUMNS.split(',').map((c) => c.trim());
    expect(cols).toContain('zip_code');
    expect(cols).toContain('coordinates');
    for (const missing of ['zip', 'lat', 'lng']) expect(cols).not.toContain(missing);
    expect(src).toContain('.select(LISTING_SELECT_COLUMNS)');
    expect(src).not.toMatch(/select\('[^']*\bzip\b/);
    expect(src).not.toMatch(/listing\.zip\b/);
    expect(src).not.toMatch(/listing\.lat\b|listing\.lng\b/);
  });

  it('reads lat/lng from coordinates ({ lat, lng } as stored live) and tolerates other shapes', () => {
    expect(listingLatLng({ coordinates: { lat: 40.6782, lng: -73.9442 } })).toEqual({ lat: 40.6782, lng: -73.9442 });
    expect(listingLatLng({ coordinates: { latitude: '40.7', longitude: '-73.9' } })).toEqual({ lat: 40.7, lng: -73.9 });
    expect(listingLatLng({ coordinates: '{"lat":40.7,"lng":-73.9}' })).toEqual({ lat: 40.7, lng: -73.9 });
    expect(listingLatLng({ coordinates: null })).toEqual({ lat: null, lng: null });
    expect(listingLatLng(null)).toEqual({ lat: null, lng: null });
    expect(listingLatLng({ coordinates: { lat: 'x', lng: 1 } })).toEqual({ lat: null, lng: null });
    expect(listingLatLng({ coordinates: { lat: 140, lng: 1 } })).toEqual({ lat: null, lng: null });
  });

  it('builds the address from zip_code and skips blank parts', () => {
    expect(listingFullAddress({ address: '123 Bedford Ave', city: 'Brooklyn', state: 'NY', zip_code: '11211' }))
      .toBe('123 Bedford Ave, Brooklyn, NY 11211');
    expect(listingFullAddress({ address: null, city: 'Brooklyn', state: 'NY', zip_code: null })).toBe('Brooklyn, NY');
    expect(listingFullAddress(null)).toBe('');
  });
});

describe('ai-neighborhood-info: feature switch runs before any DB or AI work', () => {
  it('ai-neighborhood-info is OFF by default', () => {
    expect(featureEnabled('ai-neighborhood-info', () => undefined)).toBe(false);
    expect(featureEnabled('ai-neighborhood-info', (k) => (k === 'AI_FEATURE_AI_NEIGHBORHOOD_INFO_ENABLED' ? 'true' : undefined))).toBe(true);
  });

  it('checks the flag before creating the client, authenticating, reading listings, or calling AI', () => {
    const handler = src.slice(src.indexOf('serve(async (req) => {'));
    const flag = handler.indexOf("if (!featureEnabled('ai-neighborhood-info'))");
    expect(flag).toBeGreaterThan(-1);
    for (const later of ['createClient(', 'auth.getUser', "from('listings')", 'await req.json()', 'aiComplete(']) {
      expect(handler.indexOf(later), later).toBeGreaterThan(flag);
    }
  });

  it('disabled response is a plain fallback body', () => {
    expect(disabledResponseBody()).toMatchObject({ fallback: true, disabled: true, walkScore: null, transitScore: null });
  });
});

describe('ai-neighborhood-info: error handler cannot crash', () => {
  it('declares listing outside the try block so the catch can read it', () => {
    const decl = src.indexOf('let listing: any = null;');
    const tryIdx = src.indexOf('try {', src.indexOf('serve(async (req) => {'));
    expect(decl).toBeGreaterThan(-1);
    expect(decl).toBeLessThan(tryIdx);
    expect(src).not.toMatch(/const \{ data: listing \} = await supabase/);
    const catchBlock = src.slice(src.lastIndexOf('} catch (error) {'));
    expect(catchBlock).toContain('listing?.neighborhood || listing?.city');
  });
});
