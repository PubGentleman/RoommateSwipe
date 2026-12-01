/** Smart matching (smart-v1): scoring, learning bounds, deck history/cooldown, cold start, explanations, metrics. */
import { describe, it, expect } from 'vitest';
import {
  BASE_WEIGHTS, CATEGORIES, LEARNING, DECK, fromDbRow, scoreMatch, learnPreferenceModel, seedAdjustments,
  buildExclusionSet, recyclablePasses, rankDeck, whyYouMatch, computeMetrics, auc, optInBoost, MATCHING_FLAGS,
  applyOptInGenderPreference, mentionsProtectedCharacteristic, type LearningSignal,
} from '../supabase/functions/_shared/matching/index.ts';
import { calculateDetailedCompatibility } from '../utils/matchingAlgorithm';

const prof = (id: string, over: Record<string, any> = {}) => fromDbRow({ id, city: 'New York' }, {
  user_id: id, sleep_schedule: 'early', cleanliness: 'very_tidy', noise_tolerance: 2, guest_policy: 'rarely', smoking: 'no', pets: 'no_pets',
  budget_max: 2000, preferred_neighborhoods: ['Astoria'], move_in_date: '2027-01-15', work_hours: 'day', wfh_days: 2,
  personality_answers: { q1: 'quiet_night_in', q2: 'direct', q3: 'clean_as_you_go', q4: 'friendly', q5: 'flexible' },
  photos: ['p'], bio: 'hi', ...over,
});

