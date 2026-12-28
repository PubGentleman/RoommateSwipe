/**
 * Pi Phase 2 (Dec 25 2026, green-lit by Errol): live Pi Q&A + plain-English listing breakdowns.
 *
 * PURE module: no Deno, no network, no Supabase client. The Edge Functions (pi-live-qa, pi-listing-breakdown) wire it to
 * Supabase and to the ONE AI client (_shared/ai.ts -> xAI grok-4.3, store:false, ZDR header check). Vitest imports it directly.
 *
 * Guardrails enforced here, BEFORE every AI call:
 *   - hard Fair Housing blocklist: BLOCKED_AI_PROFILE_FIELDS (ai-neighborhood-info) + pronouns, race, religion, familial status,
 *     disability, income source / vouchers, names and contact details. Blocked keys are dropped from every structured input and
 *     only allowlisted logistics / lifestyle keys survive (PI_LIVE_ALLOWED_KEYS).
 *   - free text (questions, history, listing descriptions) is scrubbed: emails, phones, street addresses, URLs, social handles,
 *     labelled person fields, and every sentence that mentionsProtectedCharacteristic().
 *   - lease negotiation / money movement requests never reach the model (fixed safe reply).
 *   - kill switch (AI_KILL_ALL / feature flag AI_PI_CHAT_ENABLED, default OFF), 10 live calls per user per NY day (beta),
 *     and the global $3.00/day cap + ai_set_enabled switch (inside ai.ts -> aiBudget.ts, fail closed).
 *   - any stop returns a structured fallback (deterministic why-you-match style bullets + listing logistics table), never an error wall.
 *   - chat learning only when users.pi_chat_learning_opt_in === true.
 */
import { mentionsProtectedCharacteristic, FAIR_HOUSING_PROMPT_RULE } from './matching/fairHousing.ts';
import { scrubFreeText } from './matching/pi.ts';
import { PI_PROXIMITY_RULE, enforcePiProximity } from './piProximity.ts';
import { BLOCKED_AI_PROFILE_FIELDS } from '../ai-neighborhood-info/listingQuery.ts';
import { findForbiddenPromptField } from './ai.ts';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
export const PI_LIVE_QA_FEATURE = 'pi-live-qa';
export const PI_LISTING_BREAKDOWN_FEATURE = 'pi-listing-breakdown';
/** Beta: live AI calls per user per America/New_York day, across Q&A, chips and uncached breakdowns. */
export const PI_LIVE_BETA_DAILY_LIMIT = 10;
export const PI_LIVE_USAGE_FEATURE = 'pi_live_ai';
export const PAUSED_MESSAGE = "Pi live Q&A is paused for today — here's your instant breakdown";
export const MAX_QUESTION_CHARS = 600;
export const MAX_HISTORY_TURNS = 6;

export type PiLiveChip = 'refine_filters' | 'compare_saved' | 'write_intro';
export const PI_LIVE_CHIPS: ReadonlyArray<{ id: PiLiveChip; label: string; routesTo: string }> = [
  { id: 'refine_filters', label: 'Refine my filters', routesTo: 'pi-parse-preferences (structured filter diff)' },
  { id: 'compare_saved', label: 'Compare my saved rooms', routesTo: 'ai-assistant (saved listing logistics)' },
  { id: 'write_intro', label: 'Help me write an intro', routesTo: 'ai-assistant (allowlisted lifestyle prefs only)' },
];

/** Standing privacy rule + Brainstorm spec: never selected, never sent. */
export const PI_LIVE_BLOCKED_FIELDS: readonly string[] = [
  ...BLOCKED_AI_PROFILE_FIELDS,
  'pronoun', 'birthdate', 'birth_date', 'date_of_birth', 'zodiac', 'star_sign', 'job', 'job_title', 'profession', 'employer',
  'gender_preference', 'gender_self_description', 'household_gender_preference', 'gender_' + 'composition', 'preferred_tenant_gender',
  'gender_filter_opt_in', 'live_in_host_gender_opt_in', 'sex', 'sexual_orientation',
  'race', 'ethnicity', 'national_origin', 'nationality', 'religion', 'cultural_openness',
  'marital_status', 'familial_status', 'family_status', 'household_size', 'disability', 'has_service_animal',
  'income', 'source_of_income', 'voucher', 'section_8',
  'name', 'first_name', 'last_name', 'full_name', 'display_name', 'host_name', 'email', 'phone', 'phone_number',
  'address', 'street_address', 'unit_number', 'commute_address', 'work_location', 'instagram_handle',
  'bio', 'profile_note', 'ideal_roommate_text', 'ideal_renter_prefs',
  'user_id', 'host_id', 'host_profile_id', 'id',
];
const BLOCKED = new Set(PI_LIVE_BLOCKED_FIELDS.map((k) => k.toLowerCase()));

