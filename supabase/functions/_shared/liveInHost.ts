/**
 * Live-in host matching (Errol, Dec 14-15 2026: "yes" to all three, plus the AI-learning add-on at 12:14 AM Dec 15).
 *
 *  1. "What are you looking for?" for a host the first time they open renter mode: a whole apartment, or a room with roommates.
 *  2. "About you" in the listing flow when the host answers "Yes, I live here": the SAME lifestyle questions renters answer, saved to
 *     the host's own profile (the same columns), so a later roommate profile already has them.
 *  3. "You & the host" score on a live-in listing (and "You & them" on each interested renter for the host), computed with the
 *     roommate compatibility algorithm in ./matching (scoreMatch) and nothing else: no forked scoring.
 *  4. Learning: a live-in host's responses to interested renters, and a renter's clearly-lifestyle reactions to a live-in household,
 *     become ordinary match_learning_signals rows (same table, same learnPreferenceModel). Only household categories are stored, so
 *     the apartment-fit side (location, budget, move-in, trains, commute) is never counted twice.
 *
 * Pure helpers shared by the app and the livein-host-score Edge Function. Relative .ts imports only (Deno and the app both load it).
 * Rollout switch: LIVE_IN_HOST_MATCHING_ENABLED in ./featureFlags.ts (default false).
 */
import {
  scoreMatch, featureVector, whyYouMatch, CATEGORY_LABELS,
  genderPreferenceAllows, normalizeGenderPreference, normalizeSelfGender,
  type MatchProfile, type MatchResult, type WeightMultipliers, type Category, type SignalType,
} from './matching/index.ts';

/* ------------------------------------------------------------------ 1. "What are you looking for?" ------------------------ */

export type HostRenterSearch = 'whole_apartment' | 'with_roommates';

export const HOST_RENTER_SEARCH_CHOICES: ReadonlyArray<{ key: HostRenterSearch; label: string; desc: string }> = [
  { key: 'whole_apartment', label: 'A whole apartment', desc: 'Set your budget, neighborhoods and move-in date. Explore and Pi show you whole apartments.' },
  { key: 'with_roommates', label: 'A room with roommates', desc: 'Get a roommate profile you can switch on, so other renters can match with you.' },
];

export function normalizeHostRenterSearch(v: unknown): HostRenterSearch | null {
  return v === 'whole_apartment' || v === 'with_roommates' ? v : null;
}

/**
 * The renter search fields a choice writes: the SAME values a renter's own "What are you looking for?" writes
 * (utils/wholeApartment.ts searchTypeUpdate: 'entire_apartment' + listing pref 'entire_apartment', or 'with_roommates' + 'room'),
 * so Explore, the apartment fit and Pi apartment picks treat the host exactly like any renter with that search.
 */
export function hostRenterSearchProfileUpdates(choice: HostRenterSearch): { apartment_search_type: 'entire_apartment' | 'with_roommates'; listing_type_preference: 'entire_apartment' | 'room' } {
  return choice === 'whole_apartment'
    ? { apartment_search_type: 'entire_apartment', listing_type_preference: 'entire_apartment' }
    : { apartment_search_type: 'with_roommates', listing_type_preference: 'room' };
}

/** Ask once: a host (not agent/company) in renter mode whose answer is still empty. */
export function shouldAskHostRenterSearch(
  u: { role?: string | null; hostType?: string | null; host_type?: string | null; activeMode?: string | null } | null | undefined,
  stored: unknown,
  enabled: boolean,
): boolean {
  if (!enabled || !u || u.role !== 'host') return false;
  const ht = u.hostType ?? u.host_type ?? 'individual';
  if (ht === 'agent' || ht === 'company') return false;
  if (u.activeMode !== 'renter') return false;
  return normalizeHostRenterSearch(stored) === null;
}