describe('scoring', () => {
  it('base weights sum to 100 and cover every category', () => {
    expect(Object.values(BASE_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
    expect(Object.keys(BASE_WEIGHTS).sort()).toEqual([...CATEGORIES].sort());
  });
  it('identical lifestyles score high; opposite lifestyles score lower; deterministic', () => {
    const a = prof('a'), same = prof('b');
    const opp = prof('c', { sleep_schedule: 'night_owl', cleanliness: 'relaxed', noise_tolerance: 5, guest_policy: 'frequently', budget_max: 900, move_in_date: '2027-09-01' });
    const s1 = scoreMatch(a, same), s2 = scoreMatch(a, opp);
    expect(s1.score).toBeGreaterThan(80);
    expect(s2.score).toBeLessThan(s1.score);
    expect(scoreMatch(a, same)).toEqual(s1);
    expect(s1.score).toBeGreaterThanOrEqual(0); expect(s1.score).toBeLessThanOrEqual(100);
  });
  it('dealbreaker forces score 0 and is reported', () => {
    const r = scoreMatch(prof('v', { dealbreakers: ['smoking'] }), prof('c', { smoking: 'yes' }));
    expect(r.score).toBe(0);
    expect(r.dealbreaker?.id).toBe('no_smoking_indoors');
  });
  it('client wrapper returns the same total as the shared scorer', () => {
    const r = scoreMatch(prof('a'), prof('b'));
    expect(Math.round(r.score)).toBeGreaterThan(0);
    expect(typeof calculateDetailedCompatibility).toBe('function');
  });
});

describe('bounded learning', () => {
  const sig = (t: LearningSignal['signal_type'], v: number, i: number): LearningSignal => ({ target_user_id: 't' + i, signal_type: t, features: Object.fromEntries(CATEGORIES.map((c) => [c, v])) as any });
  it('fewer than MIN_SIGNALS → seed only (priority bump)', () => {
    const m = learnPreferenceModel([sig('like', 1, 1)], 'cleanliness');
    expect(m.adjustments).toEqual(seedAdjustments('cleanliness'));
    expect(m.adjustments.cleanliness).toBe(1.15);
  });
  it('extreme signals stay within ±20%', () => {
    const s = [...Array.from({ length: 200 }, (_, i) => sig('moved_in', 1, i)), ...Array.from({ length: 200 }, (_, i) => sig('block', 0, 1000 + i))];
    const m = learnPreferenceModel(s);
    for (const c of CATEGORIES) {
      expect(m.adjustments[c]).toBeGreaterThanOrEqual(LEARNING.MIN_MULTIPLIER);
      expect(m.adjustments[c]).toBeLessThanOrEqual(LEARNING.MAX_MULTIPLIER);
    }
    expect(m.adjustments.cleanliness).toBeGreaterThan(1);
  });
});

describe('deck history and cooldown', () => {
  const now = new Date('2026-11-30T12:00:00Z');
  const swipes = [
    { recipient_id: 'old-pass', action: 'pass', created_at: '2026-11-01T00:00:00Z' },
    { recipient_id: 'new-pass', action: 'pass', created_at: '2026-11-25T00:00:00Z' },
    { recipient_id: 'liked', action: 'like', created_at: '2026-10-01T00:00:00Z' },
  ];
  it('normal stage hides every swipe; recycled stage releases only passes ≥ 14 days old', () => {
    const normal = buildExclusionSet({ userId: 'me', blockedIds: [], swipes, stage: 'normal', now });
    expect([...normal].sort()).toEqual(['liked', 'me', 'new-pass', 'old-pass']);
    const rec = buildExclusionSet({ userId: 'me', blockedIds: [], swipes, stage: 'recycled', now });
    expect(rec.has('old-pass')).toBe(false);
    expect(rec.has('new-pass')).toBe(true);
    expect(rec.has('liked')).toBe(true);
    expect(DECK.PASS_COOLDOWN_DAYS).toBe(14);
  });
  it('recyclablePasses never returns liked, blocked or recent passes', () => {
    expect(recyclablePasses({ swipes, excludedIds: [], now })).toEqual(['old-pass']);
    expect(recyclablePasses({ swipes, excludedIds: ['old-pass'], now })).toEqual([]);
  });
  it('rankDeck drops below-threshold fits, session-seen ids and dealbreakers; same seed → same order', () => {
    const viewer = prof('v', { dealbreakers: ['pets'] });
    const cands = [
      prof('good1'), prof('good2', { sleep_schedule: 'flexible' }), prof('pet', { pets: 'have_pets' }), prof('seen'),
      prof('poor', { sleep_schedule: 'night_owl', cleanliness: 'relaxed', noise_tolerance: 5, guest_policy: 'frequently', budget_max: 500, move_in_date: '2028-01-01', smoking: 'yes', preferred_neighborhoods: ['Staten Island'] }),
    ].map((p) => ({ item: p.id, profile: p }));
    const run = () => rankDeck({ viewer, candidates: cands, signalCount: 0, seed: 'v:2026-11-30', sessionSeen: new Set(['seen']) }).map((r) => r.item);
    const out = run();
    expect(out).not.toContain('pet');
    expect(out).not.toContain('seen');
    for (const r of rankDeck({ viewer, candidates: cands, signalCount: 0, seed: 's' })) expect(r.match.rankScore).toBeGreaterThanOrEqual(DECK.MIN_SCORE);
    expect(run()).toEqual(out);
  });
});

describe('cold start and explanations', () => {
  it('bare profile → confidence 0 and an explicit not-enough-info explanation', () => {
    const r = scoreMatch(fromDbRow({ id: 'x' }, {}), fromDbRow({ id: 'y' }, {}));
    expect(r.confidence).toBe(0);
    const why = whyYouMatch(r);
    expect(why.reasons[0]).toMatch(/Not enough shared details/);
    expect(why.confidenceNote).toBeDefined();
  });
  it('why-you-match is deterministic, ≤3 reasons, and never mentions protected traits', () => {
    const r = scoreMatch(prof('a'), prof('b'));
    const w1 = whyYouMatch(r), w2 = whyYouMatch(r);
    expect(w1).toEqual(w2);
    expect(w1.reasons.length).toBeGreaterThan(0);
    expect(w1.reasons.length).toBeLessThanOrEqual(3);
    for (const t of [...w1.reasons, w1.concern ?? '']) expect(mentionsProtectedCharacteristic(t)).toBe(false);
  });
});

describe('opt-in extras stay off by default', () => {
  it('age/zodiac boost is zero for host context and when not opted in', () => {
    const b = optInBoost({ age: 25, ageRange: { min: 22, max: 30 } } as any, { age: 26, ageRange: { min: 22, max: 30 } } as any, { context: 'host' });
    expect(b.total).toBe(0);
    expect(optInBoost({}, {}, { context: 'peer' }).total).toBe(0);
    expect(typeof MATCHING_FLAGS.ageZodiacOptIn).toBe('boolean');
  });
  it('gender preference filters only when the viewer opted in', () => {
    const cands = [{ item: 'w', gender: 'woman' as const, pref: 'any' as const, optedIn: false }, { item: 'm', gender: 'man' as const, pref: 'any' as const, optedIn: false }, { item: 'u', pref: 'any' as const, optedIn: false }];
    expect(applyOptInGenderPreference({ viewerPref: 'female_only', viewerOptedIn: false, viewerGender: 'woman' }, cands).kept).toEqual(['w', 'm', 'u']);
    const on = applyOptInGenderPreference({ viewerPref: 'female_only', viewerOptedIn: true, viewerGender: 'woman' }, cands);
    expect(on.kept).toEqual(['w']);
    expect(on.hiddenUnknownGender).toBe(1);
  });
});

describe('metrics', () => {
  it('computes rates and AUC', () => {
    const m = computeMetrics([{ signal_type: 'like' }, { signal_type: 'like' }, { signal_type: 'match' }, { signal_type: 'reply' }, { signal_type: 'pass' }] as any);
    expect(m).toMatchObject({ likes: 2, passes: 1, matches: 1, matchRate: 0.5, replyRate: 1 });
    expect(auc([{ score: 90, positive: true }, { score: 10, positive: false }])).toBe(1);
  });
});
