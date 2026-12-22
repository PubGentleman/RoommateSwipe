/**
 * fixes-1215b: Rhome is NYC-only. Same rule as the database guard (supabase/drafts/fixes-1215b/02_listings_nyc_guard.sql,
 * public.is_nyc_zip + private.listings_nyc_guard), so the wizard shows the message before the server would refuse.
 * Unit tested in tests/nycAddress1215b.test.ts.
 */
export const NYC_ONLY_MESSAGE = 'Rhome is NYC-only for now. Use an address in Manhattan, Brooklyn, Queens, the Bronx or Staten Island.';

const NYC_CITIES = new Set(['new york', 'new york city', 'nyc', 'manhattan', 'brooklyn', 'queens', 'bronx', 'the bronx', 'staten island']);

export function isNycZip(zip?: string | null): boolean {
  const z = String(zip ?? '').trim();
  if (!/^[0-9]{5}(-[0-9]{4})?$/.test(z)) return false;
  const n = parseInt(z.slice(0, 5), 10);
  return (n >= 10001 && n <= 10299)    // Manhattan
    || (n >= 10301 && n <= 10314)      // Staten Island
    || (n >= 10451 && n <= 10475)      // Bronx
    || n === 11004 || n === 11005      // Queens (NYC side of Glen Oaks / Floral Park)
    || (n >= 11101 && n <= 11120)      // Queens (Long Island City)
    || (n >= 11201 && n <= 11256)      // Brooklyn
    || (n >= 11351 && n <= 11499)      // Queens
    || (n >= 11690 && n <= 11697);     // Queens (Rockaways)
}

/** null when the address is in NYC (or has no location yet); otherwise the message to show. */
export function nycAddressError(a: { city?: string | null; state?: string | null; zip?: string | null }): string | null {
  const zip = String(a.zip ?? '').trim();
  let state = String(a.state ?? '').trim().toUpperCase();
  const city = String(a.city ?? '').trim().toLowerCase();
  if (state === 'TBD') state = '';
  if (!zip && !state && (city === '' || city === 'tbd')) return null;
  if (state && state !== 'NY' && state !== 'NEW YORK') return NYC_ONLY_MESSAGE;
  if (zip) return isNycZip(zip) ? null : NYC_ONLY_MESSAGE;
  if (city === '' || city === 'tbd' || NYC_CITIES.has(city)) return null;
  return NYC_ONLY_MESSAGE;
}

/** Autocomplete suggestions with clearly-NYC ones ("…, Brooklyn, NY, USA") first; order is otherwise kept. */
export function nycFirst<T extends { description?: string; secondaryText?: string }>(list: readonly T[]): T[] {
  const re = /\b(new york|manhattan|brooklyn|queens|bronx|staten island), ny\b/i;
  const score = (s: T) => (re.test(String(s.description || s.secondaryText || '')) ? 0 : 1);
  return list.map((s, i) => ({ s, i })).sort((a, b) => score(a.s) - score(b.s) || a.i - b.i).map((x) => x.s);
}

/** NYC bounding box used to restrict the browser address autocomplete (Google Places LatLngBoundsLiteral). */
export const NYC_BOUNDS = { south: 40.4774, west: -74.2591, north: 40.9176, east: -73.7004 };

/**
 * rough-edges-1222: quick text check for an autocomplete suggestion ("101 Bedford Avenue, Brooklyn, NY, USA").
 * Drops suggestions whose description names another state. Long Island towns are also "NY", so the places-proxy
 * checks each NYC-region suggestion's ZIP; this is the extra guard on the client.
 */
export function isNycSuggestionText(s: { description?: string; secondaryText?: string }): boolean {
  const text = String(s.description || '') + ' ' + String(s.secondaryText || '');
  const m = String(s.description || '').match(/, ([A-Z]{2}), USA\s*$/);
  if (m && m[1] !== 'NY') return false;
  if (/\b(NJ|New Jersey|CT|Connecticut)\b/.test(text)) return false;
  return true;
}

/** rough-edges-1222: Nominatim (phone listing wizard) result is in the NYC 5 boroughs. */
export function isNycNominatimResult(r: { address?: Record<string, string> | null; display_name?: string | null }): boolean {
  const a = r?.address || {};
  const state = String(a.state || '').toLowerCase();
  if (state && state !== 'new york') return false;
  const zip = String(a.postcode || '').trim();
  if (zip) return isNycZip(zip);
  const county = String(a.county || '').toLowerCase();
  if (['kings county', 'queens county', 'bronx county', 'richmond county', 'new york county'].includes(county)) return true;
  const text = String(r?.display_name || '').toLowerCase();
  return /, (brooklyn|queens|bronx|manhattan|staten island|new york), /.test(text) && !/nassau|suffolk/.test(text);
}
