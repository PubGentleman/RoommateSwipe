/**
 * Canonical, allow-listed matching profile + adapters.
 *
 * Adapters copy ONLY lifestyle/logistics fields. Protected characteristics
 * (age, birthday, zodiac, gender, gender preference, occupation, cultural /
 * religious answers, income, etc.) are never copied, so they cannot influence
 * scores, learned weights, or Pi payloads built from a MatchProfile.
 */

import type { PetFacts } from './pets.ts';
import { petFactsFromRow, petsDerived } from './pets.ts';
import { normTrains } from './transit.ts';
import { isReligionRelatedTag } from './fairHousing.ts';

export type Sleep = 'early' | 'late' | 'flexible' | 'irregular';
export type Smoking = 'no' | 'outside' | 'yes';
export type WorkHours = 'day' | 'evening' | 'night' | 'variable';

export interface MatchProfile {
  id: string;
  city?: string;
  neighborhoods: string[];
  zip?: string;
  /** Monthly budget (max) in dollars. */
  budget?: number;
  sleep?: Sleep;
  /** 1 (relaxed) .. 5 (very tidy). */
  cleanliness?: number;
  /** 1 (quiet) .. 5 (lively). */
  noise?: number;
  /** 0 prefer_no_guests, 1 rarely, 2 occasionally, 3 frequently. */
  guests?: number;
  smoking?: Smoking;
  petsOwn?: boolean;
  petsAccept?: boolean;
  petType?: string;
  /** Full pet facts (has pets + kinds, okay with pets, allergy, service animal). petsOwn/petsAccept/petType are derived from it. */
  pets?: PetFacts;
  /** Self-reported in-home conduct only (never recovery/health status). */
  drinking?: 'none' | 'social' | 'heavy';
  drugsInHome?: boolean;
  moveIn?: string; // ISO yyyy-mm-dd or MM/DD/YYYY
  workHours?: WorkHours;
  /** Work-from-home days per week, 0..7. */
  wfhDays?: number;
  homeDuringDay?: boolean;
  /** Canonical quiz answers keyed q1..q5. */
  quiz: Partial<Record<QuizKey, string>>;
  /** Allow-listed 16 daily-habit quick-match answers (stored as qm:<id>:<value> in profiles.dealbreakers). Never includes occupation or protected traits. */
  quickMatch?: Partial<Record<QuickMatchHabitKey, string>>;
  expenses?: Partial<Record<'utilities' | 'groceries' | 'internet' | 'cleaning', string>>;
  interests: string[];
  /** Subway lines the person wants to be near (e.g. ['L','G']); undefined when not set, or when they work from home / have a car. */
  trains?: string[];
  /**
   * Commute area: indices of the subway stations from which the person's (private) work location is within their max commute.
   * Only ever present for the viewer's OWN profile. For someone else, the server returns just the overlap (`commutePair`).
   */
  commuteArea?: number[];
  /** Server-computed overlap with the viewer (roommate_commute_overlap): sizes of both areas and the shared station indices. */
  commutePair?: { own: number; their: number; shared: number[] };
  /** Canonical dealbreaker ids (see DEALBREAKER_ALIASES). */
  dealbreakers: CanonicalDealbreaker[];
  /** Top priority from the refinement quiz (cold-start seeding). */
  priority?: 'cleanliness' | 'quiet' | 'compatible_schedule' | 'good_vibe';
  /** Cold-start helpers (not scored). */
  photoCount?: number;
  hasBio?: boolean;
  responseRate?: number; // 0..1
  lastActiveAt?: string;
}

// ---------------------------------------------------------------------------
// Dealbreakers: one canonical id map + backward-compatible aliases
// ---------------------------------------------------------------------------
export type CanonicalDealbreaker =
  | 'no_smoking_indoors'
  | 'no_pets'
  | 'no_cats'
  | 'no_dogs'
  | 'no_overnight_guests'
  | 'no_heavy_drinking'
  | 'no_loud_music'
  | 'no_drugs';