/** The roommate-profile switch is offered only to hosts looking for a room with roommates (or who have not answered yet). */
export function roommateSwitchAllowedForSearch(choice: unknown): boolean {
  return normalizeHostRenterSearch(choice) !== 'whole_apartment';
}

export type WholeApartmentPrefs = { budgetMax: number; neighborhoods: string[]; moveInDate: string };

/** Validation for the whole-apartment step. Returns an error message, or null when it can be saved. */
export function validateWholeApartmentPrefs(p: { budgetMax?: string | number | null; neighborhoods?: string[] | null; moveInDate?: string | null }, today: Date = new Date()): string | null {
  const b = Number(String(p.budgetMax ?? '').replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(b) || b < 300) return 'Enter your monthly budget (at least $300).';
  if (b > 50000) return 'That budget looks too high. Enter a monthly amount.';
  if (!p.neighborhoods || p.neighborhoods.length === 0) return 'Pick at least one neighborhood.';
  const d = String(p.moveInDate ?? '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (!m) return 'Enter your move-in date as YYYY-MM-DD.';
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (isNaN(dt.getTime()) || dt.getUTCMonth() !== Number(m[2]) - 1) return 'Enter a real move-in date.';
  const t0 = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  if (dt.getTime() < t0) return 'Pick a move-in date from today on.';
  return null;
}

export function wholeApartmentProfileUpdates(p: WholeApartmentPrefs): Record<string, unknown> {
  return {
    budget_max: Math.round(p.budgetMax),
    preferred_neighborhoods: [...new Set(p.neighborhoods.map((n) => n.trim()).filter(Boolean))],
    move_in_date: p.moveInDate,
    ...hostRenterSearchProfileUpdates('whole_apartment'),
  };
}

/* ------------------------------------------------------------------ 2. "About you" for live-in hosts --------------------- */

/**
 * The renter matching questions, with the exact values renters store (see matching/profile.ts normalizers).
 * Budget, neighborhoods and move-in are NOT asked: the listing covers them.
 */
export const ABOUT_YOU_QUESTIONS = {
  sleep_schedule: { label: 'Sleep schedule', options: [
    { value: 'early_bird', label: 'Early bird' }, { value: 'flexible', label: 'Flexible' },
    { value: 'night_owl', label: 'Night owl' }, { value: 'irregular', label: 'Shift work / irregular' },
  ] },
  cleanliness: { label: 'How tidy are you?', options: [
    { value: 1, label: 'Relaxed' }, { value: 3, label: 'Moderately tidy' }, { value: 5, label: 'Very tidy' },
  ] },
  noise_tolerance: { label: 'Noise at home', options: [
    { value: 1, label: 'I like it quiet' }, { value: 3, label: 'Normal' }, { value: 5, label: 'Lively is fine' },
  ] },
  guest_policy: { label: 'Guests', options: [
    { value: 'prefer_no_guests', label: 'Prefer no guests' }, { value: 'rarely', label: 'Rarely' },
    { value: 'occasionally', label: 'Occasionally' }, { value: 'frequently', label: 'Often' },
  ] },
  smoking: { label: 'Smoking', options: [
    { value: 'no', label: "I don't smoke" }, { value: 'only_outside', label: 'Only outside' }, { value: 'yes', label: 'I smoke' },
  ] },
  drinking: { label: 'Drinking', options: [
    { value: 'none', label: "I don't drink" }, { value: 'social', label: 'Socially' }, { value: 'heavy', label: 'Often' },
  ] },
  has_pets: { label: 'Do you have pets?', options: [
    { value: true, label: 'Yes' }, { value: false, label: 'No' },
  ] },
  pets_okay: { label: 'Okay living with pets?', options: [
    { value: 'yes', label: 'Yes' }, { value: 'depends', label: 'Depends' }, { value: 'no', label: 'No' },
  ] },
  wfh_days: { label: 'Days you work from home', options: [
    { value: 0, label: '0' }, { value: 1, label: '1-2' }, { value: 3, label: '3-4' }, { value: 5, label: '5+' },
  ] },
} as const;

export type AboutYouKey = keyof typeof ABOUT_YOU_QUESTIONS;
export const ABOUT_YOU_KEYS = Object.keys(ABOUT_YOU_QUESTIONS) as AboutYouKey[];

/** Canonical dealbreaker ids (matching/profile.ts DEALBREAKER_ALIASES accepts these as-is). */
export const ABOUT_YOU_DEALBREAKERS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'no_smoking_indoors', label: 'Smoking indoors' },
  { value: 'no_pets', label: 'Pets' },
  { value: 'no_overnight_guests', label: 'Overnight guests' },
  { value: 'no_heavy_drinking', label: 'Heavy drinking' },
  { value: 'no_loud_music', label: 'Loud music' },
  { value: 'no_drugs', label: 'Drugs at home' },
];

