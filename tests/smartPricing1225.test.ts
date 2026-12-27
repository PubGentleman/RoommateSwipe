// CTO-124 Rhome Pi Smart Pricing (Dec 25 2026).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  suggestSmartPrice,
  smartPricingRentToApply,
  neighborhoodKey,
  resolveBorough,
  NYC_REFERENCE_DISCLOSURE,
  NYC_REFERENCE_RANGES,
  type SmartPricingCompRow,
} from '../utils/smartPricing';
import { getSmartPricingSuggestion, SMART_PRICING_COMP_COLUMNS } from '../services/smartPricingService';
import { piSafeText } from '../services/piDailyFeedModel';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

let seq = 0;
const comp = (o: Partial<SmartPricingCompRow>): SmartPricingCompRow => ({
  id: 'c' + (++seq),
  rent: 1500,
  neighborhood: 'Crown Heights',
  city: 'Brooklyn',
  zip_code: '11213',
  room_type: 'room',
  amenities: [],
  is_active: true,
  ...o,
});

const subject = { neighborhood: 'Crown Heights', city: 'Brooklyn', zip: '11213', roomType: 'room', amenities: [] as string[] };

describe('real comps ranking', () => {
  it('exact neighborhood comps outweigh same-borough comps', () => {
    const comps = [
      ...[1400, 1450, 1500, 1500, 1550].map((rent) => comp({ rent })),
      ...[2400, 2500, 2600].map((rent) => comp({ rent, neighborhood: 'Williamsburg', zip_code: '11211' })),
    ];
    const r = suggestSmartPrice(subject, comps);
    expect(r.compCount).toBe(8);
    expect(r.neighborhoodCompCount).toBe(5);
    expect(r.boroughCompCount).toBe(3);
    expect(r.confidence).toBe('high');
    expect(r.basis).toBe('neighborhood_comps');
    expect(r.recommended).toBeGreaterThanOrEqual(1400);
    expect(r.recommended).toBeLessThanOrEqual(1600);
    expect(r.low).toBeLessThanOrEqual(r.recommended);
    expect(r.recommended).toBeLessThanOrEqual(r.high);
    expect(r.disclosure).toBeNull();
  });

  it('neighborhood matching is exact: Harlem does not match East Harlem', () => {
    expect(neighborhoodKey('Harlem')).not.toBe(neighborhoodKey('East Harlem'));
    const comps = [1800, 1850, 1900].map((rent) => comp({ rent, neighborhood: 'East Harlem', city: 'Manhattan', zip_code: '10029' }));
    const r = suggestSmartPrice({ ...subject, neighborhood: 'Harlem', city: 'Manhattan', zip: '10027' }, comps);
    expect(r.neighborhoodCompCount).toBe(0);
    expect(r.boroughCompCount).toBe(3);
    expect(r.basis).toBe('borough_comps');
    expect(r.confidence).toBe('medium');
  });

  it('filters by room type and ignores inactive, paused, rented and the listing itself', () => {
    const comps = [
      comp({ rent: 1500 }), comp({ rent: 1550 }),
      comp({ rent: 4500, room_type: 'entire' }),
      comp({ rent: 900, room_type: 'shared_room' }),
      comp({ rent: 5000, is_active: false }),
      comp({ rent: 4800, is_paused: true }),
      comp({ rent: 4700, is_rented: true }),
      comp({ id: 'self', rent: 9999 }),
    ];
    const r = suggestSmartPrice({ ...subject, listingId: 'self' }, comps);
    expect(r.compCount).toBe(2);
    expect(r.confidence).toBe('medium');
    expect(r.recommended).toBeLessThan(2000);
  });

  it('does not use comps from another borough', () => {
    const comps = [2000, 2100, 2200].map((rent) => comp({ rent, neighborhood: 'Astoria', city: 'Queens', zip_code: '11102' }));
    const r = suggestSmartPrice(subject, comps);
    expect(r.compCount).toBe(0);
    expect(r.basis).toBe('nyc_reference');
  });

  it('adjusts for objective amenities, capped', () => {
    const comps = [1400, 1450, 1500, 1500, 1550].map((rent) => comp({ rent }));
    const base = suggestSmartPrice(subject, comps);
    const loaded = suggestSmartPrice({ ...subject, amenities: ['in_unit_laundry', 'elevator', 'air_conditioning', 'dishwasher', 'utilities_included'] }, comps);
    expect(loaded.recommended).toBeGreaterThan(base.recommended);
    expect(loaded.recommended).toBeLessThanOrEqual(Math.round(base.recommended * 1.12) + 25);
    expect(loaded.explanation.join(' ')).toMatch(/Adjusted up/);
  });

  it('clamps outlier comps', () => {
    const comps = [1400, 1450, 1500, 1550, 15000].map((rent) => comp({ rent }));
    const r = suggestSmartPrice(subject, comps);
    expect(r.compCount).toBe(4);
    expect(r.high).toBeLessThan(2500);
    expect(r.explanation.join(' ')).toMatch(/left out/);
  });

  it('multi-room listings: comp totals are split per open room and the suggestion scales to the rent field total', () => {
    const comps = [comp({ rent: 3000, rooms_available: 2 }), comp({ rent: 3200, rooms_available: 2 }), comp({ rent: 1500 })];
    const one = suggestSmartPrice(subject, comps);
    const two = suggestSmartPrice({ ...subject, openRooms: 2 }, comps);
    expect(one.recommended).toBeLessThan(2000);
    expect(two.roomsCovered).toBe(2);
    expect(two.recommended).toBe(one.recommended * 2);
  });

  it('resolves borough from zip, city or neighborhood', () => {
    expect(resolveBorough({ zip: '10466' })).toBe('Bronx');
    expect(resolveBorough({ city: 'Queens' })).toBe('Queens');
    expect(resolveBorough({ neighborhood: 'Williamsburg' })).toBe('Brooklyn');
    expect(resolveBorough({ city: 'New York' })).toBeNull();
  });
});

