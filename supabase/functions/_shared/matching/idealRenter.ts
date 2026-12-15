/**
 * Ideal-renter preferences for NON-live-in listings (matching gaps item 4, Dec 15 2026). Stored in listings.ideal_renter_prefs (jsonb, draft 193).
 * Optional. They feed the renter's "Apartment fit" score and the host-side ranking (never a filter: nobody is hidden for missing one).
 *
 * Vocabulary is the existing lifestyle questions renters already answer (profiles.noise_tolerance, work_location / wfh_days /
 * home_during_day, smoking, guests, cleanliness, sleep_schedule). Pets are NOT here: the listing's pet policy (listings.pet_policy)
 * is the one source of truth and is already a dealbreaker-level check (pets.ts).
 *
 * FAIR HOUSING (hard rule): only the allow-listed lifestyle keys below can ever be stored or scored. Protected classes are never
 * preferences: race, color, religion, national origin / citizenship, sex / gender (incl. identity and orientation), familial status /
 * children / pregnancy, disability, age, marital status, military status and lawful source of income (vouchers, Section 8).
 * sanitizeIdealRenterPrefs() drops every other key, and tests/matchingGaps1215.test.ts fails if a protected key is ever accepted.
 * Pure, no imports, runs in Deno too.
 */

export type GuestsMax = 'rarely' | 'occasionally' | 'frequently';
export type SleepPref = 'early' | 'night';

export interface IdealRenterPrefs {
  /** Quiet home: renters who prefer a quiet place (noise tolerance 1-3) fit best. */
  quiet?: boolean;
  /** Work-from-home friendly: renters who work from home or hybrid fit best (others are not penalized much). */
  wfhFriendly?: boolean;
  /** Non-smoker. */
  nonSmoker?: boolean;
  /** Most guests the household is comfortable with. */
  guestsMax?: GuestsMax;
  /** Minimum cleanliness (1-5, the renter's own rating). */
  cleanlinessMin?: 1 | 2 | 3 | 4 | 5;
  /** Sleep schedule. */
  sleep?: SleepPref;
}

/** The only keys that can be stored (camelCase in jsonb). */
export const IDEAL_RENTER_PREF_KEYS = ['quiet', 'wfhFriendly', 'nonSmoker', 'guestsMax', 'cleanlinessMin', 'sleep'] as const;

/** Never accepted as a key or a value, in any spelling. */
export const PROTECTED_PREF_TERMS = [
  'race', 'color', 'colour', 'ethnic', 'religion', 'religious', 'national', 'origin', 'citizen', 'immigra', 'sex', 'gender', 'orientation',
  'familial', 'family', 'children', 'kids', 'pregnan', 'disab', 'handicap', 'age', 'marital', 'married', 'military', 'veteran',
  'income', 'voucher', 'section8', 'section_8', 'subsid',
];

export const IDEAL_RENTER_LABELS: Record<keyof IdealRenterPrefs, string> = {
  quiet: 'Quiet home', wfhFriendly: 'Work-from-home friendly', nonSmoker: 'Non-smoker', guestsMax: 'Guests', cleanlinessMin: 'Tidy', sleep: 'Sleep schedule',
};

export const GUESTS_MAX_OPTIONS: ReadonlyArray<{ value: GuestsMax; label: string }> = [
  { value: 'rarely', label: 'Rarely' }, { value: 'occasionally', label: 'Occasionally' }, { value: 'frequently', label: 'Often is fine' },
];
export const SLEEP_PREF_OPTIONS: ReadonlyArray<{ value: SleepPref; label: string }> = [
  { value: 'early', label: 'Early bird' }, { value: 'night', label: 'Night owl' },
];

