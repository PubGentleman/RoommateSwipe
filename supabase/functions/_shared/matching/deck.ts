import { DECK } from './config.ts';
import type { MatchProfile } from './profile.ts';
import { scoreMatch, type MatchResult, type ScoreOptions } from './scoring.ts';
import { passesHardFilters, type DeckFilters } from './filters.ts';
import { learnedBase, type RankerModel } from './ranker.ts';
import { optInBoost, applyOptInBoost, type OptInExtras, type OptInBoost } from './ageZodiac.ts';

export interface SwipeRecord {
  recipient_id: string;
  action: string; // like | super_like | super_interest | pass
  created_at?: string;
}

export type DeckStage = 'normal' | 'expanded' | 'recycled';

/**
 * Ids that must not appear in the deck at a given stage.
 * - liked / super-liked / matched / blocked: never shown again.
 * - passed: hidden; in the user-triggered 'recycled' stage ("look again") a
 *   pass is eligible only once PASS_COOLDOWN_DAYS (14) have elapsed since the
 *   latest pass. Stages are never entered automatically.
 */
export function buildExclusionSet(params: {
  userId: string;
  blockedIds: string[];
  swipes: SwipeRecord[];
  matchedIds?: string[];
  stage: DeckStage;
  now?: Date;
  cooldownDays?: number;
}): Set<string> {
  const now = (params.now ?? new Date()).getTime();
  const cooldownMs = (params.cooldownDays ?? DECK.PASS_COOLDOWN_DAYS) * 86400000;
  const out = new Set<string>([params.userId, ...params.blockedIds, ...(params.matchedIds ?? [])]);
  for (const s of params.swipes) {
    if (s.action !== 'pass') { out.add(s.recipient_id); continue; }
    if (params.stage !== 'recycled') { out.add(s.recipient_id); continue; }
    const t = s.created_at ? new Date(s.created_at).getTime() : now; // unknown date ⇒ treat as recent
    if (now - t < cooldownMs) out.add(s.recipient_id);
  }
  // A later like overrides an earlier pass.
  return out;
}

/** Profile completeness 0..1 for cold start (lifestyle fields + photo + bio; nothing protected). */
export function completeness(p: MatchProfile): number {
  const checks = [
    (p.photoCount ?? 0) > 0, !!p.hasBio, !!p.budget, p.neighborhoods.length > 0 || !!p.city,
    !!p.sleep, p.cleanliness !== undefined, !!p.smoking, p.petsOwn !== undefined || p.petsAccept !== undefined,
    p.guests !== undefined, !!p.moveIn, Object.keys(p.quiz).length >= 3,
  ];
  return checks.filter(Boolean).length / checks.length;
}