describe('thin / zero comps honest fallback', () => {
  it('zero comps: reference range, compCount 0, explicit disclosure, no invented counts', () => {
    const r = suggestSmartPrice(subject, []);
    expect(r.compCount).toBe(0);
    expect(r.confidence).toBe('baseline');
    expect(r.basis).toBe('nyc_reference');
    expect(r.disclosure).toBe(NYC_REFERENCE_DISCLOSURE);
    const ref = NYC_REFERENCE_RANGES.Brooklyn.private_room;
    expect(r.low).toBe(ref.low);
    expect(r.recommended).toBe(ref.recommended);
    const text = [r.headline, r.confidenceLabel, ...r.explanation, r.disclosure].join(' ');
    expect(text).toMatch(/No comparable active private room listings/);
    expect(text).not.toMatch(/based on \d+ (comparable|nearby|similar)/i);
    expect(text).not.toMatch(/\b\d+% of\b/);
  });

  it('one comp: low confidence, still reference range, mentions exactly 1 real comp', () => {
    const r = suggestSmartPrice(subject, [comp({ rent: 1600 })]);
    expect(r.compCount).toBe(1);
    expect(r.confidence).toBe('low');
    expect(r.basis).toBe('nyc_reference');
    expect(r.disclosure).toBe(NYC_REFERENCE_DISCLOSURE);
    expect(r.explanation.join(' ')).toMatch(/Only 1 comparable/);
  });

  it('unknown borough falls back to the NYC-wide reference range', () => {
    const r = suggestSmartPrice({ roomType: 'entire', city: 'New York' }, []);
    expect(r.borough).toBeNull();
    expect(r.recommended).toBe(NYC_REFERENCE_RANGES.NYC.entire_place.recommended);
  });

  it('service: failed listings read returns reference range with compCount 0', async () => {
    const failing = { from: () => ({ select: () => ({ eq: () => ({ limit: async () => ({ data: null, error: { message: 'x' } }) }) }) }) };
    const r = await getSmartPricingSuggestion(subject, failing);
    expect(r.loadFailed).toBe(true);
    expect(r.compCount).toBe(0);
    expect(r.disclosure).toBe(NYC_REFERENCE_DISCLOSURE);
  });

  it('service reads only logistics columns from active listings (read-only)', async () => {
    const calls: any[] = [];
    const rows = [comp({ rent: 1500 }), comp({ rent: 1550 })];
    const client = { from: (t: string) => { calls.push(['from', t]); return { select: (c: string) => { calls.push(['select', c]); return { eq: (k: string, v: any) => { calls.push(['eq', k, v]); return { limit: async () => ({ data: rows, error: null }) }; } }; } }; } };
    const r = await getSmartPricingSuggestion(subject, client);
    expect(r.compCount).toBe(2);
    expect(calls).toContainEqual(['eq', 'is_active', true]);
    expect(SMART_PRICING_COMP_COLUMNS).not.toMatch(/host_id|ideal_renter|gender|description/);
  });
});

