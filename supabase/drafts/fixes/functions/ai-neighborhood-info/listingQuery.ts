/**
 * ai-neighborhood-info helpers (cleanup batch 1225). Pure functions, no Deno imports, so Vitest can unit-test them.
 *
 * Live public.listings columns (checked read-only Dec 25 2026): the zip is `zip_code` (there is no `zip` column) and the
 * coordinates live in the `coordinates` jsonb ({ lat, lng }); there are no `lat` / `lng` columns. The old select asked for
 * `zip, lat, lng`, so PostgREST failed and the function fell into its error handler.
 */
export const LISTING_SELECT_COLUMNS =
  'address, city, state, zip_code, coordinates, neighborhood, rent, bedrooms, bathrooms, title, neighborhood_briefing, neighborhood_briefing_at, walk_score, transit_score';

type ListingRow = {
  address?: string | null;
  city?: string | null;
  state?: string | null;
  zip_code?: string | null;
  coordinates?: unknown;
} | null | undefined;

function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Reads { lat, lng } (or { latitude, longitude }) from listings.coordinates; nulls when missing or invalid. */
export function listingLatLng(listing: ListingRow): { lat: number | null; lng: number | null } {
  let c: any = listing?.coordinates;
  if (typeof c === 'string') {
    try { c = JSON.parse(c); } catch { c = null; }
  }
  if (!c || typeof c !== 'object') return { lat: null, lng: null };
  const lat = toNum(c.lat ?? c.latitude);
  const lng = toNum(c.lng ?? c.longitude ?? c.lon);
  if (lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180) return { lat: null, lng: null };
  return { lat, lng };
}

/** "address, city, state zip" from the real columns, skipping blank parts. */
export function listingFullAddress(listing: ListingRow): string {
  if (!listing) return '';
  const head = [listing.address, listing.city, listing.state].map((v) => (v ?? '').toString().trim()).filter(Boolean).join(', ');
  const zip = (listing.zip_code ?? '').toString().trim();
  return [head, zip].filter(Boolean).join(' ');
}

/** Body returned when the neighborhood AI feature switch is off. HTTP 200 so clients show the fallback instead of an error. */
export function disabledResponseBody() {
  return {
    reply: 'Neighborhood info from Pi is turned off right now.',
    walkScore: null,
    transitScore: null,
    neighborhood: null,
    fallback: true,
    disabled: true,
  };
}
