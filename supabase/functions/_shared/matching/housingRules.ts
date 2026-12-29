/**
 * Host-listing fair-housing rules (Legal memo §3B and §4 items 1, 7, 8, 10, 11, 12).
 * Pure functions shared by the listing wizard, listing search and Edge Functions.
 */
import { mentionsProtectedCharacteristic } from './fairHousing.ts';

export interface ListingGateInput {
  listingType?: string | null;     // room_in_host_home | room | entire_apartment
  roomType?: string | null;        // room | shared_room | entire
  hostLivesIn?: boolean | null;
  hostType?: string | null;        // individual | landlord | company | agent
  notPubliclyAssistedAttested?: boolean | null;
  liveInAttested?: boolean | null;
  liveInPrefSuspended?: boolean | null;
}

/** Item 1: a gender preference is allowed only for occupant room rentals by individual hosts, not publicly assisted. */
export function hostGenderPreferenceAllowed(l: ListingGateInput): boolean {
  const isSharedHome = l.listingType === 'room_in_host_home' || (!l.listingType && (l.roomType === 'room' || l.roomType === 'shared_room'));
  const attested = l.liveInAttested === true || l.notPubliclyAssistedAttested === true;
  return (
    isSharedHome &&
    l.roomType !== 'entire' &&
    l.listingType !== 'entire_apartment' &&
    l.hostLivesIn === true &&
    (l.hostType ?? 'individual') === 'individual' &&
    attested &&
    l.liveInPrefSuspended !== true
  );
}

/** Returns the preference to store: anything failing the gate is forced to 'any' (also used for backfill). */
const VALID_HOST_GENDER_PREFS = new Set(['female_only', 'male_only', 'nonbinary_only', 'women_and_nonbinary', 'men_and_nonbinary', 'women_and_men']);
export function gatedTenantGenderPreference(l: ListingGateInput, requested?: string | null): 'any' | 'female_only' | 'male_only' | 'nonbinary_only' | 'women_and_nonbinary' | 'men_and_nonbinary' | 'women_and_men' {
  if (!hostGenderPreferenceAllowed(l)) return 'any';
  return requested && VALID_HOST_GENDER_PREFS.has(requested) ? (requested as any) : 'any';
}

/** Map a `listings` row (snake_case) to the gate input. */
export function listingGateFromRow(row: Record<string, any> | null | undefined, hostType?: string | null): ListingGateInput {
  const r = row || {};
  return {
    listingType: r.listing_type ?? r.listingType ?? null,
    roomType: r.room_type ?? r.roomType ?? null,
    hostLivesIn: r.host_lives_in ?? r.hostLivesIn ?? null,
    hostType: hostType ?? r.host_type ?? r.hostType ?? r.host?.host_type ?? null,
    notPubliclyAssistedAttested: !!(r.not_publicly_assisted_attested_at ?? r.notPubliclyAssistedAttested),
    liveInAttested: (r.live_in_attested ?? r.liveInAttested) === true,
    liveInPrefSuspended: (r.live_in_pref_suspended ?? r.liveInPrefSuspended) === true,
  };
}

/** The tenant-gender preference that may be honored for a stored listing (failing the gate ⇒ 'any'). */
export function effectiveTenantGenderPreference(row: Record<string, any> | null | undefined, hostType?: string | null) {
  return gatedTenantGenderPreference(listingGateFromRow(row, hostType), row?.preferred_tenant_gender);
}

/** Version string stored with the not-publicly-assisted attestation. */
export const NOT_PUBLICLY_ASSISTED_ATTESTATION_VERSION = '2026-12-29.v1';
export const NOT_PUBLICLY_ASSISTED_ATTESTATION_TEXT =
  "I live in this home, and the room shares a kitchen, bathroom or other living space with me. " +
  "This isn't publicly assisted housing, such as NYCHA, Mitchell-Lama or a building with a tax exemption like 421-a.";

export const HOST_GENDER_PREFERENCE_DISCLAIMER =
  'You can state a gender preference only if you live in this unit and are renting a room or shared room in it ' +
  'as an individual, and the unit is not publicly assisted housing. Whole-unit listings and listings by agents, ' +
  'brokers or companies cannot state one. Rhome is not giving legal advice.';

/** Item 10: short fair-housing statement with official links. */
export const FAIR_HOUSING_NOTICE = {
  text: 'Rhome supports fair housing. It is illegal to discriminate in housing based on race, color, religion, ' +
    'national origin, sex, gender identity, sexual orientation, disability, familial status, age, lawful source of ' +
    'income, and other protected characteristics under federal, New York State and New York City law.',
  links: [
    { label: 'HUD Fair Housing', url: 'https://www.hud.gov/program_offices/fair_housing_equal_opp' },
    { label: 'NYS Division of Human Rights', url: 'https://dhr.ny.gov/' },
    { label: 'NYC Commission on Human Rights', url: 'https://www.nyc.gov/site/cchr/index.page' },
  ],
};

/** Item 11: RPL § 235-f notice for tenant hosts (text supplied by Legal). */
export const TENANT_HOST_235F_NOTICE =
  'Check your lease. NY law generally allows one additional occupant per tenant, and you must tell your landlord ' +
  "the occupant's name within 30 days of move-in or of the landlord's request.";

