import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  shuffleDeckRestart,
  applyRestartOrder,
  fisherYatesShuffle,
  seededRandomSource,
  deckLoopCandidates,
} from '../utils/roommateSwipe';

const cards = (ids: string[]) => ids.map((id) => ({ id }));
const ids = (cs: { id: string }[]) => cs.map((c) => c.id);
const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

describe('CTO-230 restart shuffle', () => {
  it('is deterministic with a seeded random source and keeps exactly the same people', () => {
    const input = cards(['a', 'b', 'c', 'd', 'e', 'f']);
    const one = ids(shuffleDeckRestart(input, { random: seededRandomSource(7) }));
    const two = ids(shuffleDeckRestart(input, { random: seededRandomSource(7) }));
    expect(one).toEqual(two);
    expect([...one].sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    expect(ids(input)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']); // input not mutated
  });

  it('is unbiased: every permutation appears about equally often', () => {
    const rnd = seededRandomSource(123);
    const counts = new Map<string, number>();
    const n = 24000;
    for (let i = 0; i < n; i++) {
      const k = ids(fisherYatesShuffle(cards(['a', 'b', 'c', 'd']), rnd)).join('');
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    expect(counts.size).toBe(24);
    const expected = n / 24;
    for (const c of counts.values()) expect(Math.abs(c - expected) / expected).toBeLessThan(0.2);
  });

  it('differs from the previous pass when there are 2+ people (3+ always)', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const prev = ['a', 'b', 'c', 'd', 'e'];
      const out = ids(shuffleDeckRestart(cards(prev), { previousIds: prev, random: seededRandomSource(seed) }));
      expect(out.join()).not.toBe(prev.join());
    }
  });

  it('does not open with the person just swiped when anyone else is available', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const out = ids(shuffleDeckRestart(cards(['a', 'b', 'c', 'd']), { previousIds: ['d', 'a', 'b', 'c'], lastSwipedId: 'c', random: seededRandomSource(seed) }));
      expect(out[0]).not.toBe('c');
    }
    // 3 people, previous ended on c
    for (let seed = 1; seed <= 200; seed++) {
      const out = ids(shuffleDeckRestart(cards(['a', 'b', 'c']), { previousIds: ['a', 'b', 'c'], lastSwipedId: 'c', random: seededRandomSource(seed) }));
      expect(out[0]).not.toBe('c');
      expect(out.join()).not.toBe('a,b,c');
    }
  });

  it('two-person deck: never opens with the person just swiped (the only other order would)', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const out = ids(shuffleDeckRestart(cards(['a', 'b']), { previousIds: ['a', 'b'], lastSwipedId: 'b', random: seededRandomSource(seed) }));
      expect(out[0]).toBe('a');
    }
  });

  it('one-person deck stays that one person', () => {
    expect(ids(shuffleDeckRestart(cards(['solo']), { previousIds: ['solo'], lastSwipedId: 'solo', random: seededRandomSource(3) }))).toEqual(['solo']);
  });

  it('empty deck stays empty', () => {
    expect(shuffleDeckRestart([], { random: seededRandomSource(1) })).toEqual([]);
  });

  it('never adds anyone who was not eligible', () => {
    const out = ids(shuffleDeckRestart(cards(['a', 'b', 'c']), { previousIds: ['x', 'y', 'a', 'b', 'c'], random: seededRandomSource(9) }));
    expect(out.sort()).toEqual(['a', 'b', 'c']);
  });

  it('stored restart order is stable across re-renders and refetches; first pass keeps ranking', () => {
    const deck = cards(['a', 'b', 'c', 'd']);
    expect(ids(applyRestartOrder(deck, null))).toEqual(['a', 'b', 'c', 'd']);
    const order = ['c', 'a', 'd', 'b'];
    expect(ids(applyRestartOrder(deck, order))).toEqual(order);
    expect(ids(applyRestartOrder(deck, order))).toEqual(order);
    // refetch returns same people in a different ranked order, plus one new person: stored order kept, new one last
    expect(ids(applyRestartOrder(cards(['d', 'c', 'b', 'a', 'new']), order))).toEqual(['c', 'a', 'd', 'b', 'new']);
    // someone no longer eligible drops out without changing the rest
    expect(ids(applyRestartOrder(cards(['a', 'b', 'd']), order))).toEqual(['a', 'd', 'b']);
  });
});

describe('CTO-230 loop exclusions', () => {
  it('local loop brings back only passed people, never liked, matched or blocked', () => {
    const deck = cards(['p1', 'liked', 'matched', 'blocked', 'p2']);
    const loop = deckLoopCandidates(deck, {
      passedIds: new Set(['p1', 'liked', 'matched', 'blocked', 'p2']),
      likedIds: new Set(['liked']),
      matchedIds: new Set(['matched']),
      blockedIds: new Set(['blocked']),
    });
    expect(ids(loop)).toEqual(['p1', 'p2']);
  });

  it('loop mode excludes liked/super-liked/matched/blocked/reported and self, but not passes', () => {
    const src = read('services/discoverService.ts');
    expect(src).toContain("const loopExclude = new Set<string>([userId, ...blocked, ...matchedIds]);");
    expect(src).toContain("for (const sw of swipes) if (sw.action !== 'pass') loopExclude.add(sw.recipient_id);");
    expect(src).toContain("mode === 'loop' ? loopExclude : normalExclude");
    // blocked includes both directions plus reports (loadExclusions)
    expect(src).toContain("...(reportsResult.data || []).map((r: any) => r.reported_id)");
  });

  it('loop keeps the same basics, activity, gender, filter and score steps as the normal deck', () => {
    const src = read('services/discoverService.ts');
    // loop goes through the same buildDeckFromRows call; only sessionSeen is skipped for the loop
    expect(src).toContain("sessionSeen: options?.ignoreSessionSeen || mode === 'loop' ? undefined : sessionSeen");
    expect(src).toContain("filterRoommateCandidateIds(deckRows.map((r) => r.id)");
  });

  it('auto-loop only runs for callers that ask (roommate screens), not the Pi daily feed', () => {
    expect(read('screens/web/WebRoommatesScreen.tsx')).toContain('autoLoop: true');
    expect(read('screens/renter/RoommatesScreen.tsx')).toContain("supabaseFilters, 'normal', { autoLoop: true }");
    expect(read('services/piDailyFeedService.ts')).not.toContain('autoLoop');
  });

  it('swipes still go through record_swipe (server limits and checks unchanged)', () => {
    const src = read('services/discoverService.ts');
    expect(src).toContain("supabase.rpc('record_swipe', args)");
  });

  it('restart order is applied to the swipe view only, list keeps its sort', () => {
    const web = read('screens/web/WebRoommatesScreen.tsx');
    expect(web).toContain('let swipeDeck = applyRestartOrder(deck, restartOrderIds);');
    expect(web).toContain('cards={swipeDeck}');
    expect(web).not.toMatch(/visible\.map[\s\S]{0,80}applyRestartOrder/);
  });

  it('empty state no longer claims the user has seen everyone', () => {
    expect(read('components/EmptyDeckState.tsx')).not.toContain("You've seen everyone for now");
    expect(read('components/EmptyDeckState.tsx')).toContain('No roommates to show right now');
  });
});