/** Deterministic PRNG (mulberry32) seeded from a string. */
export function seededRandom(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface RankedCandidate<T> {
  item: T;
  profile: MatchProfile;
  match: MatchResult;
  rank: number;
  explore: boolean;
  /** Which layer-2 source produced the base: learned model, cosine cold start, or rules only. */
  source: 'model' | 'cosine' | 'rules';
  optInBoost: OptInBoost;
}

/**
 * Three layers:
 *  1. Hard filters (dealbreakers, the user's explicit budget/area/move-in filters).
 *  2. Learned ranker (logistic regression trained offline) or cosine cold start,
 *     blended with the deterministic score; completeness/responsiveness/recency.
 *     Explore/exploit with a seeded RNG gives new / low-confidence profiles a share.
 *  3. Explanations happen after ranking (explain.ts), from allowlisted fields only.
 * Below-threshold matches are dropped (never used to pad a short deck), and
 * anything in `sessionSeen` is never shown again in the same session.
 */
export function rankDeck<T>(params: {
  viewer: MatchProfile;
  candidates: Array<{ item: T; profile: MatchProfile; recency?: number; extras?: OptInExtras }>;
  signalCount: number;
  scoreOptions?: ScoreOptions;
  seed: string;
  epsilon?: number;
  filters?: DeckFilters;
  model?: RankerModel | null;
  allowSyntheticModel?: boolean;
  viewerExtras?: OptInExtras;
  minScore?: number;
  sessionSeen?: Set<string>;
}): RankedCandidate<T>[] {
  const cold = params.signalCount < DECK.COLD_START_SIGNALS;
  const eps = params.epsilon ?? (cold ? DECK.EPSILON_COLD : DECK.EPSILON);
  const minScore = params.minScore ?? DECK.MIN_SCORE;
  const scored: RankedCandidate<T>[] = [];
  for (const c of params.candidates) {
    if (params.sessionSeen?.has(c.profile.id)) continue;
    if (!passesHardFilters(params.viewer, c.profile, params.filters)) continue;
    const raw = scoreMatch(params.viewer, c.profile, params.scoreOptions);
    if (raw.dealbreaker) continue;
    const boost = optInBoost(params.viewerExtras ?? {}, c.extras ?? {}, {
      context: 'peer', ageWeight: params.model?.ageBoostWeight, viewerId: params.viewer.id, candidateId: c.profile.id,
    });
    const match = applyOptInBoost(raw, boost);
    // Threshold on the confidence-shrunk score: unknown data is not "bad", but a
    // well-known poor fit is never used as filler.
    if (match.rankScore < minScore) continue;
    const learned = learnedBase(params.viewer, c.profile, raw, params.model, { allowSynthetic: params.allowSyntheticModel });
    const base = Math.min(100, learned.base + boost.total);
    const comp = completeness(c.profile) * 100;
    // NULL / missing / non-finite response rate = no data yet -> neutral 0.5 prior (never a perfect 1.0).
    const rr = c.profile.responseRate;
    const responsive = (typeof rr === 'number' && Number.isFinite(rr) ? Math.min(1, Math.max(0, rr)) : 0.5) * 100;
    const recency = (c.recency ?? 1) * 100;
    const rank = cold
      ? 0.6 * base + 0.2 * comp + 0.1 * responsive + 0.1 * recency
      : 0.8 * base + 0.1 * comp + 0.05 * responsive + 0.05 * recency;
    scored.push({ item: c.item, profile: c.profile, match, rank: Math.round(rank * 100) / 100, explore: false, source: learned.source, optInBoost: boost });
  }
  scored.sort((x, y) => y.rank - x.rank || x.profile.id.localeCompare(y.profile.id));
  if (scored.length < 4 || eps <= 0) return scored;

  // Explore/exploit: each slot takes the best remaining "exploit" pick, or with
  // probability eps a random pick from the lower half (new / low-confidence
  // profiles get a chance; prevents the deck from collapsing on early likes).
  const rng = seededRandom(params.seed);
  const half = Math.ceil(scored.length / 2);
  const exploit = scored.slice(0, half);
  const explorePool = scored.slice(half);
  const out: RankedCandidate<T>[] = [];
  while (exploit.length || explorePool.length) {
    const takeExplore = explorePool.length > 0 && (exploit.length === 0 || rng() < eps);
    if (takeExplore) {
      const idx = Math.floor(rng() * explorePool.length);
      const [pick] = explorePool.splice(idx, 1);
      out.push({ ...pick, explore: exploit.length > 0 });
    } else {
      out.push(exploit.shift()!);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Empty deck: "look again at people you passed on"
// ---------------------------------------------------------------------------
/**
 * Ids eligible for a second look: passed at least `minDaysSincePass` (14) days ago
 * (measured from the MOST RECENT pass), never liked/matched, never blocked or
 * reported (either direction). Order: "lowest first" = fewest prior passes first,
 * then the oldest last pass first. The caller still applies hard filters and the
 * score threshold, and excludes anything already seen this session.
 */
export function recyclablePasses(params: {
  swipes: SwipeRecord[];
  excludedIds: Iterable<string>;
  now?: Date;
  minDaysSincePass?: number;
}): string[] {
  const now = (params.now ?? new Date()).getTime();
  const minMs = (params.minDaysSincePass ?? DECK.RECYCLE_MIN_DAYS) * 86400000;
  const excluded = new Set(params.excludedIds);
  const stats = new Map<string, { passes: number; last: number; liked: boolean }>();
  for (const s of params.swipes) {
    const st = stats.get(s.recipient_id) ?? { passes: 0, last: 0, liked: false };
    if (s.action === 'pass') {
      st.passes++;
      const t = s.created_at ? new Date(s.created_at).getTime() : now;
      st.last = Math.max(st.last, t);
    } else {
      st.liked = true;
    }
    stats.set(s.recipient_id, st);
  }
  return [...stats.entries()]
    .filter(([id, st]) => st.passes > 0 && !st.liked && !excluded.has(id) && now - st.last >= minMs)
    .sort((a, b) => a[1].passes - b[1].passes || a[1].last - b[1].last || a[0].localeCompare(b[0]))
    .map(([id]) => id);
}

// ---------------------------------------------------------------------------
// Opt-in roommate gender preference (peer deck only). Not part of the score.
// Per Legal memo §3A / item 6: only the user's own opt-in choice, default
// 'any', never inferred; self-identified gender; nonbinary handled openly;
// unknown gender hidden only from users who opted in, and disclosed.
// ---------------------------------------------------------------------------
export type GenderPreferenceOption = 'any' | 'female_only' | 'male_only' | 'same_gender' | 'women_and_nonbinary' | 'nonbinary_only' | 'men_and_nonbinary' | 'women_and_men';
export type SelfGender = 'woman' | 'man' | 'nonbinary' | 'self_describe' | 'prefer_not_to_say';

export function normalizeSelfGender(v: unknown): SelfGender | undefined {
  // Lowercase and fold spaces/hyphens to "_" so "Prefer not to say", "Non binary",
  // "self-describe" and "Female" (web saved capitalized labels, Legal Q&A #1) all map.
  const s = typeof v === 'string' ? v.toLowerCase().trim().replace(/[\s-]+/g, '_') : '';
  if (['female', 'woman', 'f'].includes(s)) return 'woman';
  if (['male', 'man', 'm'].includes(s)) return 'man';
  if (['other', 'nonbinary', 'non_binary', 'enby'].includes(s)) return 'nonbinary';
  if (s === 'self_describe' || s === 'self_described') return 'self_describe';
  if (s === 'prefer_not_to_say') return 'prefer_not_to_say';
  return undefined;
}

export function normalizeGenderPreference(v: unknown): GenderPreferenceOption {
  const s = typeof v === 'string' ? v : '';
  return (['female_only', 'male_only', 'same_gender', 'women_and_nonbinary', 'nonbinary_only', 'men_and_nonbinary', 'women_and_men'] as const).includes(s as never)
    ? (s as GenderPreferenceOption)
    : 'any';
}

/**
 * Does `candidateGender` satisfy `pref` held by someone of `ownGender`?
 * Returns null when the candidate's gender is unknown (caller decides, and discloses).
 */
export function genderPreferenceAllows(pref: GenderPreferenceOption, ownGender: SelfGender | undefined, candidateGender: SelfGender | undefined): boolean | null {
  if (pref === 'any') return true;
  if (!candidateGender || candidateGender === 'prefer_not_to_say' || candidateGender === 'self_describe') return null;
  switch (pref) {
    case 'female_only': return candidateGender === 'woman';
    case 'male_only': return candidateGender === 'man';
    case 'women_and_nonbinary': return candidateGender === 'woman' || candidateGender === 'nonbinary';
    case 'men_and_nonbinary': return candidateGender === 'man' || candidateGender === 'nonbinary';
    case 'women_and_men': return candidateGender === 'woman' || candidateGender === 'man';
    case 'nonbinary_only': return candidateGender === 'nonbinary';
    case 'same_gender': return ownGender ? candidateGender === ownGender : null;
  }
}

export interface GenderFilterInput {
  /** Viewer's own explicit choice. Applied only when optedIn is true. */
  viewerPref: GenderPreferenceOption;
  viewerOptedIn: boolean;
  viewerGender?: SelfGender;
}

export interface GenderFilterResult<T> {
  kept: T[];
  /** Profiles hidden because their gender is unknown and the viewer opted into a filter (disclose in UI). */
  hiddenUnknownGender: number;
}

export function applyOptInGenderPreference<T>(
  viewer: GenderFilterInput,
  candidates: Array<{ item: T; gender?: SelfGender; pref: GenderPreferenceOption; optedIn: boolean }>,
): GenderFilterResult<T> {
  let hiddenUnknownGender = 0;
  const kept: T[] = [];
  for (const c of candidates) {
    if (viewer.viewerOptedIn && viewer.viewerPref !== 'any') {
      const ok = genderPreferenceAllows(viewer.viewerPref, viewer.viewerGender, c.gender);
      if (ok === null) { hiddenUnknownGender++; continue; }
      if (!ok) continue;
    }
    // Reciprocal: the candidate's own opt-in preference about the viewer.
    if (c.optedIn && c.pref !== 'any') {
      const ok = genderPreferenceAllows(c.pref, c.gender, viewer.viewerGender);
      if (ok === false) continue;
      // Unknown viewer gender: the candidate opted in, so do not show the viewer to them silently.
      if (ok === null) continue;
    }
    kept.push(c.item);
  }
  return { kept, hiddenUnknownGender };
}

/**
 * Server-side roommate gender filter result (draft 52, public.filter_roommate_candidates): only the ids the server returned stay.
 * 'unavailable' (the call failed) fails closed: an opted-in viewer sees nobody, and nobody who opted in themselves is shown. No gender or count is involved.
 */
export function keepServerAllowedCandidates<T extends { id: string }>(
  rows: T[],
  allowed: ReadonlySet<string> | 'unavailable',
  ctx: { viewerOptedIn: boolean; candidateOptedIn: (row: T) => boolean },
): T[] {
  if (allowed === 'unavailable') return ctx.viewerOptedIn ? [] : rows.filter((r) => !ctx.candidateOptedIn(r));
  return rows.filter((r) => allowed.has(r.id));
}