export const DEALBREAKER_ALIASES: Record<string, CanonicalDealbreaker> = {
  // onboarding ids (RoommateOnboardingScreen DEALBREAKER_OPTIONS)
  smoking: 'no_smoking_indoors',
  pets: 'no_pets',
  overnight_guests: 'no_overnight_guests',
  drinking: 'no_heavy_drinking',
  loud_music: 'no_loud_music',
  drugs: 'no_drugs',
  // legacy scorer / deck ids
  no_smokers: 'no_smoking_indoors',
  no_smoking: 'no_smoking_indoors',
  no_smoking_indoors: 'no_smoking_indoors',
  no_pets: 'no_pets',
  no_cats: 'no_cats',
  cats: 'no_cats',
  no_dogs: 'no_dogs',
  dogs: 'no_dogs',
  no_overnight_guests: 'no_overnight_guests',
  guests: 'no_overnight_guests',
  heavy_drinking: 'no_heavy_drinking',
  no_drinking: 'no_heavy_drinking',
  no_heavy_drinking: 'no_heavy_drinking',
  no_loud_music: 'no_loud_music',
  noise: 'no_loud_music',
  drug_use: 'no_drugs',
  no_drugs: 'no_drugs',
};

export function canonicalDealbreakers(raw: unknown): CanonicalDealbreaker[] {
  if (!Array.isArray(raw)) return [];
  const out = new Set<CanonicalDealbreaker>();
  for (const r of raw) {
    if (typeof r !== 'string') continue;
    const c = DEALBREAKER_ALIASES[r.trim().toLowerCase()];
    if (c) out.add(c);
  }
  return [...out];
}

// ---------------------------------------------------------------------------
// Quiz: unify q1..q5 and refinement keys
// ---------------------------------------------------------------------------
export type QuizKey = 'q1' | 'q2' | 'q3' | 'q4' | 'q5';

/** Refinement / profile field → canonical quiz key. culturalOpenness is deliberately absent. */
export const QUIZ_KEY_ALIASES: Record<string, QuizKey> = {
  q1: 'q1', q2: 'q2', q3: 'q3', q4: 'q4', q5: 'q5',
  kitchenHabits: 'q3', kitchen_habits: 'q3',
  roommateRelationship: 'q4', roommate_relationship: 'q4',
  commuteTime: 'q5', commute_time: 'q5',
};

const QUIZ_VALUE_ALIASES: Partial<Record<QuizKey, Record<string, string>>> = {
  q4: {
    prefer_friends: 'friends',
    occasional_hangouts: 'friendly',
    respectful_coliving: 'respectful',
    minimal_interaction: 'parallel',
  },
  q5: { remote: 'flexible' },
};

