/**
 * ai-neighborhood-info helpers (cleanup batch 1225 + phase2 privacy audit). Pure functions, no Deno imports, so Vitest can unit-test them.
 *
 * Live public.listings columns (checked read-only Dec 25 2026): the zip is `zip_code` (there is no `zip` column) and the
 * coordinates live in the `coordinates` jsonb ({ lat, lng }); there are no `lat` / `lng` columns. The old select asked for
 * `zip, lat, lng`, so PostgREST failed and the function fell into its error handler.
 */
export const LISTING_SELECT_COLUMNS =
  'address, city, state, zip_code, coordinates, neighborhood, rent, bedrooms, bathrooms, title, neighborhood_briefing, neighborhood_briefing_at, walk_score, transit_score';

/**
 * Standing privacy rule: NEVER select or send occupation, what_i_do, age/birthday, zodiac_sign, or gender to AI models.
 */
export const PROFILE_SELECT_COLUMNS =
  'work_style, budget_min, budget_max, move_in_date, neighborhoods';

/** Fields that must never appear in ai-neighborhood-info prompts or profile selects. */
export const BLOCKED_AI_PROFILE_FIELDS = [
  'occupation',
  'what_i_do',
  'age',
  'birthday',
  'dob',
  'date_of_birth',
  'zodiac_sign',
  'gender',
  'gender_identity',
  'pronouns',
] as const;

type ListingRow = {
  address?: string | null;
  city?: string | null;
  state?: string | null;
  zip_code?: string | null;
  coordinates?: unknown;
} | null | undefined;

export type SafeNeighborhoodProfile = {
  work_style?: string | null;
  budget_min?: number | null;
  budget_max?: number | null;
  neighborhoods?: string[] | null;
  // Intentionally allow unknown extra properties so buildSafeUserContext drops them cleanly.
  [key: string]: unknown;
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

/**
 * Builds the sanitized user context block for follow-up chat ONLY.
 * - For `requestType === 'briefing'`: returns '' because briefings are cached on the shared `listings` row.
 * - For follow-up chat: includes only work_style, budget range, and preferred neighborhoods.
 *   Never includes occupation, what_i_do, age/birthday, zodiac_sign, gender, or any unknown field.
 */
export function buildSafeUserContext(
  profile: SafeNeighborhoodProfile,
  requestType: string | null | undefined,
): string {
  if (requestType === 'briefing' || !profile || typeof profile !== 'object') return '';

  const workStyle = typeof profile.work_style === 'string' && profile.work_style.trim()
    ? profile.work_style.trim()
    : 'unknown';
  const budgetMin = toNum(profile.budget_min);
  const budgetMax = toNum(profile.budget_max);
  const budgetLine = budgetMin !== null || budgetMax !== null
    ? `$${budgetMin ?? '?'}-$${budgetMax ?? '?'}/mo`
    : 'not specified';
  const neighborhoods = Array.isArray(profile.neighborhoods)
    ? profile.neighborhoods.filter((n): n is string => typeof n === 'string' && n.trim().length > 0).map((n) => n.trim())
    : [];

  return [
    'USER CONTEXT:',
    `- Work style: ${workStyle}${workStyle === 'remote' ? ' (works from home - transit less critical)' : ''}`,
    `- Budget: ${budgetLine}`,
    `- Preferred neighborhoods: ${neighborhoods.length > 0 ? neighborhoods.join(', ') : 'flexible'}`,
  ].join('\n');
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
