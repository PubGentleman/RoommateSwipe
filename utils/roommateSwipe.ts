/**
 * Roommate card swipe deck — pure decision logic + smart ranking signal extraction.
 *
 * Shared by mobile web, desktop web, native iOS and native Android (no native deps).
 * Fair Housing: the motion HUD only ever repeats reasons the scorer already produced
 * (getSwipeDeck -> _match.why.reasons), and drops anything that mentions a protected
 * characteristic. Occupation is never scored and never shown here.
 */
import { mentionsProtectedCharacteristic } from '../supabase/functions/_shared/matching/fairHousing';
import { computePiSkipAdjustments, type PiSwipeSignal } from './piMatchmaker';

export type SwipeDirection = 'left' | 'right';
export type SwipeDecision = 'pass' | 'connect' | 'spring';

export const SWIPE_DEADZONE_PX = 10;
/** Minimum horizontal travel (px) to commit a swipe on release. */
export const SWIPE_DISTANCE_PX = 90;
/** A fast flick commits even below the distance threshold. px per ms. */
export const SWIPE_VELOCITY = 0.55;
/** Minimum travel (px) for a flick to count, so tiny jitters never commit. */
export const SWIPE_FLICK_MIN_PX = 28;

/**
 * Capture only when horizontal movement clearly dominates vertical movement and
 * is past a small deadzone, so vertical page scroll and photo taps keep working.
 */
export function shouldCaptureHorizontalSwipe(dx: number, dy: number, deadzone: number = SWIPE_DEADZONE_PX): boolean {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  return ax > deadzone && ax > ay * 1.2;
}

export function swipeDirection(dx: number): SwipeDirection | null {
  if (dx > 0) return 'right';
  if (dx < 0) return 'left';
  return null;
}

/** Rotation in degrees for a horizontal drag, clamped so the card never spins. */
export function swipeRotationDeg(dx: number, maxDeg = 10, span = 320): number {
  const clamped = Math.max(-span, Math.min(span, dx));
  return (clamped / span) * maxDeg;
}

/** 0..1 stamp opacity as the drag approaches the commit threshold. */
export function stampOpacity(dx: number, direction: SwipeDirection, threshold: number = SWIPE_DISTANCE_PX): number {
  const signed = direction === 'right' ? dx : -dx;
  if (signed <= SWIPE_DEADZONE_PX) return 0;
  return Math.max(0, Math.min(1, (signed - SWIPE_DEADZONE_PX) / (threshold - SWIPE_DEADZONE_PX)));
}

/**
 * Release decision. Right = Connect / Interested, left = Pass.
 * Below threshold (and not a flick) springs back.
 */
export function decideSwipeRelease(input: {
  dx: number;
  dy?: number;
  vx?: number;
  threshold?: number;
}): SwipeDecision {
  const { dx } = input;
  const vx = input.vx ?? 0;
  const threshold = input.threshold ?? SWIPE_DISTANCE_PX;
  const dir = swipeDirection(dx);
  if (!dir) return 'spring';
  const pastDistance = Math.abs(dx) >= threshold;
  const flick = Math.abs(dx) >= SWIPE_FLICK_MIN_PX && Math.abs(vx) >= SWIPE_VELOCITY && Math.sign(vx) === Math.sign(dx);
  if (!pastDistance && !flick) return 'spring';
  return dir === 'right' ? 'connect' : 'pass';
}

/** Velocity (px/ms) from the last two pointer samples. */
export function pointerVelocity(prev: { x: number; t: number } | null, next: { x: number; t: number }): number {
  if (!prev) return 0;
  const dt = next.t - prev.t;
  if (dt <= 0) return 0;
  return (next.x - prev.x) / dt;
}

