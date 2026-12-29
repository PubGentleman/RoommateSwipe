import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  QUICK_MATCH_QUESTIONS,
  CORE_QUICK_MATCH_IDS,
  evaluateQuickMatchTrigger,
  isEligibleLiveInHostForQuickMatch,
  isQuickMatchAnswered,
  isQuickMatchEligible,
  quickMatchProfileUpdate,
  selectNextPiQuestion,
} from '../utils/quickMatchQuestions';
import {
  classifyPracticalTier,
  piOrderSwipeDeck,
  type PiDeckCard,
} from '../utils/roommateSwipe';
import {
  computePiSkipAdjustments,
  extractSafeSwipeSignal,
  getPiSkipTraitHints,
  recordPiSwipeSignal,
  type PiSwipeSignal,
} from '../utils/piMatchmaker';
import {
  BASE_WEIGHTS,
  CATEGORIES,
  QUICK_MATCH_HABIT_KEYS,
  applyQuickMatchTags,
  fromDbRow,
  scoreMatch,
} from '../supabase/functions/_shared/matching';
import { scoreHousehold } from '../supabase/functions/_shared/liveInHost';

const read = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const liveInHost = (over: Record<string, any> = {}) => ({
  id: 'u-host',
  role: 'host',
  hostType: 'individual',
  onboardingStep: 'complete',
  hasLiveInListing: true,
  profileData: { preferences: {} },
  ...over,
});