/** Logistics + lifestyle only. Anything not listed is dropped (allowlist, not denylist). */
export const PI_LIVE_ALLOWED_KEYS: readonly string[] = [
  // renter lifestyle / logistics
  'budget_min', 'budget_max', 'budget_no_limit', 'move_in_date', 'move_in_timeline', 'lease_duration', 'lease_flexible',
  'room_type', 'looking_for', 'preferred_neighborhoods', 'neighborhood', 'city', 'cleanliness', 'noise_tolerance',
  'sleep_schedule', 'pets', 'pets_okay', 'pet_type', 'smoking', 'drinking', 'guests', 'guest_policy', 'interests',
  'work_hours', 'wfh', 'wfh_days', 'home_during_day', 'preferred_trains', 'dealbreakers', 'desired_bedrooms',
  // listing logistics
  'title', 'rent', 'price', 'rooms_from_rent', 'bedrooms', 'bathrooms', 'sqft', 'property_type', 'listing_type',
  'available_date', 'rooms_next_available', 'lease_term', 'lease_terms_offered', 'deposit_mode', 'security_deposit',
  'pet_policy', 'home_pet_kinds', 'parking_type', 'amenities', 'host_lives_in', 'existing_roommates_count',
  'rooms_available', 'transit_score', 'transit_score_label', 'walk_score', 'walk_score_label', 'transit_lines',
  'state', 'zip_code', 'description',
];
const ALLOWED = new Set(PI_LIVE_ALLOWED_KEYS);

/** Columns the functions may select. No address / unit / host name / gender columns. */
export const PI_LIVE_LISTING_COLUMNS =
  'id, title, description, rent, price, rooms_from_rent, bedrooms, bathrooms, sqft, city, state, zip_code, neighborhood, room_type, ' +
  'listing_type, property_type, amenities, available_date, rooms_next_available, lease_term, lease_terms_offered, deposit_mode, ' +
  'security_deposit, pet_policy, home_pet_kinds, parking_type, host_lives_in, existing_roommates_count, rooms_available, ' +
  'transit_score, transit_score_label, walk_score, walk_score_label, transit_info, updated_at, is_active, is_paused, is_rented, auto_hidden';
export const PI_LIVE_PROFILE_COLUMNS =
  'budget_min, budget_max, budget_no_limit, move_in_date, lease_duration, lease_flexible, room_type, looking_for, preferred_neighborhoods, ' +
  'cleanliness, noise_tolerance, sleep_schedule, pets, pets_okay, pet_type, smoking, drinking, guests, guest_policy, interests, ' +
  'work_hours, wfh, wfh_days, home_during_day, preferred_trains, dealbreakers, desired_bedrooms';

