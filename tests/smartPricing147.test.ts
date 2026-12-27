// CTO-147 Smart Pricing comparable-listing helper (Dec 26 2026).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeComparablePricing,
  comparableRentToUse,
  comparableCompKind,
  buildStreetEasyCompsUrl,
  percentileOf,
  COMPARABLE_INSUFFICIENT_MESSAGE,
  type ComparableCompRow,
} from '../utils/smartPricing';
import { fetchComparableComps, getComparablePricing, COMPARABLE_COMP_COLUMNS } from '../services/smartPricingService';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

let seq = 0;
const comp = (o: Partial<ComparableCompRow>): ComparableCompRow => ({
  id: 'c' + (++seq),
  title: 'Sunny room',
  rent: 1500,
  neighborhood: 'Williamsburg',
  city: 'Brooklyn',
  zip_code: '11211',
  room_type: 'room',
  bedrooms: 2,
  is_active: true,
  is_paused: false,
  is_rented: false,
  is_archived: false,
  ...o,
});

const subject = { neighborhood: 'Williamsburg', city: 'Brooklyn', zip: '11211', roomType: 'room' };

describe('neighborhood-level comps', () => {
  it('computes 25th / 50th / 75th percentiles rounded to the nearest $25', () => {
    const comps = [1310, 1400, 1500, 1600, 1710].map((rent) => comp({ rent }));
    const r = computeComparablePricing(subject, comps);
    expect(r.status).toBe('ok');
    if (r.status !== 'ok') return;
    expect(r.scope).toBe('neighborhood');
    expect(r.scopeLabel).toBe('Williamsburg');
    expect(r.compCount).toBe(5);
    // sorted: 1310 1400 1500 1600 1710 -> p25 = 1400, p50 = 1500, p75 = 1600
    expect(r.suggestedLow).toBe(1400);
    expect(r.suggestedMedian).toBe(1500);
    expect(r.suggestedHigh).toBe(1600);
    expect(r.useRent).toBe(1500);
    expect(r.roomTypeLabel).toBe('private room');
  });

  it('rounds interpolated percentiles to the nearest $25', () => {
    const comps = [1300, 1360, 1490, 1600].map((rent) => comp({ rent }));
    const r = computeComparablePricing(subject, comps);
    if (r.status !== 'ok') throw new Error('expected ok');
    // p25 index 0.75 -> 1300 + 0.75*60 = 1345 -> 1350; median -> (1360+1490)/2 = 1425; p75 index 2.25 -> 1490 + 0.25*110 = 1517.5 -> 1525
    expect(r.suggestedLow).toBe(1350);
    expect(r.suggestedMedian).toBe(1425);
    expect(r.suggestedHigh).toBe(1525);
    expect(percentileOf([10, 20], 0.5)).toBe(15);
  });

  it('neighborhood matching is exact: Harlem does not count East Harlem', () => {
    const comps = [
      ...[1700, 1800, 1900].map((rent) => comp({ rent, neighborhood: 'East Harlem', city: 'Manhattan', zip_code: '10029' })),
    ];
    const r = computeComparablePricing({ neighborhood: 'Harlem', city: 'Manhattan', zip: '10027', roomType: 'room' }, comps);
    if (r.status !== 'ok') throw new Error('expected borough fallback');
    expect(r.scope).toBe('borough');
    expect(r.scopeLabel).toBe('Manhattan');
  });

  it('entire places prefer matching or nearby bedroom counts', () => {
    const comps = [
      ...[3000, 3100, 3200].map((rent) => comp({ rent, room_type: 'entire', bedrooms: 2 })),
      ...[6000, 6200, 6400].map((rent) => comp({ rent, room_type: 'entire', bedrooms: 5 })),
    ];
    const r = computeComparablePricing({ ...subject, roomType: 'entire', bedrooms: 2 }, comps);
    if (r.status !== 'ok') throw new Error('expected ok');
    expect(r.compCount).toBe(3);
    expect(r.suggestedHigh).toBeLessThan(4000);
    expect(r.roomTypeLabel).toBe('entire place');
  });
});