/** Optional roommate preference: the same values and options as the renter questionnaire (WebRoommateOnboardingScreen). */
export const ABOUT_YOU_HOUSEHOLD_PREF_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'any', label: 'Any gender' },
  { value: 'same_gender', label: 'Same gender as me' },
  { value: 'female_only', label: 'Female only' },
  { value: 'male_only', label: 'Male only' },
];

export type AboutYouAnswers = {
  sleep_schedule?: string | null;
  cleanliness?: number | null;
  noise_tolerance?: number | null;
  guest_policy?: string | null;
  smoking?: string | null;
  drinking?: string | null;
  has_pets?: boolean | null;
  pets_okay?: string | null;
  wfh_days?: number | null;
  dealbreakers?: string[];
  /** Optional; written only while roommate gender preferences are on (GENDER_PREFERENCES_ENABLED), like the renter questionnaire. */
  household_gender_preference?: string | null;
};

/** The core questions; three or more answered counts as "answered About you". */
const CORE: AboutYouKey[] = ['sleep_schedule', 'cleanliness', 'noise_tolerance', 'guest_policy', 'smoking'];
export const ABOUT_YOU_MIN_CORE = 3;

const allowed = (k: AboutYouKey, v: unknown) => (ABOUT_YOU_QUESTIONS[k].options as ReadonlyArray<{ value: unknown }>).some((o) => o.value === v);

/** Read the host's current answers back from their profile row (only values the form can show). */
export function aboutYouFromProfile(p: Record<string, any> | null | undefined): AboutYouAnswers {
  const r = p || {};
  const out: AboutYouAnswers = { dealbreakers: [] };
  const snap = (k: AboutYouKey, v: unknown) => {
    if (v === null || v === undefined || v === '') return;
    if (allowed(k, v)) { (out as any)[k] = v; return; }
    // Nearest option for older numeric 1..5 / 1..10 scales and legacy strings.
    if ((k === 'cleanliness' || k === 'noise_tolerance') && typeof v === 'number') {
      const n = v > 5 ? v / 2 : v;
      (out as any)[k] = n <= 2 ? 1 : n >= 4 ? 5 : 3;
    }
    if (k === 'sleep_schedule' && typeof v === 'string') {
      const s = v.toLowerCase();
      if (['early', 'early_sleeper'].includes(s)) out.sleep_schedule = 'early_bird';
      else if (['late', 'late_sleeper'].includes(s)) out.sleep_schedule = 'night_owl';
      else if (['shift', 'shift_worker'].includes(s)) out.sleep_schedule = 'irregular';
    }
    if (k === 'smoking' && typeof v === 'string') {
      const s = v.toLowerCase();
      if (['non_smoker', 'never', 'false'].includes(s)) out.smoking = 'no';
      else if (['outside', 'outdoors'].includes(s)) out.smoking = 'only_outside';
    }
    if (k === 'wfh_days' && typeof v === 'number') out.wfh_days = v >= 5 ? 5 : v >= 3 ? 3 : v >= 1 ? 1 : 0;
    if (k === 'drinking' && typeof v === 'string') {
      const s = v.toLowerCase();
      if (['no', 'never'].includes(s)) out.drinking = 'none';
      else if (['socially', 'sometimes', 'occasionally'].includes(s)) out.drinking = 'social';
    }
  };
  for (const k of ABOUT_YOU_KEYS) snap(k, r[k]);
  if (Array.isArray(r.dealbreakers)) {
    const ok = new Set(ABOUT_YOU_DEALBREAKERS.map((d) => d.value));
    out.dealbreakers = r.dealbreakers.filter((d: unknown): d is string => typeof d === 'string' && ok.has(d));
  }
  if (typeof r.household_gender_preference === 'string') out.household_gender_preference = normalizeGenderPreference(r.household_gender_preference);
  return out;
}

