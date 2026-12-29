/**
 * Fair Housing, redaction, and output filter for Rhome Pi profiles.
 *
 * Enforces:
 * - Zero protected characteristics or close proxies in inputs or outputs.
 * - Drops common_occupation_interest, partnerStays, badges, verification, payment/boost fields.
 * - Never derives protected traits of people a user viewed, liked, or passed (lifestyle/logistics only).
 * - Output filter rejects any Grok summary mentioning protected traits or demographics of people/neighborhoods.
 */
import {
  isProtectedKey,
  mentionsProtectedCharacteristic,
  stripProtectedFields,
} from './matching/fairHousing.ts';
import { PI_PROFILE_SUMMARY_MAX_CHARS } from './piProfileConfig.ts';

/** Explicitly banned non-protected-table keys that must still be dropped from Pi profiles. */
export const PI_PROFILE_EXTRA_DROPPED_KEYS = new Set<string>([
  'common_occupation_interest',
  'partnerstays',
  'partner_stays',
  'badge',
  'badges',
  'identity_verified',
  'selfie_verified',
  'license_verified',
  'background_check_status',
  'subscription_tier',
  'plan',
  'plan_tier',
  'boost_active',
  'boost_expires_at',
  'is_boosted',
  'avatar_url',
  'photo_url',
  'photos',
  'bio',
  'about_me',
  'full_name',
  'first_name',
  'last_name',
  'email',
  'phone',
  'phone_number',
  'address',
  'street_address',
  'coordinates',
  'lat',
  'lng',
  'latitude',
  'longitude',
  'note',
  'message',
  'messages',
]);

/** ONLY lifestyle & logistics traits may be aggregated from viewed/liked/passed profiles. */
export const ALLOWED_VIEWED_USER_TRAITS = [
  'cleanliness',
  'sleep_schedule',
  'smoking',
  'pets_okay',
  'guests',
  'wfh',
  'noise_tolerance',
] as const;

export type AllowedViewedUserTrait = (typeof ALLOWED_VIEWED_USER_TRAITS)[number];

/** Broad housing-relevant place categories; excludes religious, medical, school, and workplace proxies. */
export const ALLOWED_PLACE_CATEGORIES = new Set<string>([
  'groceries',
  'parks',
  'transit',
  'subway',
  'gyms',
  'cafes',
  'dining',
  'laundry',
  'shopping',
  'nightlife',
]);

export const ALLOWED_TOP_LEVEL_DATA_KEYS = new Set<string>([
  'budget',
  'areas',
  'move_in',
  'room',
  'lifestyle',
  'must_have_amenities',
  'nice_to_have_amenities',
  'dealbreakers',
  'matchmaker',
  'activity',
]);

const CONTACT_PATTERNS: RegExp[] = [
  /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
  /(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g,
  /https?:\/\/\S+/gi,
  /@[a-z0-9_]{2,}/gi,
];

const EXTENDED_PROTECTED_AND_DEMOGRAPHIC_PATTERNS: Array<{ label: string; re: RegExp }> = [
  { label: 'pronouns', re: /\b(he\/him|she\/her|they\/them|his\/hers|himself|herself)\b/i },
  { label: 'occupation_proxy', re: /\b(doctor|physician|nurse|lawyer|attorney|engineer|banker|finance|tech worker|startup founder|teacher|professor|student|grad student|undergrad|medical resident|artist|actor|musician|bartender|waiter|chef|consultant|accountant|architect|therapist|psychologist|unemployed|retired|freelancer|entrepreneur)\b/i },
  { label: 'income_proxy', re: /\b(high[- ]income|low[- ]income|affluent|wealthy|working[- ]class|middle[- ]class|upper[- ]class|section ?8|voucher|subsidized|trust fund|six[- ]figure|salary|annual income)\b/i },
  { label: 'demographic_neighborhood', re: /\b(young professionals?|family[- ]friendly|families with kids|diverse (?:neighborhood|area|community|borough)|gentrif\w*|ethnic enclave|historic(?:ally)? (?:black|white|latino|hispanic|asian|jewish|italian|irish|polish|caribbean|immigrant)|predominantly (?:black|white|latino|hispanic|asian|jewish|muslim|christian|young|older|female|male)|senior community|college town|student neighborhood|queer[- ]friendly|lgbtq[- ]friendly|singles? neighborhood)\b/i },
  { label: 'religious_or_medical_venue', re: /\b(church|mosque|synagogue|temple|cathedral|parish|chabad|halal|kosher|hospital|clinic|dialysis|rehab|therapy center|wheelchair|ada accessible|service animal|emotional support animal|esa)\b/i },
  { label: 'relationship_or_family', re: /\b(boyfriend|girlfriend|husband|wife|spouse|fiance|fiancee|partner stays|married|single mom|single dad|divorced|expecting a baby|pregnant|toddler|infant|children|kids)\b/i },
  { label: 'zodiac_or_birthday', re: /\b(aries|taurus|gemini|cancer|leo|virgo|libra|scorpio|sagittarius|capricorn|aquarius|pisces|zodiac|horoscope|born in 19\d\d|born in 20\d\d|birthday)\b/i },
  { label: 'tenant_judgment', re: /\b(ideal tenant|great tenant|desirable tenant|reliable renter|high[- ]quality renter|credit score|creditworthy)\b/i },
];

export function isDroppedPiKey(key: string): boolean {
  const k = key.toLowerCase();
  return isProtectedKey(k) || PI_PROFILE_EXTRA_DROPPED_KEYS.has(k);
}

export function deepStripPiProfileFields<T>(value: T): T {
  const first = stripProtectedFields(value);
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
        if (isDroppedPiKey(k)) continue;
        out[k] = walk(val);
      }
      return out;
    }
    return v;
  };
  return walk(first) as T;
}