/** Desktop keyboard fallback: Left arrow = Pass, Right arrow = Connect, never while typing. */
export function keyboardSwipeAction(
  key: string,
  target?: { tagName?: string | null; isContentEditable?: boolean | null; role?: string | null } | null,
): SwipeDecision | null {
  const tag = (target?.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) return null;
  if (target?.role === 'textbox') return null;
  if (key === 'ArrowLeft') return 'pass';
  if (key === 'ArrowRight') return 'connect';
  return null;
}

export type SwipeViewMode = 'swipe' | 'list';
export const DEFAULT_SWIPE_VIEW: SwipeViewMode = 'swipe';

export function parseSwipeView(raw: string | null | undefined): SwipeViewMode {
  return raw === 'list' ? 'list' : DEFAULT_SWIPE_VIEW;
}

export interface RankableDeckCard {
  id: string;
  /** Position in the getSwipeDeck result (smart ranked order: ranker, boost rotation, exploration slots). */
  deckRank?: number;
  why?: string[];
  transitWhy?: string;
  match?: number;
  matchKnown?: boolean;
}

/**
 * Order the swipe deck by the real smart ranking the server/deck builder produced.
 * When the user picked a non-"Best Match" sort, keep their chosen sort instead.
 * Never invents or recomputes scores.
 */
export function orderSwipeDeck<T extends RankableDeckCard>(
  filtered: readonly T[],
  opts: { excludeIds?: ReadonlySet<string>; keepUserSort?: boolean; frontId?: string | null } = {},
): T[] {
  const exclude = opts.excludeIds;
  const list = filtered.filter((c) => !exclude || !exclude.has(c.id));
  if (opts.keepUserSort) {
    const kept = [...list];
    if (opts.frontId) {
      const i = kept.findIndex((c) => c.id === opts.frontId);
      if (i > 0) kept.unshift(...kept.splice(i, 1));
    }
    return kept;
  }
  const ordered = list
    .map((c, i) => ({ c, i }))
    .sort((a, b) => {
      const ra = typeof a.c.deckRank === 'number' ? a.c.deckRank : Number.MAX_SAFE_INTEGER;
      const rb = typeof b.c.deckRank === 'number' ? b.c.deckRank : Number.MAX_SAFE_INTEGER;
      return ra - rb || a.i - b.i;
    })
    .map((x) => x.c);
  // Undo: the card that was just brought back goes to the front of the swipe deck.
  if (opts.frontId) {
    const i = ordered.findIndex((c) => c.id === opts.frontId);
    if (i > 0) ordered.unshift(...ordered.splice(i, 1));
  }
  return ordered;
}

export type SignalContext = 'roommate' | 'non_exempt';

const OCCUPATION_RE = /\b(occupation|job title|employer|works? as|profession)\b/i;
const MUTUAL_FRIENDS_RE = /mutual friends?|friends in common/i;

/**
 * Real match-reason highlights for the swipe HUD, taken only from the scorer's
 * own reasons. Protected-characteristic mentions are always dropped; on
 * non-exempt surfaces (landlord / agent / broker / company / whole-unit) mutual
 * friends are dropped too.
 */
export function extractSmartMatchSignals(
  card: { why?: readonly string[] | null; transitWhy?: string | null } | null | undefined,
  context: SignalContext = 'roommate',
  max = 3,
): string[] {
  if (!card) return [];
  const raw: string[] = [];
  for (const r of card.why ?? []) if (typeof r === 'string') raw.push(r);
  if (typeof card.transitWhy === 'string' && card.transitWhy) raw.push(card.transitWhy);
  const out: string[] = [];
  for (const r0 of raw) {
    const r = r0.trim();
    if (!r) continue;
    if (/not enough shared details/i.test(r)) continue;
    if (mentionsProtectedCharacteristic(r)) continue;
    if (OCCUPATION_RE.test(r)) continue;
    if (context === 'non_exempt' && MUTUAL_FRIENDS_RE.test(r)) continue;
    if (!out.includes(r)) out.push(r);
  }
  return out.slice(0, Math.max(0, max));
}