/** Item 12: criminal background checks are off for NYC listings until the § 8-107(5)(o) process exists. */
export const NYC_FAIR_CHANCE_PROCESS_IMPLEMENTED = false;
/**
 * Legal Addendum A3: no background-check requirement anywhere — the only check the app runs
 * is Plaid identity verification, which is not a background check. Flip only after an
 * FCRA-compliant CRA flow (and, for NYC, the Fair Chance process) exists.
 */
export const BACKGROUND_CHECK_REQUIREMENT_ENABLED = false;
export function backgroundCheckAllowed(listing: { city?: string | null; state?: string | null; borough?: string | null }): boolean {
  if (!BACKGROUND_CHECK_REQUIREMENT_ENABLED) return false;
  const city = (listing.city || '').toLowerCase();
  const nyc = ['new york', 'new york city', 'nyc', 'manhattan', 'brooklyn', 'queens', 'bronx', 'the bronx', 'staten island'].includes(city) || !!listing.borough;
  if (nyc && !NYC_FAIR_CHANCE_PROCESS_IMPLEMENTED) return false;
  return true;
}

/** Item 7: phrases that must be edited out of listing text before publishing. */
const DISCRIMINATORY_LISTING_PHRASES: RegExp[] = [
  /\bno\s+section\s*8\b/i, /\bno\s+vouchers?\b/i, /\bno\s+(kids|children|families)\b/i,
  /\b(professionals?|students?)\s+only\b/i, /\byoung\s+professionals?\b/i, /\bperfect\s+for\s+(young|a\s+young)\b/i,
  /\b(christian|muslim|jewish|catholic)\s+(household|home|only)\b/i, /\benglish\s+speakers?\b/i,
  /\bno\s+(immigrants|foreigners)\b/i,
  // Gender, gender identity and sexual orientation (Legal: listings and ads never publish "females only", "men only", "no trans" and the like).
  /\b(women|woman|men|man|females?|males?|girls?|guys?|boys?|ladies|lady|gentlemen|trans|transgender|cis|cisgender|straight|heterosexual)\s+(only|preferred)\b/i,
  /\bno\s+(trans|transgender|trans\s+people|cis|lgbtq?\+?|gay|gays|lesbians?|queer|homosexuals?|non[- ]?binary|men|women|males?|females?|guys|girls|boys)\b/i,
  /\b(prefer|preferably|looking\s+for|seeking|wanted)\s*:?\s+(a\s+|an\s+)?(female|male|woman|man|girl|guy|lady|gentleman|straight|cis)\b/i,
  /\btrans[- ]?(free|phobic)\b/i, /\bsame[- ]gender\s+(only|tenants?|roommates?)\b/i,
  /\b(gender|sex)\s*(preference|requirement|restriction)s?\b/i, /\b(sexual\s+orientation|gender\s+identity)\s+(preference|requirement|restriction)s?\b/i,
  /\bmature\s+(person|tenant)s?\b/i, /\bsingle\s+(person|occupant)\s+only\b/i, /\bno\s+couples\b/i,
  /\bmust\s+(be|have)\s+(employed|a\s+job|w-?2)\b/i, /\bable[- ]bodied\b/i,
];

export function findDiscriminatoryListingPhrases(text: string | null | undefined): string[] {
  if (!text) return [];
  const hits: string[] = [];
  for (const re of DISCRIMINATORY_LISTING_PHRASES) {
    const m = re.exec(text);
    if (m) hits.push(m[0]);
  }
  return hits;
}

/** Item 7 (display side): hide sentences that mention a protected characteristic in bios / ideal-roommate text shown to others. */
export function scrubForDisplay(text: string | null | undefined): string {
  if (!text) return '';
  return text.split(/(?<=[.!?\n])\s+/).filter((s) => !mentionsProtectedCharacteristic(s)).join(' ').trim();
}

/** Item 8: fields a host may see on a renter card for a non-exempt listing. */
export const HOST_VISIBLE_RENTER_FIELDS_NON_EXEMPT = [
  'id', 'first_initial', 'photos', 'budget_max', 'move_in_date', 'preferred_neighborhoods', 'sleep_schedule',
  'cleanliness', 'noise_tolerance', 'guest_policy', 'smoking', 'pets', 'work_hours', 'wfh_days', 'adult_verified',
] as const;

export function renterCardForHost<T extends Record<string, unknown>>(renter: T, listingExempt: boolean): Partial<T> & { adult_verified?: boolean } {
  const out: Record<string, unknown> = {};
  const hidden = new Set(['age', 'birthday', 'birthdate', 'gender', 'occupation', 'what_i_do', 'income', 'income_source', 'source_of_income', 'zodiac_sign', 'zodiacSign', 'household_gender_preference', 'culturalOpenness']);
  for (const [k, v] of Object.entries(renter)) {
    if (hidden.has(k)) continue;
    if (!listingExempt && !(HOST_VISIBLE_RENTER_FIELDS_NON_EXEMPT as readonly string[]).includes(k) && !['name', 'full_name', 'bio', 'profileData', 'lifestyle', 'preferences', 'compatibility', 'verification'].includes(k)) continue;
    out[k] = v;
  }
  // Item 2: replace age with an 18+ flag.
  const age = typeof renter.age === 'number' ? (renter.age as number) : undefined;
  out.adult_verified = age !== undefined ? age >= 18 : undefined;
  return out as Partial<T> & { adult_verified?: boolean };
}