export function aboutYouCoreCount(a: AboutYouAnswers): number {
  return CORE.filter((k) => a[k] !== null && a[k] !== undefined && (a as any)[k] !== '').length;
}

/**
 * The profile columns to write. Only answered questions are written (an unanswered one never overwrites a value the host gave
 * elsewhere). The roommate preference follows the renter questionnaire: written only while roommate gender preferences are on,
 * and the deck filter opt-in is true only for an explicit non-'any' choice.
 */
export function aboutYouProfileUpdates(a: AboutYouAnswers, genderPrefsEnabled: boolean): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of ABOUT_YOU_KEYS) {
    const v = a[k];
    if (v !== null && v !== undefined && allowed(k, v)) out[k] = v;
  }
  if (Array.isArray(a.dealbreakers)) {
    const ok = new Set(ABOUT_YOU_DEALBREAKERS.map((d) => d.value));
    out.dealbreakers = [...new Set(a.dealbreakers.filter((d) => ok.has(d)))];
  }
  if (genderPrefsEnabled && a.household_gender_preference !== undefined && a.household_gender_preference !== null) {
    const pref = normalizeGenderPreference(a.household_gender_preference);
    out.household_gender_preference = pref;
    // Dec 24 2026: the opt-in is an explicit toggle (OFF by default) saved from the preference screens / Settings.
    // About you never turns it on or off.
  }
  return out;
}

/**
 * profiles.smoking is a BOOLEAN column (migration 001), but About you offers three answers. Postgres accepts the strings
 * 'no' and 'yes' as booleans, but 'only_outside' fails the whole profile update ("invalid input syntax for type boolean"),
 * so none of the host's About you answers were saved. Store it as the boolean the column holds: 'no' -> false, otherwise true.
 * Reading back, false shows "I don't smoke" and true shows "I smoke" (the scoring already reads true as a smoker).
 */
export function aboutYouDbUpdates(updates: Record<string, unknown>): Record<string, unknown> {
  if (typeof updates.smoking !== 'string') return updates;
  return { ...updates, smoking: updates.smoking.trim().toLowerCase() !== 'no' };
}

/** Server rule for "this host has answered About you": the marker set when they saved it, and enough core answers. */
export function hostAnsweredAboutYou(p: Record<string, any> | null | undefined): boolean {
  if (!p || !p.host_about_you_at) return false;
  return aboutYouCoreCount(aboutYouFromProfile(p)) >= ABOUT_YOU_MIN_CORE;
}

/* ------------------------------------------------------------------ 3. Live-in host score --------------------------------- */

const ROOM_TYPES = ['room', 'private', 'private_room', 'shared', 'shared_room'];

/** A listing whose host lives in the unit and rents a room in it (whole units and agent/company listings never are). */
export function isLiveInHostListing(l: { host_lives_in?: boolean | null; hostLivesIn?: boolean | null; room_type?: string | null; roomType?: string | null; host_type?: string | null; hostType?: string | null } | null | undefined): boolean {
  if (!l) return false;
  if ((l.host_lives_in ?? l.hostLivesIn) !== true) return false;
  const rt = String(l.room_type ?? l.roomType ?? '').trim().toLowerCase();
  if (!ROOM_TYPES.includes(rt)) return false;
  const ht = l.host_type ?? l.hostType ?? 'individual';
  return ht !== 'agent' && ht !== 'company' && ht !== 'broker' && ht !== 'landlord';
}

