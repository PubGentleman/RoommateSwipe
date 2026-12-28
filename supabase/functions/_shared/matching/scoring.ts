import { BASE_WEIGHTS, CATEGORIES, type Category, DECK } from './config.ts';
import { QUICK_MATCH_HABIT_KEYS, type MatchProfile, type QuickMatchHabitKey, type QuizKey } from './profile.ts';
import { findDealbreaker, type DealbreakerHit } from './dealbreakers.ts';
import { mentionsProtectedCharacteristic, isReligionRelatedTag } from './fairHousing.ts';
import { trainsSim, commuteAreaSim } from './transit.ts';
import { roommatePetCheck, hasAnyPetAnswer, petFactsOfProfile, PET_CONFLICT_CAP, PET_CONFLICT_LABEL } from './pets.ts';

/** Optional geo helpers injected by the caller (client has utils/locationData). */
export interface GeoHelpers {
  neighborhoodDistanceMiles?: (a: string[], b: string[]) => number | null;
  zipDistanceMiles?: (a: string, b: string) => number | null;
  /** Station indices -> the neighborhood names they sit in, most relevant first (client has the locations; the shared module does not). */
  stationNeighborhoods?: (stations: number[], max: number) => string[];
}

export interface CategoryResult {
  category: Category;
  /** 0..1, or null when either side has no data. */
  similarity: number | null;
  /** Effective weight after user sliders and learned multipliers (sums to 100 over all categories). */
  weight: number;
  /** Points contributed after renormalizing over known categories; sums to `score`. */
  points: number;
  /** Short factual detail used by "why you match". */
  detail?: string;
}

export interface MatchResult {
  /** 0..100 over known categories. 0 when a dealbreaker fires. */
  score: number;
  /** Share of total weight that had data on both sides (0..1). */
  confidence: number;
  /** Score shrunk toward the prior by (1 - confidence); used for ranking. */
  rankScore: number;
  dealbreaker: DealbreakerHit | null;
  categories: CategoryResult[];
  /** Hard pet conflict (new-field answers): the score is capped at PET_CONFLICT_CAP. Never names anyone. */
  petConflict?: { label: string; detail?: string } | null;
  /** Information only: a pet allergy or a service/support animal is listed. Never changes a score. */
  petNotes?: string[];
}

export type WeightMultipliers = Partial<Record<Category, number>>;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

