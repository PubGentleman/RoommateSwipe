/**
 * Roommate card swipe deck — pure decision logic + smart ranking signal extraction.
 *
 * Shared by mobile web, desktop web, native iOS and native Android (no native deps).
 * Fair Housing: the motion HUD only ever repeats reasons the scorer already produced
 * (getSwipeDeck -> _match.why.reasons), and drops anything that mentions a protected
 * characteristic. Occupation is never scored and never shown here.
 */
import { mentionsProtectedCharacteristic } from '../supabase/functions/_shared/matching/fairHousing';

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