/** Short line shown while dragging, built only from real signals. */
export function dragSignalLine(direction: SwipeDirection | null, signals: readonly string[]): string {
  if (direction === 'right') return signals.length ? 'Connect · ' + signals[0] : 'Connect';
  if (direction === 'left') return 'Pass';
  return signals.length ? signals[0] : '';
}

/** Shown briefly when the swipe deck loops back to profiles the renter passed on. */
export const DECK_LOOP_NOTE = 'Back to the start — reviewing profiles you passed on';

/**
 * Profiles to bring back when the swipe deck runs out: only ones the renter passed on (or skipped),
 * never anyone they liked, matched with, or blocked. Keeps the deck's existing order.
 * An empty result means "keep the normal empty / clear-filters state".
 */
export function deckLoopCandidates<T extends { id: string }>(
  deck: readonly T[],
  opts: {
    passedIds: ReadonlySet<string>;
    likedIds?: ReadonlySet<string> | null;
    matchedIds?: ReadonlySet<string> | null;
    blockedIds?: ReadonlySet<string> | null;
  },
): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const c of deck) {
    if (!c || !c.id || seen.has(c.id)) continue;
    if (!opts.passedIds.has(c.id)) continue;
    if (opts.likedIds?.has(c.id)) continue;
    if (opts.matchedIds?.has(c.id)) continue;
    if (opts.blockedIds?.has(c.id)) continue;
    seen.add(c.id);
    out.push(c);
  }
  return out;
}



// ---------------------------------------------------------------------------
// Pi-Controlled Roommates Deck Ordering & Pacing (Dec 28 2026)
// ---------------------------------------------------------------------------
export interface PiDeckCard extends RankableDeckCard {
  budgetMax?: number | null;
  budget_max?: number | null;
  budget?: number | string | null;
  moveInDate?: string | null;
  move_in_date?: string | null;
  neighborhood?: string | null;
  profileData?: Record<string, any> | null;
  preferences?: Record<string, any> | null;
  lifestyle?: Record<string, any> | null;
}

export interface PiDeckViewer {
  budget?: number | null;
  moveInDate?: string | null;
  /** Optional quick-match flexibility tags ('strict' | 'plus_150' | 'plus_300'). */
  budgetFlex?: string | null;
  /** Optional quick-match move-in flexibility ('exact' | 'two_weeks' | 'one_month' | 'flexible'). */
  moveInFlex?: string | null;
  /** Strictly gated opt-in flag: only true enables Pi skip-pattern ranking nudges. */
  piChatLearningOptIn?: boolean;
}

export interface PiDeckOrderOptions {
  viewer?: PiDeckViewer | null;
  excludeIds?: ReadonlySet<string>;
  keepUserSort?: boolean;
  frontId?: string | null;
  /** Opt-in swipe signals (ignored unless viewer.piChatLearningOptIn === true). */
  skipSignals?: readonly PiSwipeSignal[];
  /** Deterministic session seed so card pacing never jumps mid-swipe. */
  sessionSeed?: string;
  /** Minimum eligible pool before Pi progressively widens practical guardrails (default 5). */
  minPracticalPool?: number;
}

const MIN_PRACTICAL_POOL_DEFAULT = 5;
const BUDGET_FLEX_EXTRA: Record<string, number> = { strict: 0, plus_150: 150, plus_300: 300 };
const MOVEIN_FLEX_DAYS: Record<string, number> = { exact: 0, two_weeks: 14, one_month: 30, flexible: 60 };

function parseCardBudget(c: PiDeckCard): number | null {
  const candidates = [c.budgetMax, c.budget_max, c.budget, c.profileData?.budget, c.profileData?.budget_max];
  for (const v of candidates) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
    if (typeof v === 'string') {
      const n = Number(v.replace(/[^0-9.]/g, ''));
      if (Number.isFinite(n) && n > 0) return n;
    }
  }
  return null;
}

