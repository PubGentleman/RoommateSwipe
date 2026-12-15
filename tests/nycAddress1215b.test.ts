import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { isNycZip, nycAddressError, NYC_ONLY_MESSAGE, nycFirst } from '../utils/nycAddress';
import { friendlyListingSaveError } from '../utils/leaseTerm';

describe('fixes-1215b NYC-only listing address', () => {
  it('knows NYC ZIP codes in all five boroughs', () => {
    for (const z of ['10027', '10001', '10282', '10301', '10314', '10451', '10475', '11004', '11101', '11105', '11201', '11211', '11215', '11238', '11354', '11432', '11694', '11238-1234']) {
      expect(isNycZip(z), z).toBe(true);
    }
    for (const z of ['11010', '11001', '11550', '21225', '07030', '10501', '10701', '', null, undefined, '1123', 'abcde']) {
      expect(isNycZip(z as any), String(z)).toBe(false);
    }
  });

  it('rejects the two bad picks from the Dec 15 test and accepts their Brooklyn versions', () => {
    expect(nycAddressError({ city: 'Franklin Square', state: 'NY', zip: '11010' })).toBe(NYC_ONLY_MESSAGE);
    expect(nycAddressError({ city: 'Baltimore', state: 'MD', zip: '21225' })).toBe(NYC_ONLY_MESSAGE);
    expect(nycAddressError({ city: 'Brooklyn', state: 'NY', zip: '11238' })).toBeNull();
    expect(nycAddressError({ city: 'Brooklyn', state: 'New York', zip: '11215' })).toBeNull();
  });

  it('matches the server rule for drafts and missing ZIPs', () => {
    expect(nycAddressError({ city: '', state: '', zip: '' })).toBeNull();
    expect(nycAddressError({ city: 'TBD', state: 'TBD', zip: '' })).toBeNull();
    expect(nycAddressError({ city: 'New York', state: 'NY', zip: '' })).toBeNull();
    expect(nycAddressError({ city: 'Queens', state: '', zip: '' })).toBeNull();
    expect(nycAddressError({ city: 'Hoboken', state: 'NJ', zip: '' })).toBe(NYC_ONLY_MESSAGE);
    expect(nycAddressError({ city: 'Yonkers', state: 'NY', zip: '' })).toBe(NYC_ONLY_MESSAGE);
  });

  it('puts clearly-NYC suggestions first, keeping order otherwise', () => {
    const list = [
      { description: '700 Franklin Avenue, Franklin Square, NY, USA' },
      { description: '700 Franklin Avenue, Nutley, NJ, USA' },
      { description: '700 Franklin Avenue, Brooklyn, NY, USA' },
      { description: '31-15 21st Ave, Queens, NY, USA' },
    ];
    expect(nycFirst(list).map((s) => s.description.split(', ')[1])).toEqual(['Brooklyn', 'Queens', 'Franklin Square', 'Nutley']);
  });

  it('shows the server NYC message as is (not the generic 23514 text)', () => {
    expect(friendlyListingSaveError({ code: '23514', message: NYC_ONLY_MESSAGE })).toBe(NYC_ONLY_MESSAGE);
  });

  it('client ZIP ranges match the database guard', () => {
    const sql = fs.readFileSync('supabase/drafts/fixes-1215b/02_listings_nyc_guard.sql', 'utf8');
    for (const r of ['10001 and 10299', '10301 and 10314', '10451 and 10475', '11004, 11005', '11101 and 11120', '11201 and 11256', '11351 and 11499', '11690 and 11697']) {
      expect(sql).toContain(r);
    }
    expect(sql).toContain('before insert or update of city, state, zip_code on public.listings');
    expect(sql).toContain('new.published_at := now()');
  });

  it('restricts address autocomplete to NYC on web (browser key and places-proxy) and validates on both wizards', () => {
    const web = fs.readFileSync('screens/web/WebCreateListingScreen.tsx', 'utf8');
    expect(web).toContain("placesAutocomplete(q, { region: 'nyc' })");
    expect(web).toContain('strictBounds: true');
    expect(web).toContain('nycAddressError({ city: form.city, state: form.state, zip: form.zip })');
    const native = fs.readFileSync('screens/host/CreateEditListingScreen.tsx', 'utf8');
    expect(native).toContain('nycAddressError({ city, state, zip: zipCode })');
    const proxy = fs.readFileSync('supabase/functions/places-proxy/index.ts', 'utf8');
    expect(proxy).toContain("region === 'nyc'");
    expect(proxy).toContain('strictbounds=true');
  });
});
