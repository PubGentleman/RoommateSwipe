/**
 * Pi Matchmaker — Opt-in Fair Housing–safe skip-pattern learning (Dec 28 2026).
 *
 * Strictly gated on `pi_chat_learning_opt_in === true`:
 * - When opt-in is false or unset, NO swipe signals are recorded, persisted, or used to adjust rankings or questions.
 * - Allow-listed household & logistics signals ONLY: budget, moveInDate, neighborhood/borough,
 *   smoking, pets, cleanliness, sleepSchedule, noiseTolerance.
 * - STRICT NYC FAIR HOUSING: NEVER reads, stores, or learns from age, gender, race, religion,
 *   family status, disability, nationality, source of income, occupation, what_i_do, zodiac, or birthday.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export type PiSwipeAction = 'pass' | 'like';

/** Strictly allow-listed Fair Housing–safe household/logistics snapshot of a swiped card. */
export interface SafeSwipeTraitSnapshot {
  budget?: number;
  moveInDate?: string;
  neighborhood?: string;
  borough?: string;
  smoking?: string;
  pets?: string;
  cleanliness?: string;
  sleepSchedule?: string;
  noiseTolerance?: string;
}

export interface PiSwipeSignal {
  action: PiSwipeAction;
  at: number;
  traits: SafeSwipeTraitSnapshot;
}

export interface PiSkipAdjustmentResult {
  enabled: boolean;
  /** Bounded score nudge in [-8, +8] points so Pi refines without overriding core match scores. */
  delta: number;
  /** Optional short Fair Housing–safe reason. */
  reason?: string;
}

export interface PiSkipTraitHints {
  /** Ranked list of safe trait keys where the user has strong pass patterns. */
  topPassTraits: Array<'budget' | 'moveIn' | 'smoking' | 'pets' | 'cleanliness' | 'sleepSchedule' | 'noiseTolerance' | 'neighborhood'>;
  passCount: number;
  likeCount: number;
}

const MAX_SIGNALS = 40;
const MAX_DELTA = 8;

export const piSkipSignalsKey = (userId: string) => `@rhome/pi_skip_signals:${userId}`;