function parseDate(s?: string): Date | null {
  if (!s) return null;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  const d = m ? new Date(Number(m[3]), Number(m[1]) - 1, Number(m[2])) : new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

const lc = (xs: string[]) => xs.map((x) => x.toLowerCase().trim()).filter(Boolean);

function distanceToSim(miles: number): number {
  if (miles <= 1) return 0.8;
  if (miles <= 3) return 0.65;
  if (miles <= 5) return 0.5;
  if (miles <= 10) return 0.25;
  return 0.1;
}

type Sim = { s: number | null; detail?: string };

export function locationSim(a: MatchProfile, b: MatchProfile, geo?: GeoHelpers): Sim {
  const na = lc(a.neighborhoods), nb = lc(b.neighborhoods);
  if (na.length && nb.length) {
    const shared = a.neighborhoods.filter((n) => nb.includes(n.toLowerCase().trim()));
    if (shared.length >= 2) return { s: 1, detail: `Both looking in ${shared.slice(0, 2).join(' & ')}` };
    if (shared.length === 1) return { s: 0.9, detail: `Both looking in ${shared[0]}` };
    const d = geo?.neighborhoodDistanceMiles?.(a.neighborhoods, b.neighborhoods);
    if (d !== null && d !== undefined) {
      return { s: distanceToSim(d), detail: `Preferred areas about ${d < 1 ? 'under a mile' : `${Math.round(d)} mi`} apart` };
    }
  }
  if (a.zip && b.zip && geo?.zipDistanceMiles) {
    const d = geo.zipDistanceMiles(a.zip, b.zip);
    if (d !== null && d !== undefined) return { s: distanceToSim(d), detail: `Zip codes about ${Math.round(d)} mi apart` };
  }
  if (a.city && b.city) {
    return a.city.toLowerCase() === b.city.toLowerCase()
      ? { s: 0.4, detail: `Both searching in ${a.city}` }
      : { s: 0, detail: 'Searching in different cities' };
  }
  return { s: null };
}

const BUDGET_FLEX_DOLLARS: Record<string, number> = { strict: 0, plus_150: 150, plus_300: 300 };

export function budgetSim(a: MatchProfile, b: MatchProfile): Sim {
  if (!a.budget || !b.budget) return { s: null };
  const flex = Math.max(
    BUDGET_FLEX_DOLLARS[a.quickMatch?.budgetFlex ?? ''] ?? 0,
    BUDGET_FLEX_DOLLARS[b.quickMatch?.budgetFlex ?? ''] ?? 0,
  );
  const rawGap = Math.max(0, Math.abs(a.budget - b.budget) - flex);
  const diff = rawGap / Math.max(a.budget, b.budget);
  const s = diff <= 0.1 ? 1 : clamp01(1 - (diff - 0.1) / 0.5);
  const fmt = (n: number) => `${Math.round(n).toLocaleString('en-US')}`;
  return { s, detail: diff <= 0.1 ? `Budgets within 10% (${fmt(a.budget)} vs ${fmt(b.budget)})` : `Budgets ${fmt(a.budget)} vs ${fmt(b.budget)}` };
}

const SLEEP_LABEL: Record<string, string> = { early: 'early birds', late: 'night owls', flexible: 'flexible sleepers', irregular: 'on irregular schedules' };
export function sleepSim(a: MatchProfile, b: MatchProfile): Sim {
  if (!a.sleep || !b.sleep) return { s: null };
  if (a.sleep === b.sleep) return { s: 1, detail: `Both ${SLEEP_LABEL[a.sleep]}` };
  if (a.sleep === 'flexible' || b.sleep === 'flexible') return { s: 0.7, detail: 'One of you has a flexible sleep schedule' };
  if (a.sleep === 'irregular' || b.sleep === 'irregular') return { s: 0.4, detail: 'Sleep schedules may need coordinating' };
  return { s: 0, detail: 'Opposite sleep schedules (early bird vs night owl)' };
}

const ordinal = (x?: number, y?: number, span = 4): number | null =>
  x === undefined || y === undefined ? null : clamp01(1 - Math.abs(x - y) / span);

export function cleanlinessSim(a: MatchProfile, b: MatchProfile): Sim {
  const s = ordinal(a.cleanliness, b.cleanliness, 4);
  if (s === null) return { s };
  return { s, detail: s >= 0.99 ? 'Same cleanliness standards' : s >= 0.5 ? 'Similar cleanliness standards' : 'Different cleanliness standards' };
}

export function noiseSim(a: MatchProfile, b: MatchProfile): Sim {
  const s = ordinal(a.noise, b.noise, 4);
  if (s === null) return { s };
  return { s, detail: s >= 0.99 ? 'Same noise preference' : s >= 0.5 ? 'Similar noise preferences' : 'Different noise preferences' };
}

export function guestsSim(a: MatchProfile, b: MatchProfile): Sim {
  if (a.guests === undefined || b.guests === undefined) return { s: null };
  if ((a.guests === 0 && b.guests >= 2) || (b.guests === 0 && a.guests >= 2)) return { s: 0, detail: 'Very different expectations about guests' };
  const s = clamp01(1 - Math.abs(a.guests - b.guests) / 3);
  return { s, detail: s >= 0.99 ? 'Same comfort level with guests' : 'Similar comfort level with guests' };
}

const SMOKE_SIM: Record<string, number> = { 'no|no': 1, 'outside|outside': 1, 'yes|yes': 1, 'no|outside': 0.6, 'outside|yes': 0.5, 'no|yes': 0 };
export function smokingSim(a: MatchProfile, b: MatchProfile): Sim {
  if (!a.smoking || !b.smoking) return { s: null };
  const key = [a.smoking, b.smoking].sort((x, y) => ['no', 'outside', 'yes'].indexOf(x) - ['no', 'outside', 'yes'].indexOf(y)).join('|');
  const s = SMOKE_SIM[key] ?? 0;
  const detail = a.smoking === 'no' && b.smoking === 'no' ? 'Both non-smokers' : s >= 0.99 ? 'Same smoking habits' : s > 0 ? 'Smoking habits partly compatible (outdoors)' : 'Smoking habits conflict';
  return { s, detail };
}

/**
 * Pets (Dec 7 2026): one person's pet against the other's allergy / "not okay with pets" is a dealbreaker-level conflict.
 * Service and support animals are information only and never counted. Compatible answers earn the category's weight.
 */
export function petsSim(a: MatchProfile, b: MatchProfile): Sim {
  const pa = petFactsOfProfile(a), pb = petFactsOfProfile(b);
  const known = (p: typeof pa) => hasAnyPetAnswer(p);
  if (!known(pa) || !known(pb)) return { s: null };
  const c = roommatePetCheck(pa, pb);
  if (c.conflict) return { s: 0, detail: `${PET_CONFLICT_LABEL}: ${c.detail}` };
  const ownerAny = pa.has === true || pb.has === true;
  if (ownerAny && c.depends) return { s: 0.6, detail: 'Pets may depend on the pet (one of you answered "depends")' };
  if (pa.has === true && pb.has === true) return { s: 1, detail: 'Both have pets' };
  if (ownerAny) return { s: 1, detail: 'Pets are fine with both of you' };
  return { s: 1, detail: pa.okay === 'no' && pb.okay === 'no' ? 'Both prefer a pet-free home' : 'Aligned on pets' };
}

export function moveInSim(a: MatchProfile, b: MatchProfile): Sim {
  const da = parseDate(a.moveIn), db = parseDate(b.moveIn);
  if (!da || !db) return { s: null };
  const days = Math.abs(da.getTime() - db.getTime()) / 86400000;
  const s = days <= 14 ? 1 : days <= 30 ? 0.75 : days <= 60 ? 0.5 : days <= 90 ? 0.25 : 0;
  return { s, detail: days <= 14 ? 'Move-in dates within 2 weeks' : days <= 30 ? 'Move-in dates within a month' : `Move-in dates about ${Math.round(days / 30)} months apart` };
}

export function workSim(a: MatchProfile, b: MatchProfile): Sim {
  const parts: number[] = [];
  if (a.wfhDays !== undefined && b.wfhDays !== undefined) {
    // Both home a lot, or both out a lot, are both workable; mixed gives daytime privacy.
    const diff = Math.abs(a.wfhDays - b.wfhDays);
    parts.push(diff <= 1 ? 1 : diff <= 3 ? 0.7 : 0.6);
  }
  if (a.workHours && b.workHours) {
    parts.push(a.workHours === b.workHours ? 1 : a.workHours === 'variable' || b.workHours === 'variable' ? 0.6 : 0.4);
  }
  if (!parts.length) return { s: null };
  const s = parts.reduce((x, y) => x + y, 0) / parts.length;
  const detail = a.workHours && a.workHours === b.workHours ? `Similar work hours (${a.workHours})` : 'Work-from-home patterns compared';
  return { s, detail };
}

const QUIZ_ORDINAL: Partial<Record<QuizKey, string[]>> = {
  q3: ['immediate', 'sameday', 'nextday', 'flexible'],
  q4: ['friends', 'friendly', 'respectful', 'parallel'],
  q5: ['under_20', 'under_40', 'under_60', 'flexible'],
};
const QUIZ_CLUSTERS: Partial<Record<QuizKey, string[][]>> = {
  q1: [['alone', 'music'], ['social', 'kitchen']],
  q2: [['text', 'flow'], ['direct', 'meeting']],
};
const QUIZ_DETAIL: Record<QuizKey, string> = {
  q1: 'Similar evenings at home',
  q2: 'Similar communication style',
  q3: 'Similar kitchen and dishes habits',
  q4: 'Want the same kind of roommate relationship',
  q5: 'Similar commute expectations',
};

export function quizQuestionSim(q: QuizKey, x: string, y: string): number | null {
  if (x === y) return 1;
  const ord = QUIZ_ORDINAL[q];
  if (ord) {
    const i = ord.indexOf(x), j = ord.indexOf(y);
    if (i < 0 || j < 0) return null;
    return clamp01(1 - Math.abs(i - j) / (ord.length - 1));
  }
  const cl = QUIZ_CLUSTERS[q];
  if (cl) {
    const ci = cl.findIndex((c) => c.includes(x)), cj = cl.findIndex((c) => c.includes(y));
    if (ci < 0 || cj < 0) return null;
    return ci === cj ? 0.8 : 0.2;
  }
  return null;
}

const QM_HABIT_ORDINAL: Partial<Record<QuickMatchHabitKey, string[]>> = {
  wfhSchedule: ['in_person', 'hybrid', 'mostly_wfh'],
  cookingHabits: ['rarely', 'quick_meals', 'daily_cook', 'shared_dinners'],
  dishesRule: ['right_away', 'same_day', 'next_morning'],
  sharedEssentials: ['split_all', 'split_basics', 'buy_own'],
  thermostatVibe: ['cool', 'balanced', 'warm'],
  bathroomRoutine: ['quick', 'average', 'private_bath'],
  shoesInside: ['shoes_off', 'prefer_off', 'shoes_on'],
  partnerStays: ['rarely', 'one_two', 'three_plus'],
  hostingFriends: ['quiet', 'dinners', 'love_hosting'],
  commonAreaAudio: ['headphones', 'low_volume', 'open_lively'],
  commonAreaStyle: ['minimal', 'cozy', 'flexible'],
  budgetFlex: ['strict', 'plus_150', 'plus_300'],
  moveInFlex: ['exact', 'two_weeks', 'one_month', 'flexible'],
  leaseLength: ['short', 'standard', 'long'],
};

const QM_HABIT_CLUSTERS: Partial<Record<QuickMatchHabitKey, string[][]>> = {
  alcohol420: [['neither'], ['social_drinks', '420_friendly', 'both_fine']],
  houseCommunication: [['direct', 'quick_text'], ['casual']],
};

const QM_HABIT_DETAIL: Record<QuickMatchHabitKey, string> = {
  wfhSchedule: 'Similar work-from-home rhythm',
  cookingHabits: 'Same kitchen & cooking vibe',
  dishesRule: 'Same dishes & sink standard',
  sharedEssentials: 'Same approach to shared house basics',
  thermostatVibe: 'Same apartment temperature vibe',
  bathroomRoutine: 'Compatible bathroom routines',
  shoesInside: 'Same shoes-inside house rule',
  partnerStays: 'Aligned on partner overnight stays',
  hostingFriends: 'Same vibe on hosting friends',
  commonAreaAudio: 'Same common-area music & calls style',
  alcohol420: 'Aligned on drinks & 420 at home',
  commonAreaStyle: 'Same living room style',
  houseCommunication: 'Same way of handling house stuff',
  budgetFlex: 'Aligned on budget flexibility',
  moveInFlex: 'Aligned on move-in flexibility',
  leaseLength: 'Same lease length goal',
};

export function quickMatchHabitSim(key: QuickMatchHabitKey, x: string, y: string): number | null {
  if (x === y) return 1;
  if (x === 'flexible' || y === 'flexible' || x === 'varies' || y === 'varies') return 0.7;
  const ord = QM_HABIT_ORDINAL[key];
  if (ord) {
    const i = ord.indexOf(x), j = ord.indexOf(y);
    if (i < 0 || j < 0) return null;
    return clamp01(1 - Math.abs(i - j) / Math.max(1, ord.length - 1));
  }
  const cl = QM_HABIT_CLUSTERS[key];
  if (cl) {
    const ci = cl.findIndex((c) => c.includes(x)), cj = cl.findIndex((c) => c.includes(y));
    if (ci < 0 || cj < 0) return null;
    return ci === cj ? 0.75 : 0.2;
  }
  return null;
}

export function habitsSim(a: MatchProfile, b: MatchProfile): Sim {
  const sims: Array<{ label: string; s: number }> = [];
  for (const q of ['q1', 'q2', 'q3', 'q4', 'q5'] as QuizKey[]) {
    const x = a.quiz[q], y = b.quiz[q];
    if (!x || !y) continue;
    const s = quizQuestionSim(q, x, y);
    if (s !== null) sims.push({ label: QUIZ_DETAIL[q], s });
  }
  if (a.quickMatch && b.quickMatch) {
    for (const k of QUICK_MATCH_HABIT_KEYS) {
      const x = a.quickMatch[k], y = b.quickMatch[k];
      if (!x || !y) continue;
      const s = quickMatchHabitSim(k, x, y);
      if (s !== null) sims.push({ label: QM_HABIT_DETAIL[k], s });
    }
  }
  if (!sims.length) return { s: null };
  const s = sims.reduce((t, v) => t + v.s, 0) / sims.length;
  const best = [...sims].sort((m, n) => n.s - m.s)[0];
  return { s, detail: best.s >= 0.8 ? best.label : 'Different household habits' };
}

export function expensesSim(a: MatchProfile, b: MatchProfile): Sim {
  if (!a.expenses || !b.expenses) return { s: null };
  let total = 0, same = 0;
  for (const k of ['utilities', 'groceries', 'internet', 'cleaning'] as const) {
    if (a.expenses[k] && b.expenses[k]) { total++; if (a.expenses[k] === b.expenses[k]) same++; }
  }
  if (!total) return { s: null };
  const s = same / total;
  return { s, detail: s >= 0.75 ? 'Same approach to splitting household costs' : 'Different approaches to splitting costs' };
}

const CONFLICT_PAIRS = [['smoker', 'non_smoker'], ['pet_friendly', 'no_pets_tag'], ['early_bird', 'night_owl'], ['host_gatherings', 'rarely_guests']];
/** Interest tags; protected-characteristic tags (e.g. religious, cultural) are dropped before scoring. */
export function interestsSim(a: MatchProfile, b: MatchProfile): Sim {
  const keep = (t: string) => !mentionsProtectedCharacteristic(t.replace(/_/g, ' ')) && !isReligionRelatedTag(t);
  const ia = a.interests.filter(keep);
  const ib = b.interests.filter(keep);
  if (!ia.length || !ib.length) return { s: null };
  const setA = new Set(ia);
  const overlap = ib.filter((t) => setA.has(t));
  let s = overlap.length / Math.min(ia.length, ib.length);
  for (const [x, y] of CONFLICT_PAIRS) {
    if ((setA.has(x) && ib.includes(y)) || (setA.has(y) && ib.includes(x))) s -= 0.5;
  }
  s = clamp01(s);
  return { s, detail: overlap.length ? `${overlap.length} shared interest${overlap.length > 1 ? 's' : ''}` : undefined };
}

const SIM_FNS: Record<Category, (a: MatchProfile, b: MatchProfile, geo?: GeoHelpers) => Sim> = {
  location: locationSim,
  budget: budgetSim,
  sleep: sleepSim,
  cleanliness: cleanlinessSim,
  smoking: smokingSim,
  guests: guestsSim,
  noise: noiseSim,
  moveIn: moveInSim,
  pets: petsSim,
  habits: habitsSim,
  work: workSim,
  expenses: expensesSim,
  interests: interestsSim,
  transit: (a, b) => trainsSim(a.trains, b.trains),
  commuteArea: (a, b, geo) => commuteAreaSim(a, b, geo?.stationNeighborhoods),
};

/** Apply multipliers to base weights and renormalize to sum to 100. */
export function effectiveWeights(multipliers?: WeightMultipliers): Record<Category, number> {
  const raw: Record<string, number> = {};
  let sum = 0;
  for (const c of CATEGORIES) {
    const m = multipliers?.[c];
    const mult = typeof m === 'number' && Number.isFinite(m) ? Math.max(0, m) : 1;
    raw[c] = BASE_WEIGHTS[c] * mult;
    sum += raw[c];
  }
  const out = {} as Record<Category, number>;
  for (const c of CATEGORIES) out[c] = sum > 0 ? (raw[c] / sum) * 100 : BASE_WEIGHTS[c];
  return out;
}

export interface ScoreOptions {
  /** Combined user-slider × learned multipliers for the viewer (a). */
  multipliers?: WeightMultipliers;
  geo?: GeoHelpers;
}

/**
 * Score `b` from `a`'s point of view. With no multipliers the score is
 * symmetric (every similarity function is symmetric).
 */
export function scoreMatch(a: MatchProfile, b: MatchProfile, opts: ScoreOptions = {}): MatchResult {
  const weights = effectiveWeights(opts.multipliers);
  const dealbreaker = findDealbreaker(a, b);
  const sims = CATEGORIES.map((c) => ({ c, ...SIM_FNS[c](a, b, opts.geo) }));
  const knownWeight = sims.reduce((t, x) => t + (x.s === null ? 0 : weights[x.c]), 0);
  const confidence = Math.round((knownWeight / 100) * 1000) / 1000;
  const categories: CategoryResult[] = sims.map((x) => ({
    category: x.c,
    similarity: x.s,
    weight: Math.round(weights[x.c] * 100) / 100,
    points: x.s === null || knownWeight === 0 ? 0 : (weights[x.c] * x.s * 100) / knownWeight,
    detail: x.detail,
  }));
  let score = knownWeight > 0 ? categories.reduce((t, c) => t + c.points, 0) : DECK.PRIOR_SCORE;
  if (dealbreaker) score = 0;
  const pet = roommatePetCheck(petFactsOfProfile(a), petFactsOfProfile(b));
  const petHard = pet.conflict && pet.hard;
  if (petHard) score = Math.min(score, PET_CONFLICT_CAP);
  score = Math.round(score * 10) / 10;
  for (const c of categories) c.points = Math.round(c.points * 100) / 100;
  let rankScore = dealbreaker ? 0 : Math.round((confidence * score + (1 - confidence) * DECK.PRIOR_SCORE) * 10) / 10;
  if (petHard) rankScore = Math.min(rankScore, PET_CONFLICT_CAP);
  return {
    score, confidence, rankScore, dealbreaker, categories,
    petConflict: petHard ? { label: PET_CONFLICT_LABEL, detail: pet.detail } : null,
    petNotes: pet.notes.length ? pet.notes : undefined,
  };
}

/** Similarity vector (only lifestyle categories) stored with learning signals. */
export function featureVector(result: MatchResult): Partial<Record<Category, number>> {
  const out: Partial<Record<Category, number>> = {};
  for (const c of result.categories) if (c.similarity !== null) out[c.category] = Math.round(c.similarity * 1000) / 1000;
  return out;
}