export function canonicalQuiz(...sources: Array<Record<string, unknown> | null | undefined>): Partial<Record<QuizKey, string>> {
  const out: Partial<Record<QuizKey, string>> = {};
  for (const src of sources) {
    if (!src || typeof src !== 'object') continue;
    for (const [k, v] of Object.entries(src)) {
      if (typeof v !== 'string' || !v) continue;
      if (k.endsWith('_source') || k.endsWith('_collectedAt')) continue;
      const key = QUIZ_KEY_ALIASES[k];
      if (!key || out[key]) continue;
      out[key] = QUIZ_VALUE_ALIASES[key]?.[v] ?? v;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Value normalizers
// ---------------------------------------------------------------------------
function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}
function num(v: unknown): number | undefined {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : undefined;
}
function first<T>(...vals: Array<T | undefined | null>): T | undefined {
  for (const v of vals) if (v !== undefined && v !== null && (v as unknown) !== '') return v as T;
  return undefined;
}

export function normSleep(v: unknown): Sleep | undefined {
  const s = str(v)?.toLowerCase();
  if (!s) return undefined;
  if (['early_sleeper', 'early', 'early_bird'].includes(s)) return 'early';
  if (['late_sleeper', 'late', 'night_owl'].includes(s)) return 'late';
  if (s === 'flexible') return 'flexible';
  if (['irregular', 'shift', 'shift_worker'].includes(s)) return 'irregular';
  return undefined;
}

/** Canonical 1..5. Strings: very_tidy 5, moderately_tidy 3, relaxed 1. Legacy 6..10 numbers are halved. */
export function normCleanliness(v: unknown): number | undefined {
  const s = str(v);
  if (s && isNaN(Number(s))) {
    return ({ very_tidy: 5, moderately_tidy: 3, relaxed: 1 } as Record<string, number>)[s];
  }
  const n = num(v);
  if (n === undefined) return undefined;
  return Math.min(5, Math.max(1, n > 5 ? n / 2 : n));
}

/** Canonical 1..5. prefer_quiet 1, normal_noise 3, loud_environments 5. */
export function normNoise(v: unknown): number | undefined {
  const s = str(v);
  if (s && isNaN(Number(s))) {
    return ({ prefer_quiet: 1, normal_noise: 3, loud_environments: 5 } as Record<string, number>)[s];
  }
  const n = num(v);
  if (n === undefined) return undefined;
  return Math.min(5, Math.max(1, n > 5 ? n / 2 : n));
}

export function normGuests(v: unknown): number | undefined {
  const s = str(v);
  if (!s) return undefined;
  const i = ['prefer_no_guests', 'rarely', 'occasionally', 'frequently'].indexOf(s);
  return i >= 0 ? i : undefined;
}

export function normSmoking(v: unknown): Smoking | undefined {
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  const s = str(v)?.toLowerCase();
  if (!s) return undefined;
  if (['no', 'non_smoker', 'never'].includes(s)) return 'no';
  if (['only_outside', 'outside', 'outdoors'].includes(s)) return 'outside';
  if (['yes', 'smoker', 'indoors'].includes(s)) return 'yes';
  return undefined;
}

export function normPets(v: unknown): { own?: boolean; accept?: boolean } {
  if (typeof v === 'boolean') return { own: v };
  const s = str(v);
  if (s === 'have_pets' || s === 'has_dogs' || s === 'has_cats' || s === 'has_pets') return { own: true, accept: true };
  // Older saves wrote 'pet_friendly' for "fine with pets"; it was read as unknown (score 1.0 instead of a real pets answer).
  if (s === 'open_to_pets' || s === 'ok_with_pets' || s === 'pet_friendly') return { accept: true };
  if (s === 'no_pets') return { own: false, accept: false };
  return {};
}

export function normDrinking(v: unknown): MatchProfile['drinking'] {
  const s = str(v)?.toLowerCase();
  if (!s) return undefined;
  if (['none', 'no', 'never'].includes(s)) return 'none';
  if (['social', 'socially', 'occasionally', 'sometimes'].includes(s)) return 'social';
  if (['heavy', 'often', 'regularly', 'frequently', 'daily'].includes(s)) return 'heavy';
  return undefined;
}

/** Legacy work_schedule / workLocation → work hours + WFH days (occupation is never used). */
export function normWork(input: {
  workHours?: unknown; wfhDays?: unknown; homeDuringDay?: unknown; legacy?: unknown;
}): { workHours?: WorkHours; wfhDays?: number; homeDuringDay?: boolean } {
  const out: { workHours?: WorkHours; wfhDays?: number; homeDuringDay?: boolean } = {};
  const wh = str(input.workHours)?.toLowerCase();
  if (wh && ['day', 'evening', 'night', 'variable'].includes(wh)) out.workHours = wh as WorkHours;
  const d = typeof input.wfhDays === 'number' ? input.wfhDays : Number(input.wfhDays);
  if (input.wfhDays !== undefined && input.wfhDays !== null && Number.isFinite(d)) out.wfhDays = Math.min(7, Math.max(0, d));
  if (typeof input.homeDuringDay === 'boolean') out.homeDuringDay = input.homeDuringDay;
  const legacy = str(input.legacy)?.toLowerCase();
  if (legacy) {
    if (out.wfhDays === undefined) {
      if (['wfh_fulltime', 'wfh', 'remote'].includes(legacy)) out.wfhDays = 5;
      else if (['hybrid', 'flexible'].includes(legacy)) out.wfhDays = 2.5;
      else if (['office_fulltime', 'office'].includes(legacy)) out.wfhDays = 0;
    }
    if (!out.workHours && ['irregular', 'shifts', 'night_shift'].includes(legacy)) {
      out.workHours = legacy === 'night_shift' ? 'night' : 'variable';
    }
  }
  if (out.homeDuringDay === undefined && out.wfhDays !== undefined) out.homeDuringDay = out.wfhDays >= 3;
  return out;
}

function strArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()) : [];
}

function normRate(v: unknown): number | undefined {
  // Postgres numeric can arrive as a string over PostgREST; NULL / '' mean "no data yet" (neutral prior in deck.ts).
  const n = typeof v === 'number' ? v
    : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v)
    : undefined;
  if (n === undefined || !Number.isFinite(n) || n < 0) return undefined;
  return n > 1 ? Math.min(1, n / 100) : n;
}

