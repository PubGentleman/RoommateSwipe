import { describe, it, expect } from 'vitest';
import { placeBoostedFairly, boostedInTop } from '../utils/boostRotation';
import { nextWeeklyBoostReset, serverSecondsRemaining, formatBoostCountdown, normalizeInviteCodeInput } from '../services/profileBoostGrantsService';

type P = { id: string; boosted: boolean; score: number };
const mk = (n: number, boostedIdx: number[]): P[] =>
  Array.from({ length: n }, (_, i) => ({ id: 'p' + i, boosted: boostedIdx.includes(i), score: 100 - i }));
const isB = (p: P) => p.boosted;

describe('placeBoostedFairly', () => {
  it('caps boosted profiles at about 1 in 3 slots', () => {
    const deck = mk(30, [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21]);
    const out = placeBoostedFairly(deck, isB, 'viewer');
    expect(out).toHaveLength(30);
    // While non-boosted profiles remain, boosted ones only take every third slot.
    const lastNormal = out.map(isB).lastIndexOf(false);
    for (let k = 1; k <= lastNormal + 1; k++) expect(boostedInTop(out, isB, k)).toBeLessThanOrEqual(Math.ceil(k / 3));
    out.slice(0, lastNormal + 1).forEach((p, i) => { if (p.boosted) expect(i % 3).toBe(0); });
  });

  it('keeps the incoming order of non-boosted profiles (Pi order preserved)', () => {
    const deck = mk(20, [15, 16, 17]);
    const out = placeBoostedFairly(deck, isB, 'viewer');
    const normalBefore = deck.filter((p) => !p.boosted).map((p) => p.id);
    const normalAfter = out.filter((p) => !p.boosted).map((p) => p.id);
    expect(normalAfter).toEqual(normalBefore);
  });

  it('never adds or removes anyone and never changes scores', () => {
    const deck = mk(25, [3, 7, 22]);
    const out = placeBoostedFairly(deck, isB, 'v');
    expect(new Set(out.map((p) => p.id))).toEqual(new Set(deck.map((p) => p.id)));
    for (const p of out) expect(p.score).toBe(deck.find((d) => d.id === p.id)!.score);
  });

  it('is stable for the same viewer within a rotation window and rotates across viewers', () => {
    const deck = mk(40, Array.from({ length: 20 }, (_, i) => i + 20));
    const a1 = placeBoostedFairly(deck, isB, 'alice').filter(isB).map((p) => p.id);
    const a2 = placeBoostedFairly(deck, isB, 'alice').filter(isB).map((p) => p.id);
    expect(a1).toEqual(a2);
    const orders = new Set(['alice', 'bob', 'carol', 'dave', 'erin', 'frank'].map((v) => placeBoostedFairly(deck, isB, v).filter(isB).map((p) => p.id).join(',')));
    expect(orders.size).toBeGreaterThan(1);
  });

  it('returns the deck unchanged when nobody or everybody is boosted', () => {
    const none = mk(9, []);
    expect(placeBoostedFairly(none, isB, 'v').map((p) => p.id)).toEqual(none.map((p) => p.id));
    const all = mk(5, [0, 1, 2, 3, 4]);
    expect(placeBoostedFairly(all, isB, 'v').map((p) => p.id)).toEqual(all.map((p) => p.id));
  });

  it('fills remaining slots with boosted profiles once non-boosted run out', () => {
    const deck = mk(6, [0, 1, 2, 3, 4]);
    const out = placeBoostedFairly(deck, isB, 'v');
    expect(out).toHaveLength(6);
    expect(out.filter((p) => !p.boosted)).toHaveLength(1);
  });
});

describe('weekly reset (Monday 00:00 America/New_York)', () => {
  const et = (d: Date) => d.toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  it('from a Tuesday afternoon goes to the next Monday midnight ET', () => {
    const r = nextWeeklyBoostReset(new Date('2026-12-29T19:00:00Z')); // Tue 2 PM ET
    expect(r.toISOString()).toBe('2027-01-04T05:00:00.000Z');
    expect(et(r)).toMatch(/^Mon 00:00/);
  });
  it('on Monday just after midnight ET goes to the following Monday', () => {
    const r = nextWeeklyBoostReset(new Date('2027-01-04T05:00:30Z'));
    expect(r.toISOString()).toBe('2027-01-11T05:00:00.000Z');
  });
  it('handles the spring DST change (reset is 04:00 UTC after March 14)', () => {
    const r = nextWeeklyBoostReset(new Date('2027-03-10T15:00:00Z'));
    expect(r.toISOString()).toBe('2027-03-15T04:00:00.000Z');
    expect(et(r)).toMatch(/^Mon 00:00/);
  });
  it('handles the fall DST change', () => {
    const r = nextWeeklyBoostReset(new Date('2026-10-30T15:00:00Z'));
    expect(r.toISOString()).toBe('2026-11-02T05:00:00.000Z');
    expect(et(r)).toMatch(/^Mon 00:00/);
  });
});

describe('server countdown and invite codes', () => {
  it('counts down from server seconds using elapsed device time only', () => {
    const s = { secondsRemaining: 3600, receivedAtMs: 1_000_000, isBoosted: true };
    expect(serverSecondsRemaining(s, 1_000_000 + 90_000)).toBe(3510);
    expect(serverSecondsRemaining(s, 1_000_000 + 4_000_000)).toBe(0);
    expect(serverSecondsRemaining({ ...s, isBoosted: false })).toBe(0);
  });
  it('formats the countdown', () => {
    expect(formatBoostCountdown(3661)).toBe('1h 1m');
    expect(formatBoostCountdown(125)).toBe('2m 5s');
    expect(formatBoostCountdown(9)).toBe('9s');
  });
  it('accepts codes with or without the RHOME- prefix', () => {
    expect(normalizeInviteCodeInput(' rhome-7k2q9a ')).toBe('RHOME-7K2Q9A');
    expect(normalizeInviteCodeInput('7k2q9a')).toBe('RHOME-7K2Q9A');
    expect(normalizeInviteCodeInput('nope!')).toBeNull();
  });
});