describe('deposit guardrail and Fair Housing scrubbing', () => {
  it('deposit note never exceeds one month of the recommended rent', () => {
    for (const comps of [[], [comp({ rent: 1600 })], [1400, 1500, 1600, 1700, 1800, 1900].map((rent) => comp({ rent }))]) {
      const r = suggestSmartPrice(subject, comps);
      expect(r.maxDeposit).toBeLessThanOrEqual(r.recommended);
      expect(r.depositNote).toMatch(/one month's rent/);
      expect(r.depositNote).not.toMatch(/two months|2 months/i);
    }
  });

  it('all copy passes piSafeText and never mentions protected traits or neighborhood vibe/safety', () => {
    const r = suggestSmartPrice({ ...subject, amenities: ['elevator'] }, [1400, 1500, 1600].map((rent) => comp({ rent })));
    const lines = [r.headline, r.confidenceLabel, r.depositNote, r.applyLabel, ...r.explanation];
    for (const l of lines) expect(piSafeText(l)).toBe(l);
    const all = lines.join(' ').toLowerCase();
    for (const bad of ['safe', 'safety', 'vibe', 'family', 'families', 'student', 'gender', 'young', 'professional']) expect(all).not.toContain(bad);
  });

  it('a neighborhood name carrying a protected term is scrubbed from the copy', () => {
    const r = suggestSmartPrice({ ...subject, neighborhood: 'Christian Quarter' }, []);
    for (const l of r.explanation) expect(piSafeText(l)).toBe(l);
  });
});

describe('one-tap apply', () => {
  it('returns the recommended rent only, and nothing when the rent field is computed per room', () => {
    const r = suggestSmartPrice(subject, []);
    expect(smartPricingRentToApply(r)).toBe(r.recommended);
    expect(smartPricingRentToApply(r, { rentEditable: false })).toBeNull();
    expect(r.applyLabel).toBe('Apply $' + r.recommended.toLocaleString('en-US') + '/mo');
  });

  it('card and screens only fill the rent input; no save/publish calls', () => {
    const card = read('components/pi/PiSmartPricingCard.tsx');
    expect(card).toMatch(/onApply\(rent\)/);
    expect(card).not.toMatch(/supabase|\.insert\(|\.update\(|\.upsert\(|handlePublish|handleSave\(/i);
    expect(card).toMatch(/#FFB000/);
    // Dec 27 2026: D3 cleanup replaced the black Transit Grid keyline with a soft #E4E6EB hairline.
    expect(card).toMatch(/borderColor: '#E4E6EB'/);
    expect(card).not.toMatch(/borderColor: '#111111'/);
    expect(card).not.toMatch(/shadow(Color|Offset|Opacity|Radius)|elevation/i);
    expect(card).not.toMatch(/#(7c3aed|8b5cf6|6d28d9|a78bfa|violet)/i);
    const mobile = read('screens/host/CreateEditListingScreen.tsx');
    const web = read('screens/web/WebCreateListingScreen.tsx');
    expect(mobile).toMatch(/<SmartPricingCard[\s\S]*?onUse=\{\(rent\) => setPrice\(rent\)\}/);
    expect(web).toMatch(/<SmartPricingCard[\s\S]*?onUse=\{\(rent\) => set\('rent', String\(rent\)\)\}/);
  });
});