// ---------------------------------------------------------------------------
// Scrubbing
// ---------------------------------------------------------------------------
const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const PHONE_RE = /(?:\+?\d{1,2}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g;
const STREET_RE = /\b\d{1,6}[a-z]?\s+(?:[A-Za-z0-9.'-]+\s+){0,4}(?:St|Street|Ave|Avenue|Blvd|Boulevard|Dr|Drive|Rd|Road|Ln|Lane|Ct|Court|Way|Pl|Place|Pkwy|Parkway|Cir|Circle|Ter|Terrace|Sq(?!\s*(?:ft|foot|feet)\b)|Square(?!\s*(?:ft|foot|feet)\b))\b\.?(?:\s*(?:#|apt\.?|unit|fl\.?)\s*[A-Za-z0-9-]+)?/gi;
const URL_RE = /\b(?:https?:\/\/|www\.)\S+/gi;
const HANDLE_RE = /(^|\s)@[A-Za-z0-9_.]{2,30}\b/g;
const SSN_RE = /\b\d{3}-\d{2}-\d{4}\b/g;
const LABEL_WORDS = [
  'age', 'gender', 'pronouns', 'pronoun', 'birthday', 'birth date', 'date of birth', 'dob', 'zodiac', 'zodiac sign', 'star sign',
  'occupation', 'job', 'profession', 'employer', 'what i do', 'race', 'ethnicity', 'religion', 'nationality', 'national origin',
  'disability', 'marital status', 'familial status', 'income', 'source of income', 'name', 'my name', 'email', 'phone', 'address',
];
const LABEL_RE = new RegExp(
  '(?:^|[\\n|;,(.!?])\\s*(?:[-*•]\\s*)?(?:' + LABEL_WORDS.map((l) => l.replace(/ /g, '[ _]')).join('|') + ')\\s*[:=]\\s*[^\\n|;,)]*',
  'gi',
);
const PRONOUN_DECL_RE = /\b(?:(?:my|their)\s+pronouns\s+(?:are\s+)?)?\(?(?:she|he|they)\/(?:her|him|them)(?:\/(?:hers|his|theirs))?\)?\b/gi;

/** Remove obvious PII and labelled person fields from free text (does not drop sentences). */
export function stripPii(text: string | null | undefined): string {
  if (!text) return '';
  return String(text)
    .replace(EMAIL_RE, '[removed]')
    .replace(URL_RE, '[removed]')
    .replace(SSN_RE, '[removed]')
    .replace(STREET_RE, '[removed]')
    .replace(PHONE_RE, '[removed]')
    .replace(HANDLE_RE, '$1[removed]')
    .replace(PRONOUN_DECL_RE, '[removed]')
    .replace(LABEL_RE, ' ');
}

/** Age-coded marketing phrases the shared protected-term list does not catch (e.g. "young professionals", "perfect for students"). */
const AGE_CODED_RE = /\b(young|youthful|mature|professionals? only|students? only|perfect for (?:students|professionals)|ideal for (?:students|professionals)|no (?:students|kids))\b/i;

/**
 * Full scrub for any free text that will reach the model: PII removal, then drop every sentence that mentions a protected
 * characteristic (scrubFreeText), then a final mentionsProtectedCharacteristic check.
 */
export function scrubForPi(text: string | null | undefined, max = MAX_QUESTION_CHARS): string {
  const noPii = stripPii(text).replace(/\[removed\]/g, ' ');
  const scrubbed = scrubFreeText(noPii, max) ?? '';
  const kept = scrubbed
    .split(/(?<=[.!?\n])\s+/)
    .filter((s) => s.trim() && !mentionsProtectedCharacteristic(s) && !AGE_CODED_RE.test(s))
    .map((s) => s.replace(/\b(?:please\s+)?(?:contact|email|call|text|reach)(?:\s+me|\s+us)?\s+(?:at|on|via)?\s*(?=[.,;!?]|$)/gi, '').trim())
    .filter((s) => /[a-z0-9]/i.test(s.replace(/\b(located|at|in|near)\b/gi, '')))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  return kept.slice(0, max);
}

function cleanScalar(v: unknown, max = 200): unknown {
  if (typeof v === 'string') {
    const s = stripPii(v).replace(/\[removed\]/g, '').trim();
    if (!s || mentionsProtectedCharacteristic(s)) return undefined;
    return s.slice(0, max);
  }
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v === 'boolean') return v;
  return undefined;
}

/** Keep only allowlisted logistics / lifestyle keys; blocked keys are always dropped; string values are scrubbed. */
export function sanitizeStructured(input: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    const lk = k.toLowerCase();
    if (BLOCKED.has(lk) || !ALLOWED.has(lk)) continue;
    if (v === null || v === undefined || v === '') continue;
    if (Array.isArray(v)) {
      const arr = v.map((x) => cleanScalar(x, 80)).filter((x) => x !== undefined).slice(0, 12);
      if (arr.length) out[lk] = arr;
      continue;
    }
    if (lk === 'description') {
      const d = scrubForPi(stripPii(String(v)).replace(/\[removed\]/g, ' '), 700);
      if (d) out[lk] = d;
      continue;
    }
    const c = cleanScalar(v);
    if (c !== undefined) out[lk] = c;
  }
  return out;
}

/**
 * Pass 20: lifestyle boolean columns (profiles.smoking, pets, pets_okay, wfh, ...) default to FALSE in Postgres, so a
 * renter who skipped the optional lifestyle questions still has `false` stored. For write_intro that `false` is
 * indistinguishable from a default and was read by the model as an explicit "non-smoker" / "don't work from home".
 * Keep only `true` booleans (and non-empty strings / numbers / arrays); drop every `false`.
 */
export function introSafeProfile(profile: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const src = profile || {};
  for (const [k, v] of Object.entries(src)) {
    const lk = k.toLowerCase();
    if (lk === 'dealbreakers') continue; // only used as evidence below; never sent as an intro fact
    // Pass 21: profiles.smoking is BOOLEAN DEFAULT FALSE, so an explicit "No" answer and a skipped question are both
    // stored as false / 'no'. Only treat a negative smoking value as explicit when a no-smoking dealbreaker backs it.
    if (lk === 'smoking' && isNegativeSmoking(v)) {
      if (hasNoSmokingDealbreaker(src.dealbreakers)) out[k] = 'no';
      continue;
    }
    if (v === false) continue;
    if (typeof v === 'string' && INTRO_BOOLEAN_LIKE_KEYS.has(lk) && DEFAULT_NEGATIVE_RE.test(v.trim())) continue;
    out[k] = v;
  }
  return out;
}
const INTRO_BOOLEAN_LIKE_KEYS = new Set(['smoking', 'pets', 'pets_okay', 'wfh', 'home_during_day', 'lease_flexible', 'budget_no_limit']);
const DEFAULT_NEGATIVE_RE = /^(false|no|none|0|non[_ -]?smoker|never)$/i;

/** false, 'no', 'none', 'non_smoker', 'never', 'false', '0' (the DB default / negative answers). */
export function isNegativeSmoking(v: unknown): boolean {
  if (v === false) return true;
  return typeof v === 'string' && DEFAULT_NEGATIVE_RE.test(v.trim());
}

/** A renter explicitly said no smoking via dealbreakers ("No smoking", "smokes_inside", "no_smokers"). */
export function hasNoSmokingDealbreaker(dealbreakers: unknown): boolean {
  if (!Array.isArray(dealbreakers)) return false;
  return dealbreakers.some((d) => typeof d === 'string' && /(no[_ -]?smok|smok\w*[_ -]?inside|non[_ -]?smok|smoke[_ -]?free)/i.test(d));
}

/**
 * Pass 21: the "Help me write an intro" shortcut and the "Draft intro note" rail prompt only PREFILL the composer
 * (Pass 19), so pressing Send asks pi-live-qa with no chip. Treat those intro requests like chip write_intro.
 */
export function isIntroRequest(chip: PiLiveChip | null | undefined, question: string | null | undefined): boolean {
  if (chip === 'write_intro') return true;
  if (chip) return false;
  const q = String(question || '').toLowerCase();
  return /\b(write|draft|help me write)\b[^.?!]{0,40}\b(intro|introduction|opener)\b/.test(q);
}

const NON_SMOKER_CLAIM_RE = /\b(non[- ]?smoker|do(?:es)?n[o']?t smoke|do not smoke|smoke[- ]free|no smoking|never smoke)\b/i;

/**
 * Pass 21: last line of defence for intro drafts. If the renter has no explicit smoking preference in the intro
 * profile, drop sentences that call them a non-smoker / smoke-free.
 */
export function stripUnstatedSmokingClaim(answer: string | null | undefined, introProfile: Record<string, unknown>): string | null {
  if (!answer) return answer ?? null;
  if (introProfile && introProfile.smoking !== undefined) return answer;
  const parts = answer.split(/(?<=[.!?])\s+/);
  const kept = parts.filter((sentence) => !NON_SMOKER_CLAIM_RE.test(sentence));
  const out = kept.join(' ').trim();
  if (out) return out;
  // Single-sentence fallback: strip the unstated smoking phrase instead of returning the hallucination verbatim.
  const scrubbed = answer
    .replace(/\b(?:i am |i'm |you are |you're )?(?:a )?(?:non[- ]?smoker|smoke[- ]free)(?:\s+and\s+|,\s*)?/gi, (m) => {
      const prefix = m.match(/^(i am |i'm |you are |you're )/i)?.[1] || '';
      return prefix;
    })
    .replace(/\b(?:and\s+)?(?:do(?:es)?n[o']?t smoke|do not smoke|never smoke|no smoking)(?:,\s*|\s+and\s+)?/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.,!?])/g, '$1')
    .trim();
  return scrubbed || null;
}

/** True if a structured object still carries a blocked key at any depth (used by tests and as a last check before sending). */
export function containsBlockedField(value: unknown, depth = 0): string | null {
  if (!value || typeof value !== 'object' || depth > 6) return null;
  if (Array.isArray(value)) {
    for (const v of value) { const hit = containsBlockedField(v, depth + 1); if (hit) return hit; }
    return null;
  }
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (BLOCKED.has(k.toLowerCase())) return k;
    const hit = containsBlockedField(v, depth + 1);
    if (hit) return hit;
  }
  return null;
}

/** Transit lines from listings.transit_info, tolerant of shapes ({ lines: [...] } | [...] | string). */
export function transitLines(info: unknown): string[] {
  let v: any = info;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return v.split(/[,/]/).map((s: string) => s.trim()).filter(Boolean).slice(0, 8); } }
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'string' ? x : x?.line ?? x?.name ?? '')).filter(Boolean).slice(0, 8);
  if (v && typeof v === 'object') {
    const lines = v.lines ?? v.subway_lines ?? v.nearby_subway_lines ?? v.trains;
    if (Array.isArray(lines)) return lines.map((x: any) => (typeof x === 'string' ? x : x?.line ?? x?.name ?? '')).filter(Boolean).slice(0, 8);
  }
  return [];
}

/** Listing row -> logistics-only facts (allowlisted, scrubbed, transit lines flattened). Never includes address or host identity. */
export function listingLogistics(row: Record<string, unknown> | null | undefined): Record<string, unknown> {
  if (!row) return {};
  const lines = transitLines(row.transit_info);
  const base = sanitizeStructured({ ...row, ...(lines.length ? { transit_lines: lines } : {}) });
  if (base.rent === undefined && typeof row.rooms_from_rent === 'number') base.rent = row.rooms_from_rent;
  return base;
}

export function listingIsVisible(row: Record<string, unknown> | null | undefined): boolean {
  if (!row) return false;
  return row.is_active !== false && row.is_paused !== true && row.is_rented !== true && row.auto_hidden !== true;
}

// ---------------------------------------------------------------------------
// Lease / money guard
// ---------------------------------------------------------------------------
const MONEY_RE = /\b(negotiat\w*|lower the rent|reduce the rent|haggle|counter[- ]?offer|pay (?:the |my |your )?(?:rent|deposit|fee)|send (?:money|payment|a deposit)|wire|zelle|venmo|cash ?app|paypal|credit card|bank account|routing number|sign (?:the |my )?lease for me|escrow)\b/i;
export function asksForMoneyOrNegotiation(text: string | null | undefined): boolean {
  return !!text && MONEY_RE.test(text);
}
export const MONEY_SAFE_REPLY =
  "I can't negotiate leases or handle payments. Agree on rent, deposits and lease terms directly with the host, and only pay through a method you trust after you've seen the place and signed a written lease.";

// ---------------------------------------------------------------------------
// Deterministic logistics (fallback + cache base)
// ---------------------------------------------------------------------------
export type LogisticsRow = { label: string; value: string };
const money = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? '$' + Math.round(n).toLocaleString('en-US') : null);
const yesNo = (v: unknown) => (v === true ? 'Yes' : v === false ? 'No' : null);
const list = (v: unknown) => (Array.isArray(v) && v.length ? v.map(String).join(', ') : null);
const pretty = (v: unknown) => (typeof v === 'string' ? v.replace(/_/g, ' ') : v == null ? null : String(v));
const ISO_DATE_RE = /\b(\d{4})-(\d{2})-(\d{2})(?:T[0-9:.+-]+Z?)?\b/g;
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function formatHumanDate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return s || null;
  const yr = Number(m[1]), mo = Number(m[2]), day = Number(m[3]);
  if (mo < 1 || mo > 12 || day < 1 || day > 31) return s;
  return `${MONTHS_SHORT[mo - 1]} ${day}, ${yr}`;
}
export function formatIsoDatesInText(text: string): string {
  return text.replace(ISO_DATE_RE, (full) => formatHumanDate(full) ?? full);
}
export function formatHumanRoomType(roomType: unknown, listingType?: unknown): string | null {
  const rt = String(roomType ?? '').toLowerCase().trim();
  const lt = String(listingType ?? '').toLowerCase().trim();
  const combined = `${rt} ${lt}`.trim();
  if (!combined) return null;
  if (/entire|whole/.test(rt) || (/entire|whole/.test(lt) && !/room/.test(rt))) return 'Entire apartment';
  if (/shared/.test(rt)) return 'Shared room';
  if (/private/.test(rt)) return 'Private room';
  if (/studio/.test(combined)) return 'Studio';
  if (/room/.test(rt)) return 'Private room';
  const cleaned = pretty(roomType ?? listingType);
  if (!cleaned) return null;
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}
export function formatRentText(raw: string): string {
  const trimmed = raw.trim();
  if (/^\d{3,6}(?:\.\d{1,2})?$/.test(trimmed)) {
    const n = Number(trimmed);
    return Number.isFinite(n) ? `$${Math.round(n).toLocaleString('en-US')}/mo` : trimmed;
  }
  return trimmed.replace(/\bRENT\s+(\d{3,6})\b/gi, (_m, n) => `$${Number(n).toLocaleString('en-US')}/mo`);
}