/** Allow-list copy: unknown keys, protected terms and bad values are dropped. Always returns a plain object (possibly empty). */
export function sanitizeIdealRenterPrefs(raw: unknown): IdealRenterPrefs {
  const out: IdealRenterPrefs = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;
  if (typeof r.quiet === 'boolean') out.quiet = r.quiet;
  if (typeof r.wfhFriendly === 'boolean') out.wfhFriendly = r.wfhFriendly;
  if (typeof r.nonSmoker === 'boolean') out.nonSmoker = r.nonSmoker;
  if (r.guestsMax === 'rarely' || r.guestsMax === 'occasionally' || r.guestsMax === 'frequently') out.guestsMax = r.guestsMax;
  const c = Number(r.cleanlinessMin);
  if (r.cleanlinessMin != null && Number.isInteger(c) && c >= 1 && c <= 5) out.cleanlinessMin = c as IdealRenterPrefs['cleanlinessMin'];
  if (r.sleep === 'early' || r.sleep === 'night') out.sleep = r.sleep;
  // false booleans carry no preference: keep the stored object minimal.
  for (const k of ['quiet', 'wfhFriendly', 'nonSmoker'] as const) if (out[k] === false) delete out[k];
  return out;
}

/** True when a key (or free-text label) mentions a protected class. Used by tests and the SQL check's mirror. */
export function mentionsProtectedClass(s: string): boolean {
  const t = String(s).toLowerCase().replace(/[^a-z0-9_]/g, '');
  return PROTECTED_PREF_TERMS.some((p) => t.includes(p.replace(/[^a-z0-9_]/g, '')));
}

export function hasIdealRenterPrefs(p: IdealRenterPrefs | null | undefined): boolean {
  return !!p && Object.keys(sanitizeIdealRenterPrefs(p)).length > 0;
}

/** "Quiet home · Non-smoker · Guests: rarely" for cards and the Pi payload. */
export function idealRenterSummary(p: IdealRenterPrefs | null | undefined): string {
  const s = sanitizeIdealRenterPrefs(p);
  const parts: string[] = [];
  if (s.quiet) parts.push('Quiet home');
  if (s.wfhFriendly) parts.push('WFH-friendly');
  if (s.nonSmoker) parts.push('Non-smoker');
  if (s.guestsMax) parts.push(`Guests: ${GUESTS_MAX_OPTIONS.find((o) => o.value === s.guestsMax)?.label.toLowerCase()}`);
  if (s.cleanlinessMin) parts.push(`Tidy (${s.cleanlinessMin}+ of 5)`);
  if (s.sleep) parts.push(s.sleep === 'early' ? 'Early bird' : 'Night owl');
  return parts.join(' · ');
}

/** The renter's own lifestyle answers (allow-listed, no protected trait). */
export interface RenterLifestyle {
  noiseTolerance?: number | null;
  workLocation?: string | null;
  wfhDays?: number | null;
  homeDuringDay?: boolean | null;
  smoking?: boolean | string | null;
  guests?: string | null;
  cleanliness?: number | null;
  sleepSchedule?: string | null;
}

export function lifestyleFromRow(row: Record<string, any> | null | undefined): RenterLifestyle {
  const r = row ?? {};
  const n = (v: any) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  return {
    noiseTolerance: n(r.noise_tolerance ?? r.noiseTolerance),
    workLocation: r.work_location ?? r.workLocation ?? null,
    wfhDays: n(r.wfh_days ?? r.wfhDays),
    homeDuringDay: typeof (r.home_during_day ?? r.homeDuringDay) === 'boolean' ? (r.home_during_day ?? r.homeDuringDay) : null,
    smoking: r.smoking ?? null,
    guests: r.guests ?? r.guest_policy ?? r.guestPolicy ?? null,
    cleanliness: n(r.cleanliness),
    sleepSchedule: r.sleep_schedule ?? r.sleepSchedule ?? null,
  };
}

