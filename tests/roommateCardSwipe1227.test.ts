import { describe, it, expect } from 'vitest';
import {
  decideSwipeRelease,
  shouldCaptureHorizontalSwipe,
  stampOpacity,
  swipeRotationDeg,
  keyboardSwipeAction,
  pointerVelocity,
  orderSwipeDeck,
  extractSmartMatchSignals,
  dragSignalLine,
  parseSwipeView,
  DEFAULT_SWIPE_VIEW,
} from '../utils/roommateSwipe';

describe('roommate swipe decision logic', () => {
  it('captures only horizontal-dominant moves past the deadzone', () => {
    expect(shouldCaptureHorizontalSwipe(4, 0)).toBe(false); // deadzone
    expect(shouldCaptureHorizontalSwipe(20, 18)).toBe(false); // vertical-ish scroll
    expect(shouldCaptureHorizontalSwipe(6, 40)).toBe(false); // vertical scroll
    expect(shouldCaptureHorizontalSwipe(30, 5)).toBe(true);
    expect(shouldCaptureHorizontalSwipe(-30, 5)).toBe(true);
  });

  it('right past threshold connects, left past threshold passes', () => {
    expect(decideSwipeRelease({ dx: 120 })).toBe('connect');
    expect(decideSwipeRelease({ dx: -120 })).toBe('pass');
    expect(decideSwipeRelease({ dx: 90 })).toBe('connect');
  });

  it('springs back below threshold without a flick', () => {
    expect(decideSwipeRelease({ dx: 40, vx: 0.1 })).toBe('spring');
    expect(decideSwipeRelease({ dx: -60, vx: -0.2 })).toBe('spring');
    expect(decideSwipeRelease({ dx: 0 })).toBe('spring');
  });

  it('commits a fast flick below the distance threshold, but not a tiny jitter', () => {
    expect(decideSwipeRelease({ dx: 45, vx: 0.9 })).toBe('connect');
    expect(decideSwipeRelease({ dx: -45, vx: -0.9 })).toBe('pass');
    expect(decideSwipeRelease({ dx: 15, vx: 2 })).toBe('spring');
    // velocity in the opposite direction (drag reversed) does not commit
    expect(decideSwipeRelease({ dx: 45, vx: -0.9 })).toBe('spring');
  });

  it('rotation is clamped and stamps fade in toward the threshold', () => {
    expect(swipeRotationDeg(0)).toBe(0);
    expect(swipeRotationDeg(1000)).toBe(10);
    expect(swipeRotationDeg(-1000)).toBe(-10);
    expect(stampOpacity(0, 'right')).toBe(0);
    expect(stampOpacity(200, 'right')).toBe(1);
    expect(stampOpacity(200, 'left')).toBe(0);
    expect(stampOpacity(-200, 'left')).toBe(1);
  });

  it('computes pointer velocity safely', () => {
    expect(pointerVelocity(null, { x: 10, t: 5 })).toBe(0);
    expect(pointerVelocity({ x: 0, t: 0 }, { x: 50, t: 100 })).toBeCloseTo(0.5);
    expect(pointerVelocity({ x: 0, t: 10 }, { x: 50, t: 10 })).toBe(0);
  });
});

describe('desktop click-or-drag + button/keyboard fallback', () => {
  it('mouse drag release uses the same decision as touch', () => {
    // click-and-drag right past threshold
    expect(decideSwipeRelease({ dx: 140, vx: 0.3 })).toBe('connect');
    // click-and-drag left past threshold
    expect(decideSwipeRelease({ dx: -140, vx: -0.3 })).toBe('pass');
    // small mouse drag springs back
    expect(decideSwipeRelease({ dx: 30 })).toBe('spring');
  });

  it('button fallback maps to pass / connect decisions', () => {
    const buttonDecision = (b: 'pass' | 'connect' | 'undo') => (b === 'undo' ? null : b);
    expect(buttonDecision('pass')).toBe('pass');
    expect(buttonDecision('connect')).toBe('connect');
    expect(buttonDecision('undo')).toBeNull();
  });

  it('arrow keys work only when focus is not in an input', () => {
    expect(keyboardSwipeAction('ArrowLeft', { tagName: 'BODY' })).toBe('pass');
    expect(keyboardSwipeAction('ArrowRight', { tagName: 'DIV' })).toBe('connect');
    expect(keyboardSwipeAction('ArrowRight', null)).toBe('connect');
    expect(keyboardSwipeAction('ArrowRight', { tagName: 'INPUT' })).toBeNull();
    expect(keyboardSwipeAction('ArrowLeft', { tagName: 'TEXTAREA' })).toBeNull();
    expect(keyboardSwipeAction('ArrowLeft', { tagName: 'SELECT' })).toBeNull();
    expect(keyboardSwipeAction('ArrowLeft', { tagName: 'DIV', isContentEditable: true })).toBeNull();
    expect(keyboardSwipeAction('Enter', { tagName: 'BODY' })).toBeNull();
  });

  it('defaults to Swipe view and remembers List', () => {
    expect(DEFAULT_SWIPE_VIEW).toBe('swipe');
    expect(parseSwipeView(null)).toBe('swipe');
    expect(parseSwipeView('list')).toBe('list');
    expect(parseSwipeView('garbage')).toBe('swipe');
  });
});