describe('borough fallback and insufficient data', () => {
  it('widens to the borough when the neighborhood has fewer than 3 comps', () => {
    const comps = [
      ...[1400, 1500].map((rent) => comp({ rent })),
      ...[1300, 1450, 1550, 1700].map((rent) => comp({ rent, neighborhood: 'Bushwick', zip_code: '11221' })),
      ...[2500, 2600].map((rent) => comp({ rent, neighborhood: 'Astoria', city: 'Queens', zip_code: '11102' })),
    ];
    const r = computeComparablePricing(subject, comps);
    if (r.status !== 'ok') throw new Error('expected ok');
    expect(r.scope).toBe('borough');
    expect(r.scopeLabel).toBe('Brooklyn');
    expect(r.compCount).toBe(6);
    expect(r.explanation).toContain('Based on 6 similar private rooms in Brooklyn');
  });

  it('returns insufficient_data with no numbers when fewer than 2 real comps exist', () => {
    const r = computeComparablePricing(subject, [comp({ rent: 1500 })]);
    expect(r.status).toBe('insufficient_data');
    expect(r.compCount).toBe(1);
    expect(r.suggestedLow).toBeNull();
    expect(r.suggestedMedian).toBeNull();
    expect(r.suggestedHigh).toBeNull();
    expect(r.useRent).toBeNull();
    expect(r.explanation).toBe(COMPARABLE_INSUFFICIENT_MESSAGE);
    expect(comparableRentToUse(r)).toBeNull();
  });

  it('returns insufficient_data with zero comps and never uses reference ranges', () => {
    const r = computeComparablePricing({ neighborhood: 'Tottenville', city: 'Staten Island', roomType: 'shared_room' }, []);
    expect(r.status).toBe('insufficient_data');
    expect(r.compCount).toBe(0);
    expect(JSON.stringify(r)).not.toMatch(/reference/i);
  });

  it('does not borrow comps from another borough', () => {
    const comps = [2000, 2100, 2200].map((rent) => comp({ rent, neighborhood: 'Astoria', city: 'Queens', zip_code: '11102' }));
    const r = computeComparablePricing(subject, comps);
    expect(r.status).toBe('insufficient_data');
  });
});