export function listingLogisticsTable(l: Record<string, unknown>): LogisticsRow[] {
  const rows: Array<[string, string | null]> = [
    ['Rent', money(l.rent) ? money(l.rent) + '/mo' : null],
    ['Room type', formatHumanRoomType(l.room_type, l.listing_type)],
    ['Bedrooms / bathrooms', l.bedrooms != null || l.bathrooms != null ? `${l.bedrooms ?? '?'} bd / ${l.bathrooms ?? '?'} ba` : null],
    ['Neighborhood', [l.neighborhood, l.city].filter(Boolean).join(', ') || null],
    ['Transit', [list(l.transit_lines) ? 'Lines: ' + list(l.transit_lines) : null, l.transit_score != null ? `Transit Score ${l.transit_score}` : null, l.walk_score != null ? `Walk Score ${l.walk_score}` : null].filter(Boolean).join(' · ') || null],
    ['Available', formatHumanDate(l.available_date) ?? formatHumanDate(l.rooms_next_available)],
    ['Lease terms', list(l.lease_terms_offered) ?? pretty(l.lease_term)],
    ['Deposit', [pretty(l.deposit_mode), money(l.security_deposit)].filter(Boolean).join(' · ') || null],
    ['Pet policy', pretty(l.pet_policy)],
    ['Host lives here', yesNo(l.host_lives_in)],
    ['Amenities', list(l.amenities)],
  ];
  return rows.filter((r): r is [string, string] => !!r[1]).map(([label, value]) => ({ label, value }));
}