describe('Pi Matchmaker: 24-question vetted library & Elon smoking tag audit', () => {
  it('contains all 24 vetted Fair Housing–safe questions (Core 8 + 16 daily-habit questions)', () => {
    expect(QUICK_MATCH_QUESTIONS).toHaveLength(24);
    expect(QUICK_MATCH_QUESTIONS.slice(0, 8).map((q) => q.id)).toEqual([...CORE_QUICK_MATCH_IDS]);
    const extendedIds = QUICK_MATCH_QUESTIONS.slice(8).map((q) => q.id);
    expect(extendedIds).toEqual([...QUICK_MATCH_HABIT_KEYS]);
    for (const q of QUICK_MATCH_QUESTIONS) {
      expect(q.prompt.length).toBeGreaterThan(8);
      expect(q.options.length).toBeGreaterThanOrEqual(3);
      expect(q.options.length).toBeLessThanOrEqual(4);
      expect(q.prompt).not.toMatch(/\b(occupation|job title|employer|race|religion|nationality|disability|age|gender|source of income)\b/i);
    }
  });

  it('stores all 16 new answers as hidden qm:<id>:<value> tags in profiles.dealbreakers', () => {
    let db: string[] = ['no_smokers'];
    for (const q of QUICK_MATCH_QUESTIONS.slice(8)) {
      const val = q.options[0].value;
      const update = quickMatchProfileUpdate(q.id, val, db);
      expect(update).not.toBeNull();
      expect(Array.isArray(update!.dealbreakers)).toBe(true);
      expect(update!.dealbreakers).toContain(`qm:${q.id}:${val}`);
      expect(update!.dealbreakers).toContain('no_smokers');
      db = update!.dealbreakers;
      expect(isQuickMatchAnswered(q.id, { dealbreakers: db })).toBe(true);
    }
  });

  it('Elon audit fix: applyQuickMatchTags accepts BOTH qm:smoking:outside and qm:smoking:only_outside cleanly', () => {
    const p1 = fromDbRow({ id: 'a' }, { budget_max: 2000, smoking: false, dealbreakers: ['qm:smoking:outside'] });
    const p2 = fromDbRow({ id: 'b' }, { budget_max: 2000, smoking: false, dealbreakers: ['qm:smoking:only_outside'] });
    expect(p1.smoking).toBe('outside');
    expect(p2.smoking).toBe('outside');

    const res = scoreMatch(p1, p2);
    const smokeCat = res.categories.find((c) => c.category === 'smoking');
    expect(smokeCat?.similarity).toBe(1);

    const bare = applyQuickMatchTags({ id: 'c', neighborhoods: [], quiz: {}, interests: [], dealbreakers: [] }, ['qm:smoking:only_outside']);
    expect(bare.smoking).toBe('outside');
  });

  it('preserves Errol weighting balance: ~46% practical logistics, ~35% Core 8 dealbreakers, ~19% capped daily-habit refinement', () => {
    expect(CATEGORIES).toHaveLength(15);
    const total = Object.values(BASE_WEIGHTS).reduce((a, b) => a + b, 0);
    expect(total).toBe(100);
    const logistics = BASE_WEIGHTS.location + BASE_WEIGHTS.budget + BASE_WEIGHTS.moveIn + BASE_WEIGHTS.commuteArea + BASE_WEIGHTS.transit;
    const coreDealbreakers = BASE_WEIGHTS.sleep + BASE_WEIGHTS.cleanliness + BASE_WEIGHTS.smoking + BASE_WEIGHTS.guests + BASE_WEIGHTS.noise + BASE_WEIGHTS.pets;
    const refinement = BASE_WEIGHTS.habits + BASE_WEIGHTS.work + BASE_WEIGHTS.expenses + BASE_WEIGHTS.interests;
    expect(logistics).toBe(46);
    expect(coreDealbreakers).toBe(35);
    expect(refinement).toBe(19);
    expect(refinement).toBeLessThanOrEqual(20);
  });

  it('scores all 16 new questions head-to-head while keeping unanswered questions neutral', () => {
    const sharedTags = QUICK_MATCH_HABIT_KEYS.map((k, idx) => `qm:${k}:${QUICK_MATCH_QUESTIONS[8 + idx].options[0].value}`);
    const oppositeTags = QUICK_MATCH_HABIT_KEYS.map((k, idx) => {
      const opts = QUICK_MATCH_QUESTIONS[8 + idx].options;
      return `qm:${k}:${opts[opts.length - 1].value}`;
    });

    const a = fromDbRow({ id: 'a' }, { budget_max: 2000, cleanliness: 4, dealbreakers: sharedTags });
    const bSame = fromDbRow({ id: 'b' }, { budget_max: 2000, cleanliness: 4, dealbreakers: sharedTags });
    const bDiff = fromDbRow({ id: 'c' }, { budget_max: 2000, cleanliness: 4, dealbreakers: oppositeTags });
    const bUnanswered = fromDbRow({ id: 'd' }, { budget_max: 2000, cleanliness: 4, dealbreakers: [] });

    const sameRes = scoreMatch(a, bSame);
    const diffRes = scoreMatch(a, bDiff);
    const unansweredRes = scoreMatch(a, bUnanswered);

    expect(sameRes.score).toBeGreaterThan(diffRes.score);
    expect(sameRes.categories.find((c) => c.category === 'habits')?.similarity).toBe(1);
    expect(diffRes.categories.find((c) => c.category === 'habits')?.similarity).toBeLessThan(0.4);
    expect(unansweredRes.categories.find((c) => c.category === 'habits')?.similarity).toBeNull();
    expect(unansweredRes.score).toBe(100);
  });

  it('keeps occupation 100% display-only and never scores or feeds occupation into MatchProfile', () => {
    const p1 = fromDbRow({ id: 'a', occupation: 'Nurse', what_i_do: 'ER Nurse' }, { budget_max: 2000, occupation: 'Nurse' });
    const p2 = fromDbRow({ id: 'b', occupation: 'Software Engineer', what_i_do: 'Coder' }, { budget_max: 2000, occupation: 'Software Engineer' });
    expect((p1 as any).occupation).toBeUndefined();
    expect((p2 as any).occupation).toBeUndefined();
    expect(scoreMatch(p1, p2).score).toBe(100);
  });
});