export function extractSafeViewedUserTraits(
  profile: Record<string, unknown> | null | undefined,
): Partial<Record<AllowedViewedUserTrait, string | boolean>> {
  if (!profile || typeof profile !== 'object') return {};
  const out: Partial<Record<AllowedViewedUserTrait, string | boolean>> = {};
  for (const key of ALLOWED_VIEWED_USER_TRAITS) {
    const val = profile[key];
    if (typeof val === 'boolean') {
      out[key] = val;
    } else if (typeof val === 'string' && val.trim().length > 0 && val.trim().length <= 40) {
      const clean = val.trim().toLowerCase();
      if (!containsProtectedOrDemographicText(clean)) {
        out[key] = clean;
      }
    }
  }
  return out;
}

export function containsProtectedOrDemographicText(text: string): boolean {
  const norm = text.normalize('NFKC');
  if (mentionsProtectedCharacteristic(norm)) return true;
  for (const { re } of EXTENDED_PROTECTED_AND_DEMOGRAPHIC_PATTERNS) {
    if (re.test(norm)) return true;
  }
  return false;
}

export function scrubFreeTextForPiProfile(raw: string, maxLen = 400): string {
  if (!raw || typeof raw !== 'string') return '';
  let text = raw.normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (!text) return '';

  for (const re of CONTACT_PATTERNS) {
    text = text.replace(re, ' ');
  }
  if (/[^\u0000-\u024F\u2000-\u206F]/.test(text)) {
    return '';
  }

  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const safe = sentences.filter((s) => !containsProtectedOrDemographicText(s));
  return safe.join(' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

export function sanitizeClientEventPayload(
  type: string,
  rawPayload: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  if (!rawPayload || typeof rawPayload !== 'object') return {};
  const stripped = deepStripPiProfileFields(rawPayload) as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  const safeStr = (v: unknown, max = 80): string | undefined => {
    if (typeof v !== 'string') return undefined;
    const cleaned = scrubFreeTextForPiProfile(v, max);
    return cleaned || undefined;
  };
  const safeNum = (v: unknown, min: number, max: number): number | undefined => {
    const n = typeof v === 'number' ? v : Number(v);
    if (!Number.isFinite(n) || n < min || n > max) return undefined;
    return Math.round(n);
  };
  const safeStrArray = (v: unknown, maxItems = 12, maxItemLen = 40): string[] | undefined => {
    if (!Array.isArray(v)) return undefined;
    const items = v
      .map((x) => safeStr(x, maxItemLen))
      .filter((x): x is string => Boolean(x))
      .slice(0, maxItems);
    return items.length ? items : undefined;
  };

  switch (type) {
    case 'search': {
      const q = safeStr(stripped.query, 120);
      const city = safeStr(stripped.city, 60);
      const neighborhood = safeStr(stripped.neighborhood, 60);
      const borough = safeStr(stripped.borough, 40);
      if (q) out.query = q;
      if (city) out.city = city;
      if (neighborhood) out.neighborhood = neighborhood;
      if (borough) out.borough = borough;
      return Object.keys(out).length ? out : null;
    }
    case 'filter': {
      const priceMin = safeNum(stripped.price_min ?? stripped.priceMin, 0, 50000);
      const priceMax = safeNum(stripped.price_max ?? stripped.priceMax, 0, 50000);
      const bedrooms = safeNum(stripped.bedrooms, 0, 10);
      const bathrooms = safeNum(stripped.bathrooms, 0, 10);
      const city = safeStr(stripped.city, 60);
      const neighborhood = safeStr(stripped.neighborhood, 60);
      const roomType = safeStr(stripped.room_type ?? stripped.roomType, 40);
      const moveIn = safeStr(stripped.move_in ?? stripped.moveIn, 32);
      const amenities = safeStrArray(stripped.amenities);
      const trains = safeStrArray(stripped.trains, 10, 10);
      if (priceMin !== undefined) out.price_min = priceMin;
      if (priceMax !== undefined) out.price_max = priceMax;
      if (bedrooms !== undefined) out.bedrooms = bedrooms;
      if (bathrooms !== undefined) out.bathrooms = bathrooms;
      if (city) out.city = city;
      if (neighborhood) out.neighborhood = neighborhood;
      if (roomType) out.room_type = roomType;
      if (moveIn) out.move_in = moveIn;
      if (amenities) out.amenities = amenities;
      if (trains) out.trains = trains;
      if (typeof stripped.pets_allowed === 'boolean') out.pets_allowed = stripped.pets_allowed;
      if (typeof stripped.no_fee === 'boolean') out.no_fee = stripped.no_fee;
      return Object.keys(out).length ? out : null;
    }
    case 'area_browse':
    case 'map_browse': {
      const city = safeStr(stripped.city, 60);
      const borough = safeStr(stripped.borough, 40);
      const neighborhood = safeStr(stripped.neighborhood, 60);
      const neighborhoods = safeStrArray(stripped.neighborhoods, 8, 60);
      if (city) out.city = city;
      if (borough) out.borough = borough;
      if (neighborhood) out.neighborhood = neighborhood;
      if (neighborhoods) out.neighborhoods = neighborhoods;
      return Object.keys(out).length ? out : null;
    }
    case 'map_place': {
      const rawCat = typeof stripped.category === 'string' ? stripped.category.trim().toLowerCase() : '';
      if (!ALLOWED_PLACE_CATEGORIES.has(rawCat)) return null;
      out.category = rawCat;
      const neighborhood = safeStr(stripped.neighborhood, 60);
      const borough = safeStr(stripped.borough, 40);
      if (neighborhood) out.neighborhood = neighborhood;
      if (borough) out.borough = borough;
      return out;
    }
    case 'pi_chat': {
      const text = safeStr(stripped.text, 400);
      return text ? { text } : null;
    }
    case 'matchmaker_answer': {
      const key = typeof stripped.key === 'string' ? stripped.key.trim() : '';
      if (!key || isDroppedPiKey(key)) return null;
      const val = safeStr(stripped.value, 60);
      return val ? { key, value: val } : null;
    }
    default:
      return null;
  }
}

export interface SummaryOutputCheck {
  ok: boolean;
  reasons: string[];
}

export function checkPiProfileSummaryOutput(summary: string): SummaryOutputCheck {
  const reasons: string[] = [];
  if (typeof summary !== 'string' || !summary.trim()) {
    return { ok: false, reasons: ['empty_summary'] };
  }
  const clean = summary.normalize('NFKC').trim();
  if (clean.length > PI_PROFILE_SUMMARY_MAX_CHARS) {
    reasons.push('exceeds_max_length');
  }
  if (/[\r\n]/.test(clean)) {
    reasons.push('contains_newline');
  }
  for (const re of CONTACT_PATTERNS) {
    re.lastIndex = 0;
    if (re.test(clean)) {
      reasons.push('contains_contact_info');
      break;
    }
  }
  if (mentionsProtectedCharacteristic(clean)) {
    reasons.push('mentions_protected_characteristic');
  }
  for (const { label, re } of EXTENDED_PROTECTED_AND_DEMOGRAPHIC_PATTERNS) {
    if (re.test(clean)) {
      reasons.push('forbidden_pattern:' + label);
    }
  }
  return { ok: reasons.length === 0, reasons };
}