const BOROUGH_RE: Array<[RegExp, string]> = [
  [/\b(brooklyn|williamsburg|bushwick|bed[- ]?stuy|crown heights|park slope|greenpoint|dumbo|fort greene|prospect|cobble hill|carroll gardens|flatbush|sunset park|bay ridge|clinton hill|boerum hill)\b/i, 'brooklyn'],
  [/\b(manhattan|east village|west village|soho|tribeca|chelsea|hell'?s kitchen|midtown|upper east|upper west|harlem|washington heights|inwood|lower east|les|ues|uws|gramercy|murray hill|kips bay|financial district|fidi|nolita|chinatown)\b/i, 'manhattan'],
  [/\b(queens|astoria|long island city|lic|sunnyside|woodside|jackson heights|forest hills|ridgewood|flushing|jamaica|elmhurst)\b/i, 'queens'],
  [/\b(bronx|mott haven|riverdale|fordham|pelham|concourse|kingsbridge|morris park)\b/i, 'bronx'],
  [/\b(staten island|st\.? george)\b/i, 'staten_island'],
];

function inferBorough(neighborhood?: string | null): string | undefined {
  if (!neighborhood) return undefined;
  for (const [re, b] of BOROUGH_RE) {
    if (re.test(neighborhood)) return b;
  }
  return undefined;
}

function normNum(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return Math.round(v);
  if (typeof v === 'string') {
    const cleaned = v.replace(/[^0-9.]/g, '');
    const n = Number(cleaned);
    if (Number.isFinite(n) && n > 0) return Math.round(n);
  }
  return undefined;
}

function normStr(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim().toLowerCase();
  return t.length ? t : undefined;
}

/**
 * Extract ONLY allow-listed Fair Housing–safe household/logistics fields from any card shape.
 * Explicitly ignores occupation, age, gender, race, religion, family status, disability,
 * nationality, source of income, zodiac, birthday, and free-text bios.
 */
export function extractSafeSwipeSignal(card: Record<string, any> | null | undefined): SafeSwipeTraitSnapshot {
  if (!card || typeof card !== 'object') return {};
  const pd = card.profileData && typeof card.profileData === 'object' ? card.profileData : {};
  const prefs = pd.preferences && typeof pd.preferences === 'object' ? pd.preferences : {};
  const ls = card.lifestyle && typeof card.lifestyle === 'object' ? card.lifestyle : {};
  const pr = card.preferences && typeof card.preferences === 'object' ? card.preferences : {};

  const budget =
    normNum(card.budgetMax) ??
    normNum(card.budget_max) ??
    normNum(card.budget) ??
    normNum(pd.budget) ??
    normNum(pd.budget_max);

  const moveInDate =
    normStr(card.moveInDate) ??
    normStr(card.move_in_date) ??
    normStr(pr.moveInDate) ??
    normStr(prefs.moveInDate);

  const neighborhood =
    normStr(card.neighborhood) ??
    normStr(pr.location) ??
    normStr(pd.neighborhood) ??
    (Array.isArray(card.preferred_neighborhoods) ? normStr(card.preferred_neighborhoods[0]) : undefined);

  const borough = normStr(card.borough) ?? inferBorough(neighborhood);

  const rawSmoking = card.smoking ?? prefs.smoking ?? ls.smoking;
  const smoking =
    rawSmoking === true ? 'yes'
    : rawSmoking === false ? 'no'
    : normStr(rawSmoking);

  const rawPets = card.pets ?? prefs.pets ?? ls.pets;
  const pets =
    rawPets === true ? 'have_pets'
    : rawPets === false ? 'no_pets'
    : normStr(rawPets);

  const rawClean = card.cleanliness ?? prefs.cleanliness ?? ls.cleanliness;
  const cleanliness = rawClean !== undefined && rawClean !== null ? String(rawClean).trim().toLowerCase() : undefined;

  const sleepSchedule = normStr(card.sleepSchedule ?? prefs.sleepSchedule ?? ls.sleepSchedule);

  const rawNoise = card.noiseTolerance ?? prefs.noiseTolerance ?? ls.noiseTolerance;
  const noiseTolerance = rawNoise !== undefined && rawNoise !== null ? String(rawNoise).trim().toLowerCase() : undefined;

  const out: SafeSwipeTraitSnapshot = {};
  if (budget !== undefined) out.budget = budget;
  if (moveInDate) out.moveInDate = moveInDate;
  if (neighborhood) out.neighborhood = neighborhood;
  if (borough) out.borough = borough;
  if (smoking) out.smoking = smoking;
  if (pets) out.pets = pets;
  if (cleanliness) out.cleanliness = cleanliness;
  if (sleepSchedule) out.sleepSchedule = sleepSchedule;
  if (noiseTolerance) out.noiseTolerance = noiseTolerance;
  return out;
}

/**
 * Pure append of a swipe signal. Strictly gated on `piChatLearningOptIn === true`.
 * When opt-in is false/undefined, returns the existing array unchanged (never records).
 */
export function recordPiSwipeSignal(
  existing: readonly PiSwipeSignal[],
  card: Record<string, any> | null | undefined,
  action: PiSwipeAction,
  piChatLearningOptIn: boolean | null | undefined,
  now = Date.now(),
): PiSwipeSignal[] {
  if (piChatLearningOptIn !== true) return [...existing];
  const traits = extractSafeSwipeSignal(card);
  if (Object.keys(traits).length === 0) return [...existing];
  const next = [...existing, { action, at: now, traits }];
  return next.length > MAX_SIGNALS ? next.slice(next.length - MAX_SIGNALS) : next;
}

/**
 * Compute a bounded Fair Housing–safe ranking adjustment in [-8, +8] for a candidate card.
 * Strictly gated on `piChatLearningOptIn === true`; returns delta 0 when opt-in is off or signals < 3.
 */
export function computePiSkipAdjustments(
  card: Record<string, any> | null | undefined,
  signals: readonly PiSwipeSignal[],
  piChatLearningOptIn: boolean | null | undefined,
): PiSkipAdjustmentResult {
  if (piChatLearningOptIn !== true || !signals || signals.length < 3) {
    return { enabled: false, delta: 0 };
  }
  const traits = extractSafeSwipeSignal(card);
  let raw = 0;
  let topReason: string | undefined;
  let topAbs = 0;

  // 1. Budget band affinity
  if (traits.budget !== undefined) {
    const likedBudgets = signals.filter((s) => s.action === 'like' && s.traits.budget).map((s) => s.traits.budget!);
    const passedBudgets = signals.filter((s) => s.action === 'pass' && s.traits.budget).map((s) => s.traits.budget!);
    if (passedBudgets.length >= 2) {
      const avgPass = passedBudgets.reduce((a, b) => a + b, 0) / passedBudgets.length;
      const avgLike = likedBudgets.length ? likedBudgets.reduce((a, b) => a + b, 0) / likedBudgets.length : null;
      if (avgLike !== null && Math.abs(avgPass - avgLike) >= 250) {
        const distLike = Math.abs(traits.budget - avgLike);
        const distPass = Math.abs(traits.budget - avgPass);
        const step = distLike < distPass ? 2.5 : -2.5;
        raw += step;
        if (Math.abs(step) > topAbs) {
          topAbs = Math.abs(step);
          topReason = step > 0 ? 'Matches your budget pattern' : undefined;
        }
      }
    }
  }

  // 2. Categorical safe household/logistics affinities (neighborhood, borough, smoking, pets, cleanliness, sleep, noise)
  const catKeys: Array<{ key: keyof SafeSwipeTraitSnapshot; weight: number; label: string }> = [
    { key: 'neighborhood', weight: 2.5, label: 'Matches areas you like' },
    { key: 'borough', weight: 1.5, label: 'Matches your preferred borough' },
    { key: 'smoking', weight: 2.0, label: 'Matches your smoking pattern' },
    { key: 'pets', weight: 2.0, label: 'Matches your pet preference pattern' },
    { key: 'cleanliness', weight: 1.5, label: 'Matches your tidiness pattern' },
    { key: 'sleepSchedule', weight: 1.5, label: 'Matches your schedule pattern' },
    { key: 'noiseTolerance', weight: 1.5, label: 'Matches your home-noise pattern' },
  ];

  for (const { key, weight, label } of catKeys) {
    const val = traits[key];
    if (!val || typeof val !== 'string') continue;
    let likes = 0;
    let passes = 0;
    for (const s of signals) {
      if (s.traits[key] === val) {
        if (s.action === 'like') likes += 1;
        else passes += 1;
      }
    }
    const total = likes + passes;
    if (total < 2) continue;
    const balance = (likes - passes) / total; // -1 .. +1
    const step = balance * weight;
    raw += step;
    if (Math.abs(step) > topAbs && step > 0.5) {
      topAbs = Math.abs(step);
      topReason = label;
    }
  }

  const delta = Math.max(-MAX_DELTA, Math.min(MAX_DELTA, Math.round(raw * 10) / 10));
  return { enabled: true, delta, reason: topReason };
}

/**
 * Summarize which Fair Housing–safe traits are driving passes, so Pi's smart question
 * selector can ask the most useful follow-up question from the vetted 24-question library.
 * Strictly gated on `piChatLearningOptIn === true`.
 */
export function getPiSkipTraitHints(
  signals: readonly PiSwipeSignal[],
  piChatLearningOptIn: boolean | null | undefined,
): PiSkipTraitHints {
  if (piChatLearningOptIn !== true || !signals?.length) {
    return { topPassTraits: [], passCount: 0, likeCount: 0 };
  }
  const passes = signals.filter((s) => s.action === 'pass');
  const likes = signals.filter((s) => s.action === 'like');
  const counts: Record<PiSkipTraitHints['topPassTraits'][number], number> = {
    budget: 0,
    moveIn: 0,
    smoking: 0,
    pets: 0,
    cleanliness: 0,
    sleepSchedule: 0,
    noiseTolerance: 0,
    neighborhood: 0,
  };
  for (const s of passes) {
    if (s.traits.budget !== undefined) counts.budget += 1;
    if (s.traits.moveInDate) counts.moveIn += 1;
    if (s.traits.smoking) counts.smoking += 1;
    if (s.traits.pets) counts.pets += 1;
    if (s.traits.cleanliness) counts.cleanliness += 1;
    if (s.traits.sleepSchedule) counts.sleepSchedule += 1;
    if (s.traits.noiseTolerance) counts.noiseTolerance += 1;
    if (s.traits.neighborhood) counts.neighborhood += 1;
  }
  const topPassTraits = (Object.entries(counts) as Array<[PiSkipTraitHints['topPassTraits'][number], number]>)
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k);
  return { topPassTraits, passCount: passes.length, likeCount: likes.length };
}

// ---- In-memory + AsyncStorage cache per user (strictly opt-in gated) ----
const memSignals = new Map<string, PiSwipeSignal[]>();

export function getCachedPiSkipSignals(userId: string | null | undefined): PiSwipeSignal[] {
  if (!userId) return [];
  return memSignals.get(userId) ?? [];
}

export async function loadPiSkipSignals(
  userId: string | null | undefined,
  piChatLearningOptIn: boolean | null | undefined,
): Promise<PiSwipeSignal[]> {
  if (!userId || piChatLearningOptIn !== true) return [];
  try {
    const raw = await AsyncStorage.getItem(piSkipSignalsKey(userId));
    const parsed = raw ? JSON.parse(raw) : [];
    const list: PiSwipeSignal[] = Array.isArray(parsed) ? parsed.slice(-MAX_SIGNALS) : [];
    memSignals.set(userId, list);
    return list;
  } catch {
    return memSignals.get(userId) ?? [];
  }
}

export async function persistPiSwipeSignal(
  userId: string | null | undefined,
  card: Record<string, any> | null | undefined,
  action: PiSwipeAction,
  piChatLearningOptIn: boolean | null | undefined,
): Promise<PiSwipeSignal[]> {
  if (!userId || piChatLearningOptIn !== true) return [];
  const current = memSignals.get(userId) ?? [];
  const next = recordPiSwipeSignal(current, card, action, true);
  memSignals.set(userId, next);
  try {
    await AsyncStorage.setItem(piSkipSignalsKey(userId), JSON.stringify(next));
  } catch {
    /* ignore storage errors */
  }
  return next;
}

export async function clearPiSkipSignals(userId: string | null | undefined): Promise<void> {
  if (!userId) return;
  memSignals.delete(userId);
  try {
    await AsyncStorage.removeItem(piSkipSignalsKey(userId));
  } catch {
    /* ignore */
  }
}