export type RenterBudget = { budget_min?: number | null; budget_max?: number | null; budget_no_limit?: boolean | null };

/** Deterministic "why this fits" bullets from logistics only (the whyYouMatch-style fallback). */
export function logisticsFitBullets(l: Record<string, unknown>, p: Record<string, unknown> | null | undefined): string[] {
  const out: string[] = [];
  const rent = typeof l.rent === 'number' ? l.rent : null;
  const max = typeof p?.budget_max === 'number' ? (p!.budget_max as number) : null;
  if (rent != null && p?.budget_no_limit === true) out.push(`Listed at ${money(rent)}/mo; your budget is set to no limit`);
  else if (rent != null && max != null) out.push(rent <= max ? `${money(rent)}/mo is within your ${money(max)} budget` : `${money(rent)}/mo is ${money(rent - max)} over your ${money(max)} budget`);
  const prefs = Array.isArray(p?.preferred_neighborhoods) ? (p!.preferred_neighborhoods as unknown[]).map((s) => String(s).toLowerCase()) : [];
  if (l.neighborhood && prefs.includes(String(l.neighborhood).toLowerCase())) out.push(`In ${l.neighborhood}, one of your preferred neighborhoods`);
  const lines = Array.isArray(l.transit_lines) ? (l.transit_lines as string[]) : [];
  const trains = Array.isArray(p?.preferred_trains) ? (p!.preferred_trains as unknown[]).map(String) : [];
  const shared = lines.filter((x) => trains.includes(x));
  if (shared.length) out.push(`Near your train ${shared.length > 1 ? 'lines' : 'line'} ${shared.join(', ')}`);
  if (l.available_date && p?.move_in_date) {
    const a = Date.parse(String(l.available_date)); const m = Date.parse(String(p!.move_in_date));
    if (Number.isFinite(a) && Number.isFinite(m)) out.push(a <= m + 14 * 86400000 ? 'Available around your move-in date' : 'Available later than your move-in date');
  }
  if (!out.length) out.push('Compare the rent, location, move-in date and house rules below with what you need');
  return out.slice(0, 3);
}