const PRIORITIES = ['cleanliness', 'quiet', 'compatible_schedule', 'good_vibe'] as const;
function normPriority(v: unknown): MatchProfile['priority'] {
  const s = str(v);
  return s && (PRIORITIES as readonly string[]).includes(s) ? (s as MatchProfile['priority']) : undefined;
}

// ---------------------------------------------------------------------------
// Adapters
// ---------------------------------------------------------------------------
type AnyRec = Record<string, any>;

function pickTrains(raw: unknown, off: boolean): string[] | undefined {
  if (off) return undefined;
  const t = normTrains(raw);
  return t.length ? t : undefined;
}
const dbTrains = (p: Record<string, any>) => pickTrains(p.preferred_trains, p.wfh === true || p.location_flexible === true);


// ---------------------------------------------------------------------------
// Quick match pop-up answers kept as private `qm:` tags in profiles.dealbreakers (Dec 28 2026).
// Live profiles has boolean smoking and no personality_answers / lifestyle JSONB, so "only outside",
// chore style and social vibe ride in dealbreakers. canonicalDealbreakers ignores them as hard filters.
// ---------------------------------------------------------------------------
function qmTag(dealbreakers: unknown, prefix: string): string | undefined {
  if (!Array.isArray(dealbreakers)) return undefined;
  for (const d of dealbreakers) if (typeof d === 'string' && d.startsWith(prefix)) return d.slice(prefix.length);
  return undefined;
}
const QM_CHORES_TO_Q3: Record<string, string> = { split_equally: 'immediate', take_turns: 'sameday', hire_cleaner: 'nextday', relaxed: 'flexible' };
const QM_SOCIAL_TO_Q4: Record<string, string> = { social: 'friends', friendly: 'friendly', private: 'parallel' };

/** Allow-listed Fair Housing–safe daily-habit keys (16 new Pi Matchmaker questions). Never includes occupation or protected classes. */
export const QUICK_MATCH_HABIT_KEYS = [
  'wfhSchedule',
  'cookingHabits',
  'dishesRule',
  'sharedEssentials',
  'thermostatVibe',
  'bathroomRoutine',
  'shoesInside',
  'partnerStays',
  'hostingFriends',
  'commonAreaAudio',
  'alcohol420',
  'commonAreaStyle',
  'houseCommunication',
  'budgetFlex',
  'moveInFlex',
  'leaseLength',
] as const;
export type QuickMatchHabitKey = (typeof QUICK_MATCH_HABIT_KEYS)[number];

const QM_WFH_TO_DAYS: Record<string, number> = { in_person: 0, hybrid: 3, mostly_wfh: 5, varies: 2 };
const QM_ALCOHOL_TO_DRINKING: Record<string, 'none' | 'social'> = { neither: 'none', social_drinks: 'social', '420_friendly': 'social', both_fine: 'social' };

export function applyQuickMatchTags(profile: MatchProfile, dealbreakers: unknown): MatchProfile {
  const sm = qmTag(dealbreakers, 'qm:smoking:');
  // The pop-up option value is 'only_outside'; the writer stores 'qm:smoking:outside'. Accept both spellings (plus 'outdoors')
  // so an "Only outside" answer is never silently read as the boolean non-smoker value.
  if (sm === 'outside' || sm === 'only_outside' || sm === 'outdoors') profile.smoking = 'outside';
  else if (sm === 'yes') profile.smoking = 'yes';
  else if (sm === 'no') profile.smoking = 'no';
  const chores = qmTag(dealbreakers, 'qm:chores:');
  if (chores && QM_CHORES_TO_Q3[chores] && !profile.quiz.q3) profile.quiz = { ...profile.quiz, q3: QM_CHORES_TO_Q3[chores] };
  const social = qmTag(dealbreakers, 'qm:social:');
  if (social && QM_SOCIAL_TO_Q4[social] && !profile.quiz.q4) profile.quiz = { ...profile.quiz, q4: QM_SOCIAL_TO_Q4[social] };

  const qm: Partial<Record<QuickMatchHabitKey, string>> = { ...(profile.quickMatch ?? {}) };
  let hasQm = Object.keys(qm).length > 0;
  for (const key of QUICK_MATCH_HABIT_KEYS) {
    const val = qmTag(dealbreakers, `qm:${key}:`);
    if (val) {
      qm[key] = val;
      hasQm = true;
    }
  }
  if (hasQm) {
    profile.quickMatch = qm;
    if (qm.wfhSchedule && profile.wfhDays === undefined && QM_WFH_TO_DAYS[qm.wfhSchedule] !== undefined) {
      profile.wfhDays = QM_WFH_TO_DAYS[qm.wfhSchedule];
    }
    if (qm.alcohol420 && !profile.drinking && QM_ALCOHOL_TO_DRINKING[qm.alcohol420]) {
      profile.drinking = QM_ALCOHOL_TO_DRINKING[qm.alcohol420];
    }
  }
  return profile;
}