describe('Pi Matchmaker: Live-in host eligibility & head-to-head scoring (Fair Housing–compliant)', () => {
  it('allows eligible live-in hosts to receive the 24-question pop-up and excludes non-exempt landlords/agents/companies/whole-unit hosts', () => {
    expect(isEligibleLiveInHostForQuickMatch(liveInHost())).toBe(true);
    expect(isQuickMatchEligible(liveInHost())).toBe(true);

    const dLive = evaluateQuickMatchTrigger({ user: liveInHost(), snapshot: {}, listings: 2 });
    expect(dLive.show).toBe(true);
    expect(dLive.question?.id).toBe('smoking');
    expect(dLive.piIntro).toBeTruthy();

    expect(isEligibleLiveInHostForQuickMatch(liveInHost({ hostType: 'landlord' }))).toBe(false);
    expect(isEligibleLiveInHostForQuickMatch(liveInHost({ hostType: 'agent' }))).toBe(false);
    expect(isEligibleLiveInHostForQuickMatch(liveInHost({ hostType: 'broker' }))).toBe(false);
    expect(isEligibleLiveInHostForQuickMatch(liveInHost({ hostType: 'company' }))).toBe(false);
    expect(isEligibleLiveInHostForQuickMatch(liveInHost({ hasLiveInListing: false }), { isLiveInHost: false })).toBe(false);

    expect(evaluateQuickMatchTrigger({ user: liveInHost({ hostType: 'landlord' }), snapshot: {}, listings: 2 }).show).toBe(false);
    expect(evaluateQuickMatchTrigger({ user: liveInHost({ hostType: 'agent' }), snapshot: {}, listings: 2 }).show).toBe(false);
    expect(evaluateQuickMatchTrigger({ user: liveInHost({ hostType: 'company' }), snapshot: {}, listings: 2 }).show).toBe(false);
    expect(evaluateQuickMatchTrigger({ user: liveInHost({ hasLiveInListing: false }), isLiveInHost: false, snapshot: {}, listings: 2 }).show).toBe(false);
  });

  it('scores live-in host and renter answers head-to-head via scoreHousehold', () => {
    const hostP = fromDbRow(
      { id: 'host-1' },
      { cleanliness: 5, sleep_schedule: 'early_bird', dealbreakers: ['qm:smoking:outside', 'qm:dishesRule:right_away', 'qm:shoesInside:shoes_off'] },
    );
    const matchingRenter = fromDbRow(
      { id: 'r-1' },
      { cleanliness: 5, sleep_schedule: 'early_bird', dealbreakers: ['qm:smoking:only_outside', 'qm:dishesRule:right_away', 'qm:shoesInside:shoes_off'] },
    );
    const clashingRenter = fromDbRow(
      { id: 'r-2' },
      { cleanliness: 2, sleep_schedule: 'night_owl', dealbreakers: ['qm:smoking:yes', 'qm:dishesRule:next_morning', 'qm:shoesInside:shoes_on'] },
    );

    const good = scoreHousehold(hostP, matchingRenter)!;
    const bad = scoreHousehold(hostP, clashingRenter)!;
    expect(good.score).toBeGreaterThan(bad.score);
    expect(good.score).toBeGreaterThanOrEqual(95);
  });
});