/** Categories the listing's Apartment fit already covers. Never part of "You & the host", never stored as a live-in learning feature. */
export const APARTMENT_FIT_CATEGORIES: readonly Category[] = ['location', 'budget', 'moveIn', 'transit', 'commuteArea'];
export const HOUSEHOLD_CATEGORIES: readonly Category[] = (['sleep', 'cleanliness', 'smoking', 'guests', 'noise', 'pets', 'habits', 'work', 'expenses', 'interests'] as Category[]);

/** Living-together view of a profile: the where / how much / when fields are removed (the listing covers them). */
export function householdProfile(p: MatchProfile): MatchProfile {
  return { ...p, city: undefined, neighborhoods: [], zip: undefined, budget: undefined, moveIn: undefined, trains: undefined, commuteArea: undefined, commutePair: undefined };
}

/** Below this share of known weight there are not enough shared answers to show a score. */
export const HOUSEHOLD_MIN_CONFIDENCE = 0.3;

/**
 * "You & the host" / "You & them": the roommate compatibility score (scoreMatch) of the two living-together profiles,
 * from the viewer's side (their sliders × learned model). Returns null when there are not enough shared answers.
 */
export function scoreHousehold(viewer: MatchProfile, other: MatchProfile, multipliers?: WeightMultipliers): MatchResult | null {
  const result = scoreMatch(householdProfile(viewer), householdProfile(other), { multipliers });
  if (result.confidence < HOUSEHOLD_MIN_CONFIDENCE) return null;
  return result;
}

/**
 * Hook for "You & the household" (existing roommates who join through the invite). NOT BUILT: today the household is only the
 * live-in host. When roommates are added, score each member with scoreHousehold and combine here (e.g. weighted by time at home);
 * every caller already goes through this function, so nothing else has to change.
 */
export type HouseholdMember = { kind: 'host' | 'roommate'; profile: MatchProfile };
export function scoreHouseholdMembers(viewer: MatchProfile, members: readonly HouseholdMember[], multipliers?: WeightMultipliers): MatchResult | null {
  const host = members.find((m) => m.kind === 'host');
  if (!host) return null;
  return scoreHousehold(viewer, host.profile, multipliers);
}

export type HouseholdBreakdownRow = { category: Category; label: string; match: 'strong' | 'partial' | 'different'; points: number };
export type HouseholdScorePayload = {
  score: number;
  confidence: number;
  reasons: string[];
  concern?: string;
  notes?: string[];
  confidenceNote?: string;
  /** Per-category bands only (no raw answers), the same depth the renter-to-renter breakdown already shows. */
  rows: HouseholdBreakdownRow[];
  dealbreaker: boolean;
};

const band = (s: number): HouseholdBreakdownRow['match'] => (s >= 0.75 ? 'strong' : s >= 0.4 ? 'partial' : 'different');

export function householdPayload(result: MatchResult): HouseholdScorePayload {
  const why = whyYouMatch(result);
  const rows: HouseholdBreakdownRow[] = result.categories
    .filter((c) => HOUSEHOLD_CATEGORIES.includes(c.category) && c.similarity !== null)
    .sort((a, b) => b.weight - a.weight)
    .map((c) => ({ category: c.category, label: CATEGORY_LABELS[c.category], match: band(c.similarity as number), points: Math.round(c.points) }));
  return {
    score: Math.round(result.score),
    confidence: result.confidence,
    reasons: why.reasons,
    ...(why.concern ? { concern: why.concern } : {}),
    ...(why.notes?.length ? { notes: why.notes } : {}),
    ...(why.confidenceNote ? { confidenceNote: why.confidenceNote } : {}),
    rows,
    dealbreaker: !!result.dealbreaker,
  };
}