// ---------------------------------------------------------------------------
// Listing breakdown
// ---------------------------------------------------------------------------
export type ListingBreakdown = {
  summary: string;
  rent: string;
  roomType: string;
  neighborhoodLogistics: string;
  moveInAndLease: string;
  houseRules: string;
  hostQuestions: string[];
  logisticsTable: LogisticsRow[];
};

const DEFAULT_HOST_QUESTIONS = [
  'What is included in the rent (utilities, wifi, fees), and is there a deposit or broker fee?',
  'What are the lease length, move-in date, and house rules on guests, pets and quiet hours?',
];

/** Plain-English breakdown built only from listing logistics. Used as the base, the cache content and the fallback. */
export function deterministicBreakdown(l: Record<string, unknown>): ListingBreakdown {
  const table = listingLogisticsTable(l);
  const get = (label: string) => table.find((r) => r.label === label)?.value ?? 'Not listed';
  const rent = get('Rent');
  const roomType = get('Room type');
  const where = get('Neighborhood');
  const summaryBits = [
    rent !== 'Not listed' ? `${rent}` : null,
    roomType !== 'Not listed' ? roomType : null,
    where !== 'Not listed' ? `in ${where}` : null,
  ].filter(Boolean);
  return {
    summary: summaryBits.length ? `${String(l.title ? l.title + ': ' : '')}${summaryBits.join(', ')}.` : 'This listing has limited details; ask the host for the basics below.',
    rent: rent !== 'Not listed' ? `${rent}${l.deposit_mode || l.security_deposit ? ` (deposit: ${get('Deposit')})` : ''}` : 'Rent is not listed; ask the host.',
    roomType: roomType !== 'Not listed' ? `${roomType}${l.bedrooms != null ? `, ${l.bedrooms} bedroom${Number(l.bedrooms) === 1 ? '' : 's'}` : ''}` : 'Room type is not listed.',
    neighborhoodLogistics: [where !== 'Not listed' ? where : null, get('Transit') !== 'Not listed' ? get('Transit') : null].filter(Boolean).join('. ') || 'Neighborhood and transit details are not listed.',
    moveInAndLease: [get('Available') !== 'Not listed' ? `Available ${get('Available')}` : null, get('Lease terms') !== 'Not listed' ? `Lease: ${get('Lease terms')}` : null].filter(Boolean).join('. ') || 'Move-in date and lease terms are not listed; ask the host.',
    houseRules: [get('Pet policy') !== 'Not listed' ? `Pets: ${get('Pet policy')}` : null, l.host_lives_in === true ? 'The host lives in the home' : null, get('Amenities') !== 'Not listed' ? `Amenities: ${get('Amenities')}` : null].filter(Boolean).join('. ') || 'House rules are not listed; ask the host.',
    hostQuestions: [...DEFAULT_HOST_QUESTIONS],
    logisticsTable: table,
  };
}

export function breakdownCacheKey(listingId: string, updatedAt: string | null | undefined): string {
  return `${listingId}@${updatedAt ?? 'unknown'}`;
}

const BREAKDOWN_SYSTEM =
  'You are Pi, the Rhome housing assistant. Write a plain-English breakdown of ONE rental listing for a renter, using ONLY the listing facts given. ' +
  'Do not invent numbers, places, transit lines or rules. Do not discuss or describe any person (host, roommates or renter). ' +
  'Never negotiate rent or lease terms and never give payment instructions. Keep each field to one or two short sentences. ' +
  PI_PROXIMITY_RULE + ' ' +
  FAIR_HOUSING_PROMPT_RULE + ' ' +
  'Return ONLY JSON: {"summary": string, "rent": string, "roomType": string, "neighborhoodLogistics": string, "moveInAndLease": string, "houseRules": string, "hostQuestions": [string, string]}. ' +
  'hostQuestions are exactly 2 smart, practical questions the renter should ask the host.';

export function buildBreakdownPrompt(l: Record<string, unknown>): { system: string; user: string; payload: Record<string, unknown> } {
  const payload = listingLogistics(l);
  return { system: BREAKDOWN_SYSTEM, user: 'LISTING FACTS (logistics only):\n' + JSON.stringify(payload), payload };
}

function safeLine(v: unknown, fallback: string, max = 320): string {
  if (typeof v !== 'string') return fallback;
  const s = stripPii(v).replace(/\[removed\]/g, '').replace(/\s+/g, ' ').trim();
  if (!s || mentionsProtectedCharacteristic(s) || asksForMoneyOrNegotiation(s) && /\b(wire|zelle|venmo|cash ?app)\b/i.test(s)) return fallback;
  return s.slice(0, max);
}