// (array form: the plan-limit lint in tests/planConsistency flags object literals keyed 'none: <n>')
const GUEST_LEVEL: Record<string, number> = Object.fromEntries([['none', 0], ['never', 0], ['rarely', 1], ['occasionally', 2], ['sometimes', 2], ['often', 3], ['frequently', 3]]);
const smokes = (v: RenterLifestyle['smoking']): boolean | null => {
  if (typeof v === 'boolean') return v;
  const s = String(v ?? '').toLowerCase();
  if (!s) return null;
  if (s === 'no' || s === 'never' || s === 'false' || s === 'non_smoker') return false;
  if (s === 'yes' || s === 'true' || s === 'only_outside' || s === 'outside' || s === 'sometimes' || s === 'socially') return true;
  return null;
};
const sleepKind = (v: unknown): SleepPref | 'flexible' | null => {
  const s = String(v ?? '').toLowerCase();
  if (!s) return null;
  if (s.includes('early')) return 'early';
  if (s.includes('night') || s.includes('late')) return 'night';
  if (s.includes('flex')) return 'flexible';
  return null;
};

export interface IdealPart { key: keyof IdealRenterPrefs; score: number; text: string }

/**
 * How well a renter's lifestyle fits a listing's ideal-renter preferences. Unknown renter answers are skipped (never count against them).
 * Returns null when nothing could be compared.
 */
export function idealRenterFit(prefsRaw: IdealRenterPrefs | null | undefined, life: RenterLifestyle): { score: number; parts: IdealPart[] } | null {
  const p = sanitizeIdealRenterPrefs(prefsRaw);
  const parts: IdealPart[] = [];
  if (p.quiet && life.noiseTolerance != null) {
    const nt = life.noiseTolerance;
    parts.push({ key: 'quiet', score: nt <= 3 ? 1 : nt === 4 ? 0.5 : 0.2, text: nt <= 3 ? 'Likes a quiet home' : 'Fine with noise (quiet home wanted)' });
  }
  if (p.wfhFriendly) {
    const wl = String(life.workLocation ?? '');
    const wfh = wl === 'wfh_fulltime' || wl === 'hybrid' || wl === 'wfh' || (life.wfhDays ?? 0) >= 2;
    if (wl || life.wfhDays != null) parts.push({ key: 'wfhFriendly', score: wfh ? 1 : 0.7, text: wfh ? 'Works from home' : 'Works outside the home' });
  }
  if (p.nonSmoker) {
    const s = smokes(life.smoking);
    if (s !== null) parts.push({ key: 'nonSmoker', score: s ? 0 : 1, text: s ? 'Smokes (non-smoker wanted)' : 'Non-smoker' });
  }
  if (p.guestsMax && life.guests) {
    const have = GUEST_LEVEL[String(life.guests).toLowerCase()];
    const max = GUEST_LEVEL[p.guestsMax];
    if (have != null) parts.push({ key: 'guestsMax', score: have <= max ? 1 : have - max === 1 ? 0.5 : 0, text: have <= max ? 'Guest habits fit' : 'Has guests more often' });
  }
  if (p.cleanlinessMin && life.cleanliness != null) {
    const c = life.cleanliness > 5 ? Math.round(life.cleanliness / 2) : life.cleanliness;
    parts.push({ key: 'cleanlinessMin', score: c >= p.cleanlinessMin ? 1 : c === p.cleanlinessMin - 1 ? 0.5 : 0, text: c >= p.cleanlinessMin ? 'Tidy' : 'Less tidy than wanted' });
  }
  if (p.sleep) {
    const k = sleepKind(life.sleepSchedule);
    if (k) parts.push({ key: 'sleep', score: k === p.sleep ? 1 : k === 'flexible' ? 0.8 : 0.3, text: k === p.sleep ? (k === 'early' ? 'Early bird' : 'Night owl') : k === 'flexible' ? 'Flexible schedule' : 'Different sleep schedule' });
  }
  if (!parts.length) return null;
  return { score: parts.reduce((a, b) => a + b.score, 0) / parts.length, parts };
}