describe('exclusions and historical filled listings', () => {
  it('excludes [TEST] listings, drafts, paused, archived/deleted, hidden, own listing, and invalid/zero prices', () => {
    const good = [1400, 1500, 1600].map((rent) => comp({ rent }));
    const bad: ComparableCompRow[] = [
      comp({ rent: 9000, title: '[TEST] iOS Host Sunny Private Room' }),
      comp({ rent: 9000, title: '[test] web host room' }),
      comp({ rent: 9100, is_active: false }), // draft
      comp({ rent: 9200, is_paused: true }),
      comp({ rent: 9300, is_archived: true }),
      comp({ rent: 9400, auto_hidden: true }),
      comp({ rent: 9500, hidden_by_account_deletion: 'live' as unknown as boolean }),
      comp({ rent: 9600, status: 'rejected' }),
      comp({ rent: 0 }),
      comp({ rent: null, price: null }),
      comp({ rent: -500 }),
      comp({ rent: 9700, id: 'editing-me' }),
      comp({ rent: 9800, room_type: 'entire' }),
    ];
    const r = computeComparablePricing({ ...subject, listingId: 'editing-me' }, [...good, ...bad]);
    if (r.status !== 'ok') throw new Error('expected ok');
    expect(r.compCount).toBe(3);
    expect(r.suggestedHigh).toBe(1550);
  });

  it('includes historical rented/filled listings and counts them separately', () => {
    const comps = [
      comp({ rent: 1400 }),
      comp({ rent: 1500 }),
      comp({ rent: 1550, is_active: false, is_rented: true, rented_date: '2026-12-01' }),
      comp({ rent: 1600, is_rented: true }),
      comp({ rent: 9000, is_rented: true, title: '[TEST] filled room' }),
      comp({ rent: 9100, is_rented: true, is_archived: true }),
    ];
    const r = computeComparablePricing(subject, comps);
    if (r.status !== 'ok') throw new Error('expected ok');
    expect(r.compCount).toBe(4);
    expect(r.activeCompCount).toBe(2);
    expect(r.historicalFilledCount).toBe(2);
    expect(r.explanation).toContain('(including 2 recently filled)');
    expect(comparableCompKind(comp({ is_active: false, is_rented: true }))).toBe('filled');
    expect(comparableCompKind(comp({ is_active: false }))).toBeNull();
  });

  it('filled listings can lift a thin area out of insufficient_data', () => {
    const r = computeComparablePricing(subject, [comp({ rent: 1400 }), comp({ rent: 1500, is_active: false, rented_date: '2026-11-20' })]);
    expect(r.status).toBe('ok');
    expect(r.historicalFilledCount).toBe(1);
  });

  it('service reads active + rented listings with logistics columns only (read-only)', async () => {
    const calls: any[] = [];
    const rows = [comp({ rent: 1500 }), comp({ rent: 1550, is_rented: true, is_active: false })];
    const client = { from: (t: string) => { calls.push(['from', t]); return { select: (c: string) => { calls.push(['select', c]); return { or: (f: string) => { calls.push(['or', f]); return { limit: async () => ({ data: rows, error: null }) }; } }; } }; } };
    const r = await getComparablePricing(subject, client);
    expect(r.loadFailed).toBe(false);
    expect(r.status).toBe('ok');
    expect(r.historicalFilledCount).toBe(1);
    expect(calls).toContainEqual(['or', 'is_active.eq.true,is_rented.eq.true']);
    expect(COMPARABLE_COMP_COLUMNS).toMatch(/title/);
    expect(COMPARABLE_COMP_COLUMNS).not.toMatch(/host_id|ideal_renter|gender|description/);
  });

  it('service failure yields insufficient_data, never invented prices', async () => {
    const failing = { from: () => ({ select: () => ({ or: () => ({ limit: async () => ({ data: null, error: { message: 'x' } }) }) }) }) };
    const f = await fetchComparableComps(failing);
    expect(f.loadFailed).toBe(true);
    const r = await getComparablePricing(subject, failing);
    expect(r.status).toBe('insufficient_data');
    expect(r.suggestedMedian).toBeNull();
  });
});

describe('market position and explanations', () => {
  const comps = [1350, 1450, 1500, 1550, 1650].map((rent) => comp({ rent }));

  it('classifies below_market with % below median', () => {
    const r = computeComparablePricing({ ...subject, enteredPrice: 1200 }, comps);
    if (r.status !== 'ok') throw new Error('expected ok');
    expect([r.suggestedLow, r.suggestedMedian, r.suggestedHigh]).toEqual([1450, 1500, 1550]);
    expect(r.marketPosition).toBe('below_market');
    expect(r.percentVsMedian).toBe(20);
    expect(r.explanation).toContain('20% below similar private rooms in Williamsburg');
  });

  it('classifies competitive inside the range', () => {
    const r = computeComparablePricing({ ...subject, enteredPrice: 1500 }, comps);
    if (r.status !== 'ok') throw new Error('expected ok');
    expect(r.marketPosition).toBe('competitive');
    expect(r.explanation).toBe('Based on 5 similar private rooms in Williamsburg ($1,450–$1,550/mo). Your price of $1,500 is right in line with the market.');
  });

  it('classifies above_market with % above median', () => {
    const r = computeComparablePricing({ ...subject, enteredPrice: 1770 }, comps);
    if (r.status !== 'ok') throw new Error('expected ok');
    expect(r.marketPosition).toBe('above_market');
    expect(r.percentVsMedian).toBe(18);
    expect(r.explanation).toContain('Your price is 18% above similar private rooms in Williamsburg, which can slow down inquiries.');
  });

  it('has no market position until a rent is typed, and explains the typical rent', () => {
    const r = computeComparablePricing(subject, comps);
    if (r.status !== 'ok') throw new Error('expected ok');
    expect(r.marketPosition).toBeNull();
    expect(r.explanation).toContain('The typical rent is $1,500/mo.');
  });

  it('multi-room rent fields: comps split per open room and the range scales to the total', () => {
    const multi = [1400, 1500, 1600].map((rent) => comp({ rent }));
    const r = computeComparablePricing({ ...subject, openRooms: 2 }, [...multi, comp({ rent: 3000, rooms_available: 2 })]);
    if (r.status !== 'ok') throw new Error('expected ok');
    expect(r.roomsCovered).toBe(2);
    expect(r.suggestedMedian).toBe(3000);
    expect(comparableRentToUse(r)).toBe(3000);
    expect(comparableRentToUse(r, { rentEditable: false })).toBeNull();
  });
});