/** Merge the model's breakdown onto the deterministic one; unsafe or missing fields keep the deterministic text. */
export function normalizeBreakdown(model: unknown, base: ListingBreakdown): ListingBreakdown {
  const m = (model && typeof model === 'object' ? model : {}) as Record<string, unknown>;
  const qs = Array.isArray(m.hostQuestions)
    ? m.hostQuestions.map((q) => safeLine(q, '', 200)).filter(Boolean).slice(0, 2)
    : [];
  const rawRoomType = safeLine(m.roomType, base.roomType);
  const cleanRoomType = /entire apartment sublet/i.test(rawRoomType)
    ? rawRoomType.replace(/entire apartment sublet/gi, 'Entire apartment')
    : rawRoomType.replace(/entire_apartment/gi, 'Entire apartment').replace(/private_room/gi, 'Private room').replace(/shared_room/gi, 'Shared room');
  return {
    summary: enforcePiProximity(formatIsoDatesInText(safeLine(m.summary, base.summary))),
    rent: formatRentText(safeLine(m.rent, base.rent)),
    roomType: cleanRoomType,
    neighborhoodLogistics: enforcePiProximity(safeLine(m.neighborhoodLogistics, base.neighborhoodLogistics)),
    moveInAndLease: formatIsoDatesInText(safeLine(m.moveInAndLease, base.moveInAndLease)),
    houseRules: safeLine(m.houseRules, base.houseRules),
    hostQuestions: qs.length === 2 ? qs : [...base.hostQuestions],
    logisticsTable: base.logisticsTable,
  };
}

// ---------------------------------------------------------------------------
// Q&A prompts
// ---------------------------------------------------------------------------
const QA_SYSTEM =
  'You are Pi, the Rhome assistant that helps renters find rooms, apartments and roommates in New York. Answer the renter\'s question in plain English, ' +
  'in at most 120 words, using only the logistics and lifestyle facts provided and general, widely known NYC housing knowledge. ' +
  'If you are not sure about a number (for example typical rents), say it is an estimate and suggest checking current listings. ' +
  'Never describe, guess or ask about any person\'s identity. Never negotiate leases, quote legal advice, or handle or recommend sending money. ' +
  FAIR_HOUSING_PROMPT_RULE + ' ' + PI_PROXIMITY_RULE;

export type QaChipContext = {
  chip?: PiLiveChip | null;
  savedListings?: Record<string, unknown>[];
};

export function buildQaPrompt(args: {
  question: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  profile?: Record<string, unknown> | null;
  listing?: Record<string, unknown> | null;
  chip?: PiLiveChip | null;
  savedListings?: Record<string, unknown>[];
}): { system: string; messages: Array<{ role: 'user' | 'assistant'; content: string }>; payload: Record<string, unknown>; question: string } {
  const sanitizedProfile = sanitizeStructured(args.profile ?? {});
  // Pass 20: write_intro never receives default-false lifestyle booleans as if they were answers.
  // Pass 21: prefilled intro requests sent without a chip get the same treatment.
  const introRequest = isIntroRequest(args.chip, args.question);
  // Always strip default-false lifestyle booleans (e.g. profiles.smoking = false) unless explicitly backed by dealbreakers,
  // so neither intro drafts nor freeform Q&A treat unanswered questions as "non-smoker" / "no".
  const profile = (introRequest || !args.chip) ? introSafeProfile({ ...sanitizedProfile, dealbreakers: (args.profile as any)?.dealbreakers }) : sanitizedProfile;
  const listing = args.listing ? listingLogistics(args.listing) : null;
  const saved = (args.savedListings ?? []).slice(0, 5).map((s, i) => ({ ref: `r${i + 1}`, ...listingLogistics(s) }));
  const question = scrubForPi(args.question);
  const ctx: string[] = [];
  if (Object.keys(profile).length) ctx.push('RENTER PREFERENCES (logistics and lifestyle only): ' + JSON.stringify(profile));
  if (listing && Object.keys(listing).length) ctx.push('LISTING (logistics only): ' + JSON.stringify(listing));
  if (saved.length) ctx.push('SAVED LISTINGS (logistics only): ' + JSON.stringify(saved));
  let task = 'QUESTION: ' + question;
  let system = QA_SYSTEM + ' Never invent or assume smoking, pets, drinking, or WFH status that is not explicitly present in RENTER PREFERENCES; a missing value means unanswered, not "no" or "non-smoker".';
  if (args.chip === 'refine_filters') {
    system += ' Suggest filter changes as JSON only: {"summary": string, "filterDiff": [{"filter": string, "from": string|null, "to": string, "reason": string}]}. ' +
      'Allowed filters: budget_min, budget_max, neighborhoods, move_in_date, room_type, bedrooms, pets, commute. Never apply changes; the renter decides.';
    task = 'TASK: Refine my filters. ' + (question ? 'Renter note: ' + question : '');
  } else if (args.chip === 'compare_saved') {
    task = 'TASK: Compare my saved rooms side by side on rent, room type, neighborhood and transit, move-in and lease terms. ' + (question ? 'Renter note: ' + question : '');
  } else if (introRequest) {
    system += ' Write a short, friendly intro message (max 80 words) the renter can send, based only on their lifestyle and logistics preferences. Do not include names or contact details.' +
      ' Use ONLY facts that are explicitly present and non-empty in RENTER PREFERENCES. Never invent or assume smoking, pets, drinking, cleanliness, schedule, guests or any other lifestyle trait that is not listed there; if a trait is missing, leave it out entirely. Do not describe the renter as a non-smoker, pet-free or similar unless that exact preference is listed.' +
      ' Never say the renter is a non-smoker, does not smoke, does not work from home, has no pets or any other negative lifestyle trait unless RENTER PREFERENCES explicitly states it. A missing or false lifestyle value means unanswered, not "no".';
    task = 'TASK: Help me write an intro. ' + (question ? 'Renter note: ' + question : '');
  }
  const history = (args.history ?? []).slice(-MAX_HISTORY_TURNS).map((h) => ({
    role: h.role === 'assistant' ? 'assistant' as const : 'user' as const,
    content: h.role === 'assistant' ? stripPii(h.content).slice(0, 800) : scrubForPi(h.content),
  })).filter((h) => h.content.trim());
  const messages = [...history, { role: 'user' as const, content: (ctx.length ? ctx.join('\n') + '\n\n' : '') + task }];
  const payload = { profile, ...(listing ? { listing } : {}), ...(saved.length ? { candidates: saved } : {}) };
  return { system, messages, payload, question };
}