/**
 * Supabase rows: `users` row with an embedded `profile` (profiles row), as
 * returned by discoverService (`*, profile:profiles(*)`) and
 * calculate-match-scores. A bare profiles row is also accepted.
 */
export function fromDbRow(userRow: AnyRec | null | undefined, profileRow?: AnyRec | null): MatchProfile {
  const u: AnyRec = userRow || {};
  const embedded = Array.isArray(u.profile) ? u.profile[0] : u.profile;
  const p: AnyRec = profileRow || embedded || {};
  // A profile that still only has the sign-up starter values (profileService/starterProfile: sleep 'flexible', smoking no, pets no_pets,
  // drinking 'sometimes') and no budget, cleanliness or noise answer has not answered anything yet. Those starter values must not
  // count as answers, or two blank profiles score 67-75% from defaults alone (phone/score check Dec 7 2026).
  const answered = num(p.budget_max) !== undefined || num(p.budget) !== undefined || num(u.budget_max) !== undefined
    || p.cleanliness != null || p.noise_tolerance != null
    || strArray(p.preferred_neighborhoods ?? u.preferred_neighborhoods).length > 0 || !!str(p.move_in_date)
    || strArray(p.interests).some((t) => !isReligionRelatedTag(t)) || strArray(p.dealbreakers).some((d) => !d.startsWith('qm:'))
    || !!str(p.work_hours) || p.wfh_days != null || !!str(p.guest_policy) || normTrains(p.preferred_trains).length > 0
    // Any value that differs from the starter value was chosen by the user.
    || (str(p.sleep_schedule) !== undefined && p.sleep_schedule !== 'flexible')
    || p.smoking === true || (typeof p.smoking === 'string' && !['no', 'false', ''].includes(p.smoking.toLowerCase()))
    || (str(p.pets) !== undefined && p.pets !== 'no_pets')
    || p.has_pets != null || p.pets_okay != null || p.pet_allergy != null
    || (str(p.drinking) !== undefined && p.drinking !== 'sometimes');
  // New pet fields are always real answers; the old single `pets` text only counts once the profile has answered something else.
  const pets = petFactsFromRow(p, { ignoreLegacy: !answered });
  const work = normWork({
    workHours: p.work_hours, wfhDays: p.wfh_days, homeDuringDay: p.home_during_day,
    legacy: p.work_schedule ?? p.work_location,
  });
  return applyQuickMatchTags({
    id: String(u.id ?? p.user_id ?? ''),
    city: str(u.city) ?? str(p.city),
    neighborhoods: strArray(p.preferred_neighborhoods ?? u.preferred_neighborhoods),
    zip: str(p.zip_code) ?? str(u.zip_code),
    budget: num(p.budget_max) ?? num(p.budget) ?? num(u.budget_max),
    sleep: answered ? normSleep(p.sleep_schedule) : undefined,
    cleanliness: normCleanliness(p.cleanliness),
    noise: normNoise(p.noise_tolerance),
    guests: normGuests(p.guest_policy),
    smoking: answered ? normSmoking(p.smoking) : undefined,
    ...petsDerived(pets),
    petType: str(p.pet_type) ?? petsDerived(pets).petType,
    pets,
    drinking: answered ? normDrinking(p.drinking) : undefined,
    drugsInHome: typeof p.drugs_in_home === 'boolean' ? p.drugs_in_home : undefined,
    moveIn: str(p.move_in_date),
    ...work,
    quiz: canonicalQuiz(p.personality_answers, { roommate_relationship: p.roommate_relationship }),
    expenses: p.shared_expenses && typeof p.shared_expenses === 'object' ? p.shared_expenses : undefined,
    interests: strArray(p.interests),
    trains: dbTrains(p),
    dealbreakers: canonicalDealbreakers(p.dealbreakers),
    priority: normPriority(p.personality_answers?.priorityFactor),
    photoCount: strArray(p.photos ?? u.photos).length,
    hasBio: !!str(p.bio ?? u.bio),
    responseRate: normRate(u.response_rate ?? p.response_rate),
    lastActiveAt: str(u.last_active_at),
  }, p.dealbreakers);
}