/* ------------------------------------------------------------------ gender: the renter-to-renter rule, unchanged ---------- */

export type GenderSide = { gender?: unknown; household_gender_preference?: unknown; gender_filter_opt_in?: boolean | null };

/**
 * A live-in host is roommate-to-roommate, so the existing roommate rule applies exactly as in the deck
 * (private.roommate_pair_gender_ok / applyOptInGenderPreference): each side that opted into a preference must be satisfied by the
 * other's self-identified gender, and unknown does not pass. Opt-in = gender_filter_opt_in, or a non-'any' preference when unset.
 * When it fails, no host score is shown either way (the listing itself is never hidden or labelled). Gender is never scored.
 */
export function householdGenderOk(a: GenderSide, b: GenderSide, enabled: boolean): boolean {
  if (!enabled) return true;
  const side = (x: GenderSide) => {
    const pref = normalizeGenderPreference(x.household_gender_preference);
    const opt = typeof x.gender_filter_opt_in === 'boolean' ? x.gender_filter_opt_in : pref !== 'any';
    return { pref, opt, g: normalizeSelfGender(x.gender) };
  };
  const A = side(a), B = side(b);
  const okFor = (me: typeof A, them: typeof A) => !(me.opt && me.pref !== 'any') || genderPreferenceAllows(me.pref, me.g, them.g) === true;
  return okFor(A, B) && okFor(B, A);
}

/* ------------------------------------------------------------------ 4. Learning from live-in reactions ------------------- */

export type LiveInEvent = 'host_accept' | 'host_decline' | 'renter_interest' | 'renter_save' | 'renter_not_for_me';
export const LIVE_IN_EVENTS: readonly LiveInEvent[] = ['host_accept', 'host_decline', 'renter_interest', 'renter_save', 'renter_not_for_me'];

/**
 * Which learning signal (if any) an event is. Host responses to someone interested in living with them are lifestyle choices.
 * A renter's interest or save is only a lifestyle signal when they opened the "You & the host" breakdown first (otherwise it is
 * mostly about the apartment, which Apartment fit already learns from); "Not for me" in that breakdown is an explicit pass.
 * Outcome rows the existing triggers write later (match, reply, multi_message) inherit these features automatically.
 */
export function liveInSignalType(event: LiveInEvent, ctx: { breakdownViewed?: boolean } = {}): SignalType | null {
  switch (event) {
    case 'host_accept': return 'like';
    case 'host_decline': return 'pass';
    case 'renter_interest': return ctx.breakdownViewed ? 'like' : null;
    case 'renter_save': return ctx.breakdownViewed ? 'like' : null;
    case 'renter_not_for_me': return 'pass';
    default: return null;
  }
}

/** Learning features for a live-in pair: household categories only, so apartment-fit signals are never double counted. */
export function householdFeatureVector(result: MatchResult): Partial<Record<Category, number>> {
  const all = featureVector(result);
  const out: Partial<Record<Category, number>> = {};
  for (const c of HOUSEHOLD_CATEGORIES) if (typeof all[c] === 'number') out[c] = all[c];
  return out;
}

/** Edge Functions: the shared constant, or LIVE_IN_HOST_MATCHING_ENABLED=true in the function env (staged rollout). */
export function liveInServerEnabled(constant: boolean, envValue?: string | null): boolean {
  return constant === true || String(envValue ?? '').trim().toLowerCase() === 'true';
}

/** True when a Postgres / PostgREST error says draft 192 is not applied yet. */
export function isLiveInNotAppliedError(err: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!err) return false;
  return err.code === '42703' || err.code === 'PGRST202' || err.code === '42883' || /host_renter_search|host_about_you|set_my_host_renter_search|mark_my_host_about_you/.test(String(err.message || ''));
}