describe('StreetEasy reference link', () => {
  it('uses neighborhood + bedrooms', () => {
    expect(buildStreetEasyCompsUrl({ neighborhood: 'Williamsburg', borough: 'Brooklyn', bedrooms: 2 })).toBe('https://streeteasy.com/for-rent/williamsburg/beds:2');
    expect(buildStreetEasyCompsUrl({ neighborhood: 'Bed-Stuy', bedrooms: '1' })).toBe('https://streeteasy.com/for-rent/bed-stuy/beds:1');
  });
  it('falls back to the borough', () => {
    expect(buildStreetEasyCompsUrl({ neighborhood: '', borough: 'Staten Island', bedrooms: 3 })).toBe('https://streeteasy.com/for-rent/staten-island/beds:3');
  });
  it('omits beds for studios / unspecified bedrooms', () => {
    expect(buildStreetEasyCompsUrl({ neighborhood: 'Astoria', bedrooms: 0 })).toBe('https://streeteasy.com/for-rent/astoria');
    expect(buildStreetEasyCompsUrl({ neighborhood: 'Astoria' })).toBe('https://streeteasy.com/for-rent/astoria');
  });
  it('falls back to nyc with no area, and slugifies safely', () => {
    expect(buildStreetEasyCompsUrl({})).toBe('https://streeteasy.com/for-rent/nyc');
    expect(buildStreetEasyCompsUrl({ neighborhood: '  ', borough: null, bedrooms: null })).toBe('https://streeteasy.com/for-rent/nyc');
    expect(buildStreetEasyCompsUrl({ neighborhood: "Hell's Kitchen / West!", bedrooms: 1 })).toBe('https://streeteasy.com/for-rent/hells-kitchen-west/beds:1');
  });
  it('result carries the StreetEasy URL in both ok and insufficient_data states', () => {
    const ok = computeComparablePricing({ ...subject, bedrooms: 2 }, [1400, 1500, 1600].map((rent) => comp({ rent })));
    expect(ok.streetEasyUrl).toBe('https://streeteasy.com/for-rent/williamsburg/beds:2');
    const none = computeComparablePricing({ ...subject, bedrooms: 2 }, []);
    expect(none.status).toBe('insufficient_data');
    expect(none.streetEasyUrl).toBe('https://streeteasy.com/for-rent/williamsburg/beds:2');
  });
});

describe('entry points', () => {
  it('SmartPricingCard is wired below the rent input on web and mobile, prefill-only', () => {
    const mobile = read('screens/host/CreateEditListingScreen.tsx');
    const web = read('screens/web/WebCreateListingScreen.tsx');
    expect(mobile).toMatch(/testID="listing-rent"[\s\S]*?<SmartPricingCard[\s\S]*?onUse=\{\(rent\) => setPrice\(rent\)\}/);
    expect(web).toMatch(/testID="web-listing-rent"[\s\S]*?<SmartPricingCard[\s\S]*?onUse=\{\(rent\) => set\('rent', String\(rent\)\)\}/);
    expect(mobile).not.toContain('PiSmartPricingCard');
    expect(web).not.toContain('PiSmartPricingCard');
    const card = read('components/SmartPricingCard.tsx');
    expect(card).toContain('Check StreetEasy comps');
    expect(card).toContain("window.open(url, '_blank', 'noopener,noreferrer')");
    expect(card).toContain('Linking.openURL');
    expect(card).toMatch(/smart-pricing-empty/);
    expect(card).not.toMatch(/supabase|\.insert\(|\.update\(|\.upsert\(|handlePublish|handleSave\(/i);
    expect(card).not.toMatch(/fetch\(|axios/);
  });
});