describe('Pi Matchmaker: Opt-in Fair Housing–safe skip-pattern learning', () => {
  it('strictly gates recording, adjustments, and hints on pi_chat_learning_opt_in === true', () => {
    const card = { id: 'c1', budgetMax: 2800, neighborhood: 'Williamsburg', smoking: 'yes', occupation: 'Lawyer', age: 29, gender: 'woman', race: 'any' };
    expect(recordPiSwipeSignal([], card, 'pass', false)).toHaveLength(0);
    expect(recordPiSwipeSignal([], card, 'pass', undefined)).toHaveLength(0);

    const fakeSignals: PiSwipeSignal[] = [
      { action: 'pass', at: 1, traits: { budget: 3000, smoking: 'yes' } },
      { action: 'pass', at: 2, traits: { budget: 2900, smoking: 'yes' } },
      { action: 'like', at: 3, traits: { budget: 1800, smoking: 'no' } },
    ];
    expect(computePiSkipAdjustments(card, fakeSignals, false)).toEqual({ enabled: false, delta: 0 });
    expect(getPiSkipTraitHints(fakeSignals, false).topPassTraits).toEqual([]);
  });

  it('strips protected classes and occupation from swipe signals and applies bounded safe nudges when opted in', () => {
    const rawCard = {
      id: 'c1',
      budgetMax: 2200,
      neighborhood: 'Astoria',
      smoking: 'no',
      pets: 'open_to_pets',
      occupation: 'Teacher',
      whatIDo: 'High school teacher',
      age: 31,
      gender: 'man',
      religion: 'none',
      race: 'x',
      disability: 'none',
      familyStatus: 'single',
      sourceOfIncome: 'voucher',
    };
    const safe = extractSafeSwipeSignal(rawCard);
    expect(safe.budget).toBe(2200);
    expect(safe.neighborhood).toBe('astoria');
    expect(safe.borough).toBe('queens');
    expect(safe.smoking).toBe('no');
    for (const forbidden of ['occupation', 'whatIDo', 'age', 'gender', 'religion', 'race', 'disability', 'familyStatus', 'sourceOfIncome']) {
      expect((safe as any)[forbidden]).toBeUndefined();
    }

    let signals: PiSwipeSignal[] = [];
    signals = recordPiSwipeSignal(signals, { budgetMax: 3000, smoking: 'yes', neighborhood: 'Midtown' }, 'pass', true, 1);
    signals = recordPiSwipeSignal(signals, { budgetMax: 2900, smoking: 'yes', neighborhood: 'Midtown' }, 'pass', true, 2);
    signals = recordPiSwipeSignal(signals, { budgetMax: 1800, smoking: 'no', neighborhood: 'Astoria' }, 'like', true, 3);
    signals = recordPiSwipeSignal(signals, { budgetMax: 1900, smoking: 'no', neighborhood: 'Astoria' }, 'like', true, 4);

    const goodAdj = computePiSkipAdjustments({ budgetMax: 1850, smoking: 'no', neighborhood: 'Astoria' }, signals, true);
    const badAdj = computePiSkipAdjustments({ budgetMax: 2950, smoking: 'yes', neighborhood: 'Midtown' }, signals, true);
    expect(goodAdj.enabled).toBe(true);
    expect(goodAdj.delta).toBeGreaterThan(0);
    expect(badAdj.delta).toBeLessThan(0);
    expect(Math.abs(goodAdj.delta)).toBeLessThanOrEqual(8);
    expect(Math.abs(badAdj.delta)).toBeLessThanOrEqual(8);
  });
});