/** Last line of defence: the exact strings about to be sent must not contain blocked labels or PII. */
export function outboundIsClean(system: string, messages: Array<{ content: string }>): boolean {
  if (findForbiddenPromptField({ system, messages: messages.map((m) => ({ role: 'user' as const, content: m.content })) })) return false;
  for (const t of [system, ...messages.map((m) => m.content)]) {
    if (/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(t)) return false;
    if (/(?:\+?\d{1,2}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/.test(t)) return false;
  }
  return !containsBlockedField(null);
}

export function cleanAnswer(text: string | null | undefined): string | null {
  if (!text) return null;
  const s = stripPii(text).replace(/\[removed\]/g, '').trim();
  if (!s) return null;
  if (mentionsProtectedCharacteristic(s)) return null;
  return s.slice(0, 1600);
}

// ---------------------------------------------------------------------------
// Filter diff (chip: refine_filters)
// ---------------------------------------------------------------------------
export type FilterDiffRow = { filter: string; from: string | null; to: string; reason: string };
const ALLOWED_FILTERS = new Set(['budget_min', 'budget_max', 'neighborhoods', 'move_in_date', 'room_type', 'bedrooms', 'pets', 'commute']);
export function normalizeFilterDiff(model: unknown): { summary: string; filterDiff: FilterDiffRow[] } {
  const m = (model && typeof model === 'object' ? model : {}) as Record<string, unknown>;
  const rows: FilterDiffRow[] = [];
  for (const r of Array.isArray(m.filterDiff) ? m.filterDiff : []) {
    if (!r || typeof r !== 'object') continue;
    const f = String((r as any).filter ?? '').toLowerCase();
    if (!ALLOWED_FILTERS.has(f)) continue;
    const to = safeLine((r as any).to, '', 80);
    if (!to) continue;
    rows.push({ filter: f, from: (r as any).from == null ? null : safeLine(String((r as any).from), '', 80) || null, to, reason: safeLine((r as any).reason, '', 160) });
  }
  return { summary: safeLine(m.summary, 'Here are filter ideas based on your preferences.', 300), filterDiff: rows.slice(0, 6) };
}

// ---------------------------------------------------------------------------
// Time: America/New_York day start
// ---------------------------------------------------------------------------
export function nyDayStartIso(now: Date = new Date()): string {
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const p = Object.fromEntries(fmt.formatToParts(now).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
  const offset = asUtc - Math.floor(now.getTime() / 1000) * 1000;
  const midnightAsUtc = Date.UTC(+p.year, +p.month - 1, +p.day, 0, 0, 0);
  return new Date(midnightAsUtc - offset).toISOString();
}

// ---------------------------------------------------------------------------
// Response shapes
// ---------------------------------------------------------------------------
export type PiLiveSource = 'ai' | 'cache' | 'fallback' | 'guardrail';
export type PiLiveFallbackReason =
  | 'disabled' | 'kill_switch' | 'budget_cap' | 'rate_limited' | 'not_configured' | 'provider_error' | 'guardrail' | 'nothing_to_answer' | 'usage_unavailable';

export type PiLiveResult = {
  ok: true;
  mode: 'qa' | 'listing_breakdown';
  chip: PiLiveChip | null;
  source: PiLiveSource;
  live: boolean;
  message: string | null;
  answer: string | null;
  breakdown: ListingBreakdown | null;
  logisticsTable: LogisticsRow[];
  whyYouMatch: string[];
  filterDiff?: FilterDiffRow[];
  listingId?: string | null;
  listingUpdatedAt?: string | null;
  fallbackReason?: PiLiveFallbackReason;
  remainingToday?: number;
  learningStored?: boolean;
};

export function fallbackReasonFor(failure: string | undefined): PiLiveFallbackReason {
  if (failure === 'budget_cap') return 'budget_cap';
  if (failure === 'kill_switch') return 'kill_switch';
  if (failure === 'feature_disabled') return 'disabled';
  if (failure === 'not_configured') return 'not_configured';
  if (failure === 'payload_rejected' || failure === 'vendor_gate') return 'guardrail';
  return 'provider_error';
}