/** Client `User` (AuthContext shape, types/models.ts). */
export function fromClientUser(user: AnyRec | null | undefined): MatchProfile {
  const u: AnyRec = user || {};
  const pd: AnyRec = u.profileData || {};
  const pr: AnyRec = pd.preferences || {};
  // Same rule as fromDbRow: sign-up starter values alone are not answers (a blank profile would otherwise score 100% against another blank one).
  const answered = num(pd.budget) !== undefined || num(pd.budget_max) !== undefined || num(pd.budgetMax) !== undefined || num(u.budget_max) !== undefined
    || pr.cleanliness != null || pr.noiseTolerance != null || strArray(u.preferred_neighborhoods).length > 0 || !!str(pd.neighborhood)
    || normTrains(pd.preferredTrains ?? pd.preferred_trains ?? u.required_train_lines).length > 0
    || !!str(pr.moveInDate) || strArray(pd.interests).some((t) => !isReligionRelatedTag(t)) || (Array.isArray(pd.dealbreakers) && pd.dealbreakers.some((d: unknown) => typeof d === 'string' && !d.startsWith('qm:')))
    || normGuests(pr.guestPolicy) !== undefined || !!str(pr.workHours ?? pd.workHours) || pr.wfhDays != null || pd.wfhDays != null
    || (str(pr.sleepSchedule) !== undefined && pr.sleepSchedule !== 'flexible')
    || pr.smoking === true || (typeof pr.smoking === 'string' && !['no', 'false', ''].includes(pr.smoking.toLowerCase()))
    || (str(pr.pets) !== undefined && pr.pets !== 'no_pets')
    || pr.hasPets != null || pr.petsOkay != null || pr.petAllergy != null
    || (str(pr.drinking) !== undefined && pr.drinking !== 'sometimes');
  const pets = petFactsFromRow({ pets: pr.pets, pet_type: pd.petType, has_pets: pr.hasPets, pet_kinds: pr.petKinds, pets_okay: pr.petsOkay, pet_allergy: pr.petAllergy, service_animal: pr.serviceAnimal, pets_needs_review: pr.petsNeedsReview }, { ignoreLegacy: !answered });
  const work = normWork({
    workHours: pr.workHours ?? pd.workHours, wfhDays: pr.wfhDays ?? pd.wfhDays,
    homeDuringDay: pr.homeDuringDay ?? pd.homeDuringDay, legacy: pr.workLocation,
  });
  const neighborhoods = [...new Set([
    ...strArray(u.preferred_neighborhoods),
    ...(str(pd.neighborhood) ? [pd.neighborhood] : []),
  ])];
  return applyQuickMatchTags({
    id: String(u.id ?? ''),
    city: str(pd.city) ?? str(u.city),
    neighborhoods,
    zip: str(u.zip_code),
    budget: num(pd.budget) ?? num(pd.budget_max) ?? num(pd.budgetMax) ?? num(u.budget_max),
    sleep: answered ? normSleep(pr.sleepSchedule) : undefined,
    cleanliness: normCleanliness(pr.cleanliness),
    noise: normNoise(pr.noiseTolerance),
    guests: normGuests(pr.guestPolicy),
    smoking: answered ? normSmoking(pr.smoking) : undefined,
    ...petsDerived(pets),
    petType: str(pd.petType) ?? petsDerived(pets).petType,
    pets,
    drinking: answered ? normDrinking(pr.drinking) : undefined,
    drugsInHome: typeof pr.drugsInHome === 'boolean' ? pr.drugsInHome : undefined,
    moveIn: str(pr.moveInDate),
    ...work,
    quiz: canonicalQuiz(pd.personalityAnswers, u.personalityAnswers, { roommateRelationship: pr.roommateRelationship }),
    expenses: pr.sharedExpenses,
    interests: strArray(pd.interests),
    trains: pickTrains(pd.preferredTrains ?? pd.preferred_trains ?? u.required_train_lines, pd.wfh === true || pd.locationFlexible === true || pr.wfh === true),
    dealbreakers: canonicalDealbreakers(pd.dealbreakers ?? u.dealbreakers),
    priority: normPriority((pd.personalityAnswers || u.personalityAnswers || {}).priorityFactor),
    photoCount: strArray(u.photos).length,
    hasBio: !!str(pd.bio),
    responseRate: normRate(u.responseRate),
    lastActiveAt: str(u.lastActiveAt),
  }, pd.dealbreakers ?? u.dealbreakers);
}

