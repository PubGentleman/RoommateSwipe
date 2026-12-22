// rough-edges-1222: NYC-only address suggestions, phone listing draft, auth/v1/user 403 noise.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { isNycNominatimResult, isNycSuggestionText } from '../utils/nycAddress';
import { wizardDraftKey, serializeWizardDraft, parseWizardDraft } from '../utils/wizardDraft';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

describe('NYC-only suggestions', () => {
  it('drops New Jersey and other states by description', () => {
    expect(isNycSuggestionText({ description: 'Hoboken Avenue, Jersey City, NJ, USA' })).toBe(false);
    expect(isNycSuggestionText({ description: '101 Bedford Avenue, Iselin, NJ, USA' })).toBe(false);
    expect(isNycSuggestionText({ description: '101 Bedford Avenue, Brooklyn, NY, USA' })).toBe(true);
  });

  it('Nominatim: keeps 5 boroughs, drops NJ, Long Island, Connecticut', () => {
    expect(isNycNominatimResult({ address: { postcode: '11211', state: 'New York', county: 'Kings County' } })).toBe(true);
    expect(isNycNominatimResult({ address: { postcode: '11101', state: 'New York' } })).toBe(true);
    expect(isNycNominatimResult({ address: { postcode: '10466', state: 'New York' } })).toBe(true);
    expect(isNycNominatimResult({ address: { postcode: '10301', state: 'New York' } })).toBe(true);
    expect(isNycNominatimResult({ address: { postcode: '10001', state: 'New York' } })).toBe(true);
    expect(isNycNominatimResult({ address: { postcode: '07030', state: 'New Jersey' } })).toBe(false);
    expect(isNycNominatimResult({ address: { postcode: '07302', state: 'New Jersey' } })).toBe(false);
    expect(isNycNominatimResult({ address: { postcode: '11530', state: 'New York', county: 'Nassau County' } })).toBe(false);
    expect(isNycNominatimResult({ address: { postcode: '11550', state: 'New York', county: 'Nassau County' } })).toBe(false);
    expect(isNycNominatimResult({ address: { postcode: '11710', state: 'New York', county: 'Nassau County' } })).toBe(false);
    expect(isNycNominatimResult({ address: { state: 'New York', county: 'Nassau County' }, display_name: 'Town of Hempstead, Nassau County, New York, United States' })).toBe(false);
    expect(isNycNominatimResult({ address: { state: 'New York', county: 'Queens County' }, display_name: 'Queens Village, Queens County, Queens, New York, United States' })).toBe(true);
    expect(isNycNominatimResult({ address: { postcode: '06517', state: 'Connecticut' } })).toBe(false);
  });

  it('phone wizard filters Nominatim results and asks for more rows so NYC ones are not crowded out', () => {
    const s = read('screens/host/CreateEditListingScreen.tsx');
    expect(s).toMatch(/rows\.filter\(isNycNominatimResult\)/);
    expect(s).toMatch(/limit=15&zoom=18/);
  });

  it('places-proxy filters region=nyc predictions by ZIP and keeps verify logic', () => {
    const s = read('supabase/functions/places-proxy/index.ts');
    expect(s).toMatch(/region === 'nyc' && Array\.isArray\(data\?\.predictions\)/);
    expect(s).toMatch(/isNycPrediction/);
    expect(s).toMatch(/auth\.getUser\(token\)/);
  });

  it('pick-time NYC guard is still in both wizards', () => {
    expect(read('screens/web/WebCreateListingScreen.tsx')).toMatch(/nycAddressError/);
    expect(read('screens/host/CreateEditListingScreen.tsx')).toMatch(/nycAddressError/);
  });
});

describe('phone listing draft storage', () => {
  it('key is per user', () => {
    expect(wizardDraftKey('phone-listing', 'u1')).not.toBe(wizardDraftKey('phone-listing', 'u2'));
    expect(wizardDraftKey('phone-listing', 'u1')).toContain('u1');
  });
  it('round trip keeps step and fields', () => {
    const raw = serializeWizardDraft(3, { title: 'Sunny', address: '101 Bedford Avenue' }, 1, 1000);
    const d = parseWizardDraft<any>(raw, { version: 1, maxStep: 12, now: 2000 });
    expect(d?.step).toBe(3);
    expect(d?.data.title).toBe('Sunny');
  });
  it('ignores other versions, bad json and expired drafts', () => {
    expect(parseWizardDraft(serializeWizardDraft(1, { a: 1 }, 2), { version: 1, maxStep: 7 })).toBeNull();
    expect(parseWizardDraft('{bad', { version: 1, maxStep: 7 })).toBeNull();
    const old = serializeWizardDraft(1, { a: 1 }, 1, 0);
    expect(parseWizardDraft(old, { version: 1, maxStep: 7, now: 30 * 24 * 3600 * 1000 })).toBeNull();
  });
  it('phone wizard saves only for new listings, per user, and clears on publish', () => {
    const s = read('screens/host/CreateEditListingScreen.tsx');
    expect(s).toMatch(/PHONE_LISTING_DRAFT = 'phone-listing'/);
    expect(s).toMatch(/if \(phoneDraftRestoredRef\.current \|\| isEditing\) return;/);
    expect(s).toMatch(/if \(isEditing \|\| !phoneDraftRestoredRef\.current \|\| !user\?\.id \|\| publishedRef\.current\) return;/);
    expect(s).toMatch(/clearWizardDraft\(PHONE_LISTING_DRAFT, user\.id\)/);
  });
});

describe('auth user 403 noise', () => {
  it('client code uses getAuthUser instead of raw getUser', () => {
    for (const f of ['App.tsx', 'services/sidebarService.ts', 'services/messageService.ts', 'services/groupService.ts']) {
      expect(read(f)).not.toMatch(/supabase\.auth\.getUser\(\)/);
      expect(read(f)).toMatch(/getAuthUser/);
    }
  });
});
