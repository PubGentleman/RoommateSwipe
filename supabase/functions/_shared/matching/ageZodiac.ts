/**
 * Optional age-range and zodiac boosts — OWNER OVERRIDE of Legal R2
 * (Errol, Nov 30 2026, 5:35 PM ET). See build-report.md §"Deviation from Legal R2".
 *
 * Rules (enforced here and covered by tests/ageZodiac.test.ts):
 *  - One feature flag: MATCHING_FLAGS.ageZodiacOptIn (default ON = feature available).
 *  - Every user's own settings default OFF and count only after that user turns them on.
 *  - AGE: user-set preferred roommate age range. Soft, MUTUAL boost: only when each
 *    person is inside the other's range (so both must have set a range). Never hides
 *    or filters anyone. Age is derived from birthday ONLY for users who set a range.
 *  - ZODIAC: double opt-in per user (show + count) and only when BOTH people opted in.
 *  - Context (Legal Addendum A6, v1): renter↔renter peer matching ONLY. No host flow
 *    of any kind — browse-renters, Pi host recommendations, group claims, agent/company
 *    tools — and that includes live-in-host room listings for v1.
 *  - Every application of the age boost is logged (setOptInBoostLogger).
 *  - Zodiac is the sign the user PICKED (profiles.zodiac_sign_selected); it is never
 *    derived from birthday and never read from the legacy users.zodiac_sign column.
 *  - Capped: age ≤ AGE_BOOST_MAX points (learned multiplier clamped to [0, 1]),
 *    zodiac ≤ ZODIAC_BOOST_MAX points. Never applied when a dealbreaker fired.
 *  - Pi / AI never receives age, birthday or zodiac (pi.ts allowlist has no such field).
 *  - Lifestyle MatchProfile never carries these fields; they live in OptInExtras only.
 */
import type { MatchResult } from './scoring.ts';

export const MATCHING_FLAGS = {
  /** matching.ageZodiacOptIn — ON per owner decision; per-user settings still default OFF. */
  ageZodiacOptIn: true,
};

export const AGE_BOOST_MAX = 4;
export const ZODIAC_BOOST_MAX = 2;
export const OPT_IN_BOOST_TOTAL_MAX = AGE_BOOST_MAX + ZODIAC_BOOST_MAX;

/** 'host' covers every host-facing flow, live-in included (A6 v1): never boosted. */
export type OptInContext = 'peer' | 'host';

export interface OptInBoostLogEvent {
  kind: 'age_boost_applied' | 'zodiac_boost_applied';
  viewerId?: string;
  candidateId?: string;
  points: number;
  at: string;
}
let boostLogger: ((e: OptInBoostLogEvent) => void) | null = (e) => {
  // Default: structured console log (no ages, ranges or birthdays are logged).
  console.info('[matching.ageZodiacOptIn]', JSON.stringify(e));
};
/** Replace the logger (e.g. batch into matching_optin_boost_log). Pass null to silence in tests. */
export function setOptInBoostLogger(fn: ((e: OptInBoostLogEvent) => void) | null) { boostLogger = fn; }

export interface OptInExtras {
  /** Present only when the user turned the age range on. */
  ageRange?: { min: number; max: number };
  /** Derived from birthday only when ageRange is set. */
  age?: number;
  /** Present only when the user opted in to BOTH showing and counting zodiac. */
  zodiacSign?: string;
}

export interface OptInSettings {
  ageRangeEnabled: boolean;
  preferredAgeMin?: number;
  preferredAgeMax?: number;
  zodiacShow: boolean;
  zodiacCount: boolean;
}

export const DEFAULT_OPT_IN_SETTINGS: OptInSettings = { ageRangeEnabled: false, zodiacShow: false, zodiacCount: false };

export function optInSettingsFromRow(profile: Record<string, any> | null | undefined): OptInSettings {
  const p = profile || {};
  const min = Number(p.preferred_age_min);
  const max = Number(p.preferred_age_max);
  return {
    ageRangeEnabled: p.age_range_opt_in === true,
    preferredAgeMin: Number.isFinite(min) && min > 0 ? min : undefined,
    preferredAgeMax: Number.isFinite(max) && max > 0 ? max : undefined,
    zodiacShow: p.zodiac_show_opt_in === true,
    zodiacCount: p.zodiac_count_opt_in === true,
  };
}

export function ageFromBirthday(birthday: unknown, now: Date = new Date()): number | undefined {
  if (typeof birthday !== 'string' || !birthday) return undefined;
  const d = new Date(birthday);
  if (isNaN(d.getTime())) return undefined;
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
  return age >= 18 && age < 120 ? age : undefined;
}

/**
 * Build extras from DB rows. Returns {} when the flag is off or the user has not
 * opted in, and never reads the birthday of a user without an enabled range.
 */