/** Client `RoommateProfile` (deck card shape, types/models.ts). */
export function fromClientRoommate(rp: AnyRec | null | undefined): MatchProfile {
  const r: AnyRec = rp || {};
  const pd: AnyRec = r.profileData || {};
  const pdp: AnyRec = pd.preferences || {};
  const ls: AnyRec = r.lifestyle || {};
  const pr: AnyRec = r.preferences || {};
  const petsStrFacts = petFactsFromRow({ pets: pdp.pets, pet_type: pd.petType, has_pets: pdp.hasPets ?? pd.has_pets, pet_kinds: pdp.petKinds ?? pd.pet_kinds, pets_okay: pdp.petsOkay ?? pd.pets_okay, pet_allergy: pdp.petAllergy ?? pd.pet_allergy, service_animal: pdp.serviceAnimal ?? pd.service_animal });
  const petsBoolFacts = petFactsFromRow({ pets: ls.pets });
  // The deck-card shape carries the old text in `profileData.preferences.pets` and a boolean in `lifestyle.pets`; use the text first.
  const petsFacts: PetFacts = petsStrFacts.has !== undefined || petsStrFacts.okay !== undefined || petsStrFacts.allergy !== undefined ? petsStrFacts : { ...petsBoolFacts, allergy: petsStrFacts.allergy, service: petsStrFacts.service };
  const work = normWork({
    workHours: pdp.workHours, wfhDays: pdp.wfhDays, homeDuringDay: pdp.homeDuringDay,
    legacy: first(pdp.workLocation, ls.workSchedule),
  });
  return applyQuickMatchTags({
    id: String(r.id ?? ''),
    city: str(r.city) ?? str(pd.city),
    neighborhoods: [...new Set([...strArray(r.preferred_neighborhoods), ...(str(pr.location) ? [pr.location] : [])])],
    zip: str(r.zip_code),
    budget: num(r.budget) ?? num(pd.budget) ?? num(pd.budget_max) ?? num(r.budget_max),
    sleep: normSleep(first(pdp.sleepSchedule, ls.sleepSchedule)),
    cleanliness: normCleanliness(first(pdp.cleanliness, ls.cleanliness)),
    noise: normNoise(first(pdp.noiseTolerance, ls.noiseTolerance)),
    guests: normGuests(first(pdp.guestPolicy, ls.guestPolicy)),
    smoking: normSmoking(first<unknown>(pdp.smoking, ls.smoking)),
    ...petsDerived(petsFacts),
    petType: str(pd.petType) ?? petsDerived(petsFacts).petType,
    pets: petsFacts,
    drinking: normDrinking(pdp.drinking),
    drugsInHome: typeof pdp.drugsInHome === 'boolean' ? pdp.drugsInHome : undefined,
    moveIn: str(pr.moveInDate),
    ...work,
    quiz: canonicalQuiz(r.personalityAnswers, pd.personalityAnswers, { roommateRelationship: pdp.roommateRelationship }),
    expenses: pr.sharedExpenses,
    interests: strArray(pd.interests),
    trains: pickTrains(r.apartmentPrefs?.preferredTrains ?? pd.preferredTrains ?? pd.preferred_trains, r.apartmentPrefs?.wfh === true || r.apartmentPrefs?.locationFlexible === true),
    dealbreakers: canonicalDealbreakers(pd.dealbreakers ?? r.dealbreakers),
    priority: normPriority((r.personalityAnswers || {}).priorityFactor),
    photoCount: strArray(r.photos).length,
    hasBio: !!str(r.bio),
    responseRate: normRate(r.responseRate ?? r.response_rate),
    lastActiveAt: str(r.lastActiveAt ?? r.last_active_at),
  }, pd.dealbreakers ?? r.dealbreakers);
}