function parseIsoDateMs(raw?: string | null): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || /flex|any|asap|immediate/i.test(trimmed)) return null;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  const d = m ? new Date(Number(m[3]), Number(m[1]) - 1, Number(m[2])) : new Date(trimmed);
  const t = d.getTime();
  return Number.isFinite(t) ? t : null;
}

function parseCardMoveInMs(c: PiDeckCard): number | null {
  return (
    parseIsoDateMs(c.moveInDate) ??
    parseIsoDateMs(c.move_in_date) ??
    parseIsoDateMs(c.preferences?.moveInDate) ??
    parseIsoDateMs(c.profileData?.preferences?.moveInDate)
  );
}

/** Deterministic small hash in [0, 1) for stable per-session tie-breaking. */
function stableHash01(seed: string, id: string): number {
  const str = `${seed}:${id}`;
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

/**
 * Classify a candidate card against practical move-in & budget guardrails:
 * - Tier 0 (tight practical window): budget within ±20% (+flex) AND move-in within ±45d (+flex).
 * - Tier 1 (moderate flex window): budget within ±35% (+flex) AND move-in within ±90d (+flex).
 * - Tier 2 (broad discovery): outside moderate window.
 * Missing budget or move-in on either side is treated as neutral (never dropped as a non-starter).
 */
export function classifyPracticalTier(card: PiDeckCard, viewer?: PiDeckViewer | null): 0 | 1 | 2 {
  if (!viewer) return 0;
  let tier: 0 | 1 | 2 = 0;

  const vBudget = typeof viewer.budget === 'number' && Number.isFinite(viewer.budget) && viewer.budget > 0 ? viewer.budget : null;
  const cBudget = parseCardBudget(card);
  if (vBudget !== null && cBudget !== null) {
    const flex = BUDGET_FLEX_EXTRA[viewer.budgetFlex ?? ''] ?? 0;
    const gap = Math.max(0, Math.abs(cBudget - vBudget) - flex);
    const pct = gap / Math.max(vBudget, cBudget);
    if (pct > 0.35) tier = 2;
    else if (pct > 0.20) tier = Math.max(tier, 1) as 0 | 1 | 2;
  }

  const vMove = parseIsoDateMs(viewer.moveInDate);
  const cMove = parseCardMoveInMs(card);
  if (vMove !== null && cMove !== null) {
    const flexDays = MOVEIN_FLEX_DAYS[viewer.moveInFlex ?? ''] ?? 0;
    const diffDays = Math.abs(cMove - vMove) / (24 * 60 * 60 * 1000);
    if (diffDays > 90 + flexDays) tier = 2;
    else if (diffDays > 45 + flexDays) tier = Math.max(tier, 1) as 0 | 1 | 2;
  }

  return tier;
}

/**
 * Pi-controlled Roommates deck ordering:
 * 1. Practical move-in date + budget guardrails first (Tier 0), with graceful progressive widening
 *    to Tier 1 and Tier 2 whenever the eligible pool is small (< minPracticalPool, default 5) so
 *    the deck never runs dry.
 * 2. Inside the practical window, ranks by best-match compatibility score (+ opt-in Fair Housing–safe
 *    Pi skip-pattern nudge ONLY when viewer.piChatLearningOptIn === true).
 * 3. Deck pacing: leads with the top 2 strongest practical matches, then steadily interleaves
 *    2 strong matches : 1 high-compatibility flex/discovery card so the deck stays engaging instead
 *    of dumping every top match into the first 5 cards and cliff-dropping.
 * 4. Deterministic per session (`sessionSeed`) so cards never jump mid-swipe.
 */
export function piOrderSwipeDeck<T extends PiDeckCard>(
  filtered: readonly T[],
  opts: PiDeckOrderOptions = {},
): T[] {
  const exclude = opts.excludeIds;
  const list = filtered.filter((c) => !exclude || !exclude.has(c.id));
  if (opts.keepUserSort || list.length <= 1) {
    const kept = [...list];
    if (opts.frontId) {
      const i = kept.findIndex((c) => c.id === opts.frontId);
      if (i > 0) kept.unshift(...kept.splice(i, 1));
    }
    return kept;
  }

  const viewer = opts.viewer ?? null;
  const optIn = viewer?.piChatLearningOptIn === true;
  const signals = optIn ? (opts.skipSignals ?? []) : [];
  const seed = opts.sessionSeed ?? 'pi-session-default';
  const minPool = opts.minPracticalPool ?? MIN_PRACTICAL_POOL_DEFAULT;

  type Scored = { card: T; tier: 0 | 1 | 2; effectiveScore: number; baseMatch: number; rank: number; tie: number };

  const scored: Scored[] = list.map((card, idx) => {
    const tier = classifyPracticalTier(card, viewer);
    const rank = typeof card.deckRank === 'number' ? card.deckRank : idx;
    const baseMatch = typeof card.match === 'number' && Number.isFinite(card.match)
      ? card.match
      : Math.max(40, 85 - rank * 2);
    const adj = computePiSkipAdjustments(card as any, signals, optIn);
    const effectiveScore = baseMatch + adj.delta;
    return { card, tier, effectiveScore, baseMatch, rank, tie: stableHash01(seed, card.id) };
  });

  const byScoreDesc = (a: Scored, b: Scored) =>
    (b.effectiveScore - a.effectiveScore) || (a.rank - b.rank) || (a.tie - b.tie);

  const tier0 = scored.filter((x) => x.tier === 0).sort(byScoreDesc);
  const tier1 = scored.filter((x) => x.tier === 1).sort(byScoreDesc);
  const tier2 = scored.filter((x) => x.tier === 2).sort(byScoreDesc);

  // Build active practical pool with graceful progressive widening when pool < minPool
  let practicalPool: Scored[] = [...tier0];
  let flexPool: Scored[] = [];
  let overflowPool: Scored[] = [];

  if (practicalPool.length >= minPool) {
    // Enough tight practical matches: interleave high-lifestyle Tier 1 flex cards (match >= 75)
    const highFlex = tier1.filter((x) => x.effectiveScore >= 75);
    const restT1 = tier1.filter((x) => x.effectiveScore < 75);
    flexPool = [...highFlex];
    overflowPool = [...restT1, ...tier2];
  } else {
    // Small pool (< minPool): widen cleanly into Tier 1 first, then Tier 2 if still < minPool
    practicalPool = [...tier0, ...tier1].sort(byScoreDesc);
    if (practicalPool.length < minPool) {
      practicalPool = [...practicalPool, ...tier2].sort(byScoreDesc);
    } else {
      overflowPool = [...tier2];
    }
  }

  // Split practicalPool into Strong vs Discovery for steady 2:1 pacing (never cliff-drop after 5 cards)
  let strong: Scored[] = [];
  let discovery: Scored[] = [];
  if (practicalPool.length >= 6) {
    const splitIdx = Math.max(4, Math.ceil(practicalPool.length * 0.65));
    strong = practicalPool.slice(0, splitIdx);
    discovery = [...flexPool, ...practicalPool.slice(splitIdx)].sort(byScoreDesc);
  } else {
    strong = practicalPool;
    discovery = [...flexPool];
  }

  const paced: Scored[] = [];
  let si = 0;
  let di = 0;
  // Lead with top 2 strongest practical matches, then interleave 2 strong : 1 discovery/flex
  while (si < strong.length || di < discovery.length) {
    for (let k = 0; k < 2 && si < strong.length; k++) {
      paced.push(strong[si++]);
    }
    if (di < discovery.length) {
      paced.push(discovery[di++]);
    }
  }

  // Append any remaining lower-tier overflow cards at the tail so nobody is lost if user swipes deep
  const ordered = [...paced, ...overflowPool].map((x) => x.card);

  // Undo: the card that was just brought back goes to the front of the swipe deck.
  if (opts.frontId) {
    const i = ordered.findIndex((c) => c.id === opts.frontId);
    if (i > 0) ordered.unshift(...ordered.splice(i, 1));
  }
  return ordered;
}

// ---------------------------------------------------------------------------
// CTO-230: restart order for the roommate swipe deck.
// The first pass keeps the normal best-match ranking. Every restart (loop) puts all
// still-eligible people in a new, unbiased random order (Fisher-Yates). The order is
// computed once per restart and stored by the screen, so re-renders, refetches and Undo
// never reshuffle a pass. Shuffling only reorders; it never adds anyone.
// ---------------------------------------------------------------------------
export type RandomSource = () => number;

/** Small seeded PRNG (mulberry32) so tests get a deterministic "random" source. */
export function seededRandomSource(seed: number): RandomSource {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Unbiased Fisher-Yates shuffle (copy). */
export function fisherYatesShuffle<T>(items: readonly T[], random: RandomSource = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

const sameOrder = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

/**
 * Order for a restarted swipe deck:
 *  - unbiased shuffle of exactly the given (already eligible) people;
 *  - with 2+ people, not the same order as the previous pass when another order exists that also
 *    respects the next rule;
 *  - does not open with the person just swiped when anyone else is available.
 * With exactly 2 people, "don't open with the person just swiped" decides the order, because the only
 * other order would open with them.
 */
export function shuffleDeckRestart<T extends { id: string }>(
  items: readonly T[],
  opts: { previousIds?: readonly string[] | null; lastSwipedId?: string | null; random?: RandomSource } = {},
): T[] {
  const random = opts.random ?? Math.random;
  const seen = new Set<string>();
  const unique = items.filter((c) => c && c.id && !seen.has(c.id) && (seen.add(c.id), true));
  if (unique.length < 2) return unique;
  const prev = opts.previousIds && opts.previousIds.length ? opts.previousIds.filter((id) => seen.has(id)) : null;
  const last = opts.lastSwipedId ?? null;
  const opensWithLast = (arr: T[]) => !!last && arr.length > 1 && arr[0].id === last;
  const repeatsPrev = (arr: T[]) => !!prev && prev.length === arr.length && sameOrder(arr.map((c) => c.id), prev);

  let out = fisherYatesShuffle(unique, random);
  for (let tries = 0; tries < 8 && (opensWithLast(out) || repeatsPrev(out)); tries++) {
    out = fisherYatesShuffle(unique, random);
  }
  if (opensWithLast(out)) {
    // Swap the front with a random later card (all later cards are someone else).
    const j = 1 + Math.floor(random() * (out.length - 1));
    [out[0], out[j]] = [out[j], out[0]];
  }
  if (repeatsPrev(out)) {
    // Rotate left by one, then fix the front if that exposed the person just swiped.
    const rotated = [...out.slice(1), out[0]];
    if (!opensWithLast(rotated) && !repeatsPrev(rotated)) out = rotated;
    else if (out.length >= 3) {
      const swapped = [...out];
      // swap two cards that are not the front, which keeps the front and changes the order
      [swapped[1], swapped[2]] = [swapped[2], swapped[1]];
      if (!repeatsPrev(swapped)) out = swapped;
    }
    // length 2: the only different order opens with the person just swiped, so keep this one.
  }
  return out;
}

/**
 * Apply a stored restart order to the swipe deck. Cards in the stored order come first, in that order;
 * cards that appeared later (refetch) follow in their incoming order. Unknown ids are ignored.
 * Returns the input order when there is no stored restart order (first pass = best-match ranking).
 */
export function applyRestartOrder<T extends { id: string }>(deck: readonly T[], orderIds: readonly string[] | null | undefined): T[] {
  if (!orderIds || orderIds.length === 0) return [...deck];
  const pos = new Map(orderIds.map((id, i) => [id, i]));
  const known = deck.filter((c) => pos.has(c.id)).sort((a, b) => pos.get(a.id)! - pos.get(b.id)!);
  const rest = deck.filter((c) => !pos.has(c.id));
  return [...known, ...rest];
}