export function optInExtrasFromRows(
  userRow: Record<string, any> | null | undefined,
  profileRow: Record<string, any> | null | undefined,
  now: Date = new Date(),
  flags = MATCHING_FLAGS,
): OptInExtras {
  if (!flags.ageZodiacOptIn) return {};
  const u = userRow || {};
  const embedded = Array.isArray(u.profile) ? u.profile[0] : u.profile;
  const settings = optInSettingsFromRow(profileRow || embedded);
  const out: OptInExtras = {};
  if (settings.ageRangeEnabled && settings.preferredAgeMin && settings.preferredAgeMax && settings.preferredAgeMin <= settings.preferredAgeMax) {
    out.ageRange = { min: Math.max(18, settings.preferredAgeMin), max: settings.preferredAgeMax };
    out.age = ageFromBirthday(u.birthday ?? (profileRow || embedded)?.birthday, now);
  }
  if (settings.zodiacShow && settings.zodiacCount) {
    // Self-selected sign only. Never computed from birthday (Addendum A6).
    const sign = (profileRow || embedded)?.zodiac_sign_selected;
    if (typeof sign === 'string' && ELEMENT[sign.toLowerCase()]) out.zodiacSign = sign.toLowerCase();
  }
  return out;
}

const ELEMENT: Record<string, 'fire' | 'earth' | 'air' | 'water'> = {
  aries: 'fire', leo: 'fire', sagittarius: 'fire',
  taurus: 'earth', virgo: 'earth', capricorn: 'earth',
  gemini: 'air', libra: 'air', aquarius: 'air',
  cancer: 'water', scorpio: 'water', pisces: 'water',
};
const COMPLEMENT: Record<string, string> = { fire: 'air', air: 'fire', earth: 'water', water: 'earth' };

export interface OptInBoost {
  agePoints: number;
  zodiacPoints: number;
  total: number;
  reasons: string[];
}

export const NO_BOOST: OptInBoost = { agePoints: 0, zodiacPoints: 0, total: 0, reasons: [] };

export function optInBoost(
  a: OptInExtras,
  b: OptInExtras,
  opts: { context: OptInContext; ageWeight?: number; flags?: typeof MATCHING_FLAGS; viewerId?: string; candidateId?: string } = { context: 'peer' },
): OptInBoost {
  const flags = opts.flags ?? MATCHING_FLAGS;
  if (!flags.ageZodiacOptIn || opts.context !== 'peer') return NO_BOOST;
  const w = Math.max(0, Math.min(1, opts.ageWeight ?? 1));
  let agePoints = 0;
  let zodiacPoints = 0;
  const reasons: string[] = [];
  if (a.ageRange && b.ageRange && a.age !== undefined && b.age !== undefined) {
    const aInB = a.age >= b.ageRange.min && a.age <= b.ageRange.max;
    const bInA = b.age >= a.ageRange.min && b.age <= a.ageRange.max;
    if (aInB && bInA) {
      agePoints = Math.round(AGE_BOOST_MAX * w * 10) / 10;
      if (agePoints > 0) reasons.push('You are each inside the other\u2019s preferred age range');
    }
  }
  if (a.zodiacSign && b.zodiacSign) {
    const ea = ELEMENT[a.zodiacSign];
    const eb = ELEMENT[b.zodiacSign];
    if (ea && eb && (ea === eb || COMPLEMENT[ea] === eb)) {
      zodiacPoints = ZODIAC_BOOST_MAX;
      reasons.push('Your zodiac signs are a good fit (you both chose to count this)');
    }
  }
  const total = Math.min(OPT_IN_BOOST_TOTAL_MAX, agePoints + zodiacPoints);
  const at = new Date().toISOString();
  if (agePoints > 0) boostLogger?.({ kind: 'age_boost_applied', viewerId: opts.viewerId, candidateId: opts.candidateId, points: agePoints, at });
  if (zodiacPoints > 0) boostLogger?.({ kind: 'zodiac_boost_applied', viewerId: opts.viewerId, candidateId: opts.candidateId, points: zodiacPoints, at });
  return { agePoints, zodiacPoints, total, reasons };
}

/** Apply a boost to a lifestyle result. Never applies over a dealbreaker; never reduces a score. */
export function applyOptInBoost(result: MatchResult, boost: OptInBoost): MatchResult & { optInBoost: OptInBoost } {
  if (result.dealbreaker || boost.total <= 0) return { ...result, optInBoost: NO_BOOST };
  return {
    ...result,
    score: Math.min(100, Math.round((result.score + boost.total) * 10) / 10),
    rankScore: Math.min(100, Math.round((result.rankScore + boost.total) * 10) / 10),
    optInBoost: boost,
  };
}

/** Host flows never get the boost in v1 (A6), live-in hosts included. */
export function optInContextForListing(_listing?: unknown): OptInContext {
  return 'host';
}

export const ZODIAC_SIGNS_SELECTABLE = Object.keys(ELEMENT);