describe('Pi Matchmaker: Deck guardrails, small-pool widening, pacing & determinism', () => {
  const mkCard = (id: string, match: number, budgetMax: number, moveInDate: string, idx: number): PiDeckCard => ({
    id,
    match,
    budgetMax,
    moveInDate,
    deckRank: idx,
  });

  const viewer = { budget: 2000, moveInDate: '2027-02-01', piChatLearningOptIn: false };

  it('classifies practical guardrails cleanly (Tier 0 tight, Tier 1 flex, Tier 2 broad)', () => {
    expect(classifyPracticalTier(mkCard('a', 90, 2100, '2027-02-15', 0), viewer)).toBe(0);
    expect(classifyPracticalTier(mkCard('b', 90, 2600, '2027-02-15', 1), viewer)).toBe(1);
    expect(classifyPracticalTier(mkCard('c', 90, 3500, '2027-08-01', 2), viewer)).toBe(2);
    expect(classifyPracticalTier({ id: 'd', match: 80 }, viewer)).toBe(0);
  });

  it('leads with practical matches, interleaves strong & flex/discovery cards steadily, and is deterministic per session', () => {
    const cards: PiDeckCard[] = [
      mkCard('p1', 96, 2000, '2027-02-01', 0),
      mkCard('p2', 94, 2050, '2027-02-05', 1),
      mkCard('p3', 91, 1950, '2027-02-10', 2),
      mkCard('p4', 88, 2100, '2027-02-15', 3),
      mkCard('p5', 84, 1900, '2027-02-20', 4),
      mkCard('p6', 78, 2150, '2027-02-25', 5),
      mkCard('p7', 72, 2200, '2027-03-01', 6),
      mkCard('flex1', 92, 2650, '2027-02-01', 7),
      mkCard('far1', 95, 4200, '2027-09-01', 8),
    ];

    const run1 = piOrderSwipeDeck(cards, { viewer, sessionSeed: 'seed-1' });
    const run2 = piOrderSwipeDeck(cards, { viewer, sessionSeed: 'seed-1' });
    expect(run1.map((c) => c.id)).toEqual(run2.map((c) => c.id));
    expect(run1[0].id).toBe('p1');
    expect(run1[1].id).toBe('p2');
    expect(run1[2].id).toBe('flex1');
    expect(run1[run1.length - 1].id).toBe('far1');
  });

  it('progressively widens when practical pool is small (< 5) so the deck never runs dry', () => {
    const smallPool: PiDeckCard[] = [
      mkCard('p1', 90, 2000, '2027-02-01', 0),
      mkCard('p2', 85, 2050, '2027-02-10', 1),
      mkCard('t1a', 88, 2650, '2027-02-01', 2),
      mkCard('t2a', 82, 3800, '2027-08-01', 3),
    ];
    const ordered = piOrderSwipeDeck(smallPool, { viewer, minPracticalPool: 5, sessionSeed: 'seed-widen' });
    expect(ordered).toHaveLength(4);
    expect(ordered.map((c) => c.id)).toContain('t1a');
    expect(ordered.map((c) => c.id)).toContain('t2a');
  });
});

describe('Pi Matchmaker: Smart question timing & 4-surface wiring', () => {
  it('prioritizes Core 8 first, then uses opt-in skip signals for refinement selection', () => {
    const pCore = selectNextPiQuestion({ snapshot: {}, piChatLearningOptIn: true });
    expect(pCore.question?.id).toBe('smoking');
    expect(pCore.piIntro.length).toBeGreaterThan(10);

    const coreAnswered = Object.fromEntries(CORE_QUICK_MATCH_IDS.map((id) => [id, 'answered'])) as any;
    const budgetPasses: PiSwipeSignal[] = [
      { action: 'pass', at: 1, traits: { budget: 3200 } },
      { action: 'pass', at: 2, traits: { budget: 3100 } },
      { action: 'pass', at: 3, traits: { budget: 3000 } },
    ];
    const pOptIn = selectNextPiQuestion({
      snapshot: { localAnswers: coreAnswered },
      skipSignals: budgetPasses,
      piChatLearningOptIn: true,
    });
    expect(pOptIn.question?.signalTrait).toBe('budget');

    const pOptOut = selectNextPiQuestion({
      snapshot: { localAnswers: coreAnswered },
      skipSignals: budgetPasses,
      piChatLearningOptIn: false,
    });
    expect(pOptOut.question?.id).toBe('wfhSchedule');
  });

  it('wires Pi deck ordering and live-in host quick-match prompts across web & native surfaces', () => {
    expect(read('screens/web/WebRoommatesScreen.tsx')).toContain('piOrderSwipeDeck');
    expect(read('screens/web/WebRoommatesScreen.tsx')).toContain('persistPiSwipeSignal');
    expect(read('screens/renter/RoommatesScreen.tsx')).toContain('piOrderSwipeDeck');
    expect(read('screens/renter/RoommatesScreen.tsx')).toContain('persistPiSwipeSignal');
    expect(read('screens/web/host/WebHostBrowseRentersScreen.tsx')).toContain('<HostRoommatesDeckD3');
    const hostDeck = read('components/host/HostRoommatesDeckD3.tsx');
    expect(hostDeck).toContain('return (b.matchScore ?? 0) - (a.matchScore ?? 0);');
    expect(hostDeck).toContain("recordSwipeAction(");
    // D3 keeps the swipe card above the fold, without an extra prompt over the deck.
    expect(hostDeck).not.toContain('<QuickMatchQuestionPrompt');
    expect(read('screens/host/BrowseRentersScreen.tsx')).toContain('<QuickMatchQuestionPrompt surface="host_renters"');
  });
});