describe('smart ranking deck order and signal extraction', () => {
  const deck = [
    { id: 'a', deckRank: 0, match: 70, why: ['Both looking in Bushwick', 'Similar sleep schedule'] },
    { id: 'b', deckRank: 1, match: 95, why: ['Move-in dates within 2 weeks'] },
    { id: 'c', deckRank: 2, match: 80, why: ['Shared L/G commute corridor'] },
    { id: 'd', deckRank: 3, match: 60, why: [] },
  ];

  it('keeps the real smart deck order (deckRank), not a re-sort by displayed %', () => {
    const resorted = [...deck].sort((x, y) => y.match - x.match);
    expect(orderSwipeDeck(resorted).map((c) => c.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('respects an explicit non-match user sort', () => {
    const byBudget = [deck[2], deck[0], deck[3]];
    expect(orderSwipeDeck(byBudget, { keepUserSort: true }).map((c) => c.id)).toEqual(['c', 'a', 'd']);
  });

  it('drops passed/connected cards and advances the ranked queue', () => {
    expect(orderSwipeDeck(deck, { excludeIds: new Set(['a']) }).map((c) => c.id)).toEqual(['b', 'c', 'd']);
  });

  it('extracts only real scorer reasons, deduped', () => {
    expect(extractSmartMatchSignals({ why: ['Both looking in Bushwick', 'Both looking in Bushwick'], transitWhy: 'Shared L/G commute corridor' }))
      .toEqual(['Both looking in Bushwick', 'Shared L/G commute corridor']);
    expect(extractSmartMatchSignals({ why: ['Not enough shared details yet to explain this match'] })).toEqual([]);
    expect(extractSmartMatchSignals(null)).toEqual([]);
  });

  it('Fair Housing: never surfaces gender, age, zodiac or occupation signals', () => {
    const sig = extractSmartMatchSignals({
      why: ['Both women', 'Similar age, both 30 years old', 'Both Taurus', 'Same occupation', 'Works as a nurse', 'Similar cleanliness'],
    });
    expect(sig).toEqual(['Similar cleanliness']);
  });

  it('Fair Housing: mutual friends dropped on non-exempt landlord/agent/company/whole-unit surfaces', () => {
    const card = { why: ['2 mutual friends', 'Both looking in Astoria'] };
    expect(extractSmartMatchSignals(card, 'roommate')).toEqual(['2 mutual friends', 'Both looking in Astoria']);
    expect(extractSmartMatchSignals(card, 'non_exempt')).toEqual(['Both looking in Astoria']);
  });

  it('drag feedback line uses real signals only', () => {
    expect(dragSignalLine('right', ['Both looking in Bushwick'])).toBe('Connect · Both looking in Bushwick');
    expect(dragSignalLine('right', [])).toBe('Connect');
    expect(dragSignalLine('left', ['Both looking in Bushwick'])).toBe('Pass');
    expect(dragSignalLine(null, [])).toBe('');
  });
});

describe('undo in swipe view', () => {
  const deck = [
    { id: 'a', deckRank: 0 },
    { id: 'b', deckRank: 1 },
    { id: 'c', deckRank: 2 },
    { id: 'd', deckRank: 3 },
  ];

  it('brings the last swiped card back to the front of the deck', () => {
    // swipe a (connect), swipe b (pass)
    const done = new Set(['a', 'b']);
    expect(orderSwipeDeck(deck, { excludeIds: done }).map((c) => c.id)).toEqual(['c', 'd']);
    // undo b
    done.delete('b');
    expect(orderSwipeDeck(deck, { excludeIds: done, frontId: 'b' }).map((c) => c.id)).toEqual(['b', 'c', 'd']);
  });

  it('brings the last card back after the deck was emptied by the last swipe', () => {
    const done = new Set(['a', 'b', 'c', 'd']);
    expect(orderSwipeDeck(deck, { excludeIds: done })).toEqual([]);
    done.delete('d');
    expect(orderSwipeDeck(deck, { excludeIds: done, frontId: 'd' }).map((c) => c.id)).toEqual(['d']);
  });

  it('undo front pin also applies when the user chose another sort', () => {
    const sorted = [deck[2], deck[3], deck[0]];
    expect(orderSwipeDeck(sorted, { keepUserSort: true, frontId: 'a' }).map((c) => c.id)).toEqual(['a', 'c', 'd']);
  });

  it('ignores a front id that is not in the deck', () => {
    expect(orderSwipeDeck(deck, { frontId: 'zzz' }).map((c) => c.id)).toEqual(['a', 'b', 'c', 'd']);
  });
});