describe('Pi Matchmaker: Elon condition — "Wine night or 420" stays optional, skippable and never a hard filter', () => {
  const q = QUICK_MATCH_QUESTIONS.find((x) => x.id === 'alcohol420')!;

  it('is a refinement-tier question with a Skip for now control in the shared pop-up', () => {
    expect(q).toBeTruthy();
    expect(q.tier).toBe('refinement');
    expect(CORE_QUICK_MATCH_IDS).not.toContain('alcohol420');
    const modal = read('components/QuickMatchQuestionModal.tsx');
    expect(modal).toContain('testID="quick-match-skip"');
    expect(modal).toContain('Skip for now');
    // The skip control is not gated on a particular question id.
    expect(modal).not.toMatch(/alcohol420/);
  });

  it('stores only a private qm:alcohol420 tag and never creates a canonical dealbreaker', async () => {
    const { canonicalDealbreakers, findDealbreaker } = await import('../supabase/functions/_shared/matching');
    for (const o of q.options) {
      const upd = quickMatchProfileUpdate('alcohol420', o.value, ['no_pets'])!;
      expect(upd.dealbreakers).toEqual(['no_pets', `qm:alcohol420:${o.value}`]);
      expect(canonicalDealbreakers(upd.dealbreakers)).toEqual(['no_pets']);
      expect(upd.drugs_in_home).toBeUndefined();
      expect(upd.smoking).toBeUndefined();
    }
    // Opposite answers (neither vs 420 friendly) never fire a dealbreaker and never zero the score.
    const neither = fromDbRow({ id: 'a' }, { budget_max: 2000, dealbreakers: ['qm:alcohol420:neither'] });
    const friendly = fromDbRow({ id: 'b' }, { budget_max: 2000, dealbreakers: ['qm:alcohol420:420_friendly'] });
    expect(neither.drugsInHome).toBeUndefined();
    expect(friendly.drugsInHome).toBeUndefined();
    expect(neither.drinking).not.toBe('heavy');
    expect(friendly.drinking).not.toBe('heavy');
    expect(findDealbreaker(neither, friendly)).toBeNull();
    const res = scoreMatch(neither, friendly);
    expect(res.dealbreaker).toBeNull();
    expect(res.score).toBeGreaterThan(0);
    expect(res.rankScore).toBeGreaterThan(0);
    // Even against a "no heavy drinking" / "no drugs" preference, the answer is not treated as a violation.
    const strict = fromDbRow({ id: 'c' }, { budget_max: 2000, dealbreakers: ['no_heavy_drinking', 'no_drugs'] });
    expect(findDealbreaker(strict, friendly)).toBeNull();
  });

  it('skipping it stays neutral and it never acts as a deck guardrail', () => {
    const skipped = fromDbRow({ id: 's' }, { budget_max: 2000, dealbreakers: [] });
    expect(skipped.quickMatch?.alcohol420).toBeUndefined();
    const answered = fromDbRow({ id: 't' }, { budget_max: 2000, dealbreakers: ['qm:alcohol420:neither'] });
    expect(scoreMatch(skipped, answered).dealbreaker).toBeNull();
    expect(read('utils/roommateSwipe.ts')).not.toMatch(/alcohol420|420/);
  });

  it('smoking stays a soft preference weight (only an explicit no-smoking-indoors dealbreaker filters)', () => {
    const smoker = fromDbRow({ id: 'a' }, { budget_max: 2000, smoking: true, dealbreakers: ['qm:smoking:yes'] });
    const nonSmoker = fromDbRow({ id: 'b' }, { budget_max: 2000, smoking: false, dealbreakers: ['qm:smoking:no'] });
    const res = scoreMatch(nonSmoker, smoker);
    expect(res.dealbreaker).toBeNull();
    expect(res.score).toBeGreaterThan(0);
  });
});
