/** Native branch copy. Fix-everything (Dec 7 2026): items 1, 2, 3, 5, 7, 8, 9. Live DB checks are in /home/box/shared/roommateswipe/fixes-everything-1207.md. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';

const rpcCalls: Array<{ fn: string; args: any }> = [];
const invokeCalls: string[] = [];
let rpcImpl: (fn: string, args: any) => any = () => ({ data: null, error: null });
vi.mock('../lib/supabase', () => {
  const builder = () => {
    const q: any = {};
    for (const m of ['select', 'eq', 'neq', 'in', 'or', 'order', 'limit', 'single', 'maybeSingle', 'insert', 'update', 'upsert', 'is', 'not']) q[m] = () => q;
    q.then = (res: any) => Promise.resolve({ data: null, error: null }).then(res);
    return q;
  };
  return {
    supabase: {
      from: builder,
      rpc: (fn: string, args: any) => { rpcCalls.push({ fn, args }); return Promise.resolve(rpcImpl(fn, args)); },
      functions: { invoke: (name: string) => { invokeCalls.push(name); return Promise.resolve({ data: null, error: null }); } },
      auth: { getUser: async () => ({ data: { user: null } }) },
    },
  };
});

const prefModelCalls: string[] = [];
vi.mock('../utils/errorLogger', () => ({ createErrorHandler: () => () => {}, logError: () => {} }));
vi.mock('../services/matchLearningService', () => ({ logMatchSignal: async () => {}, getPreferenceModel: async (u: string) => { prefModelCalls.push(u); return { m: 1 }; }, refreshPreferenceModel: async () => {} }));
vi.mock('../services/matchWeightService', () => ({ getWeightProfile: async () => null, recordSwipeWithScores: async () => {}, recalculateLearnedWeights: async () => {} }));

import { storableDeckScore, recordSwipeAction, sendLike, loadPreferenceModelIfEnabled } from '../services/discoverService';
import { preferenceModelFlag, PREFERENCE_MODEL_ENABLED } from '../constants/preferenceModelFlag';
import { getGroups, groupSupportsInviteCode } from '../services/groupService';
import { isReligionRelatedTag } from '../supabase/functions/_shared/matching/fairHousing';
import { fromDbRow, scoreMatch } from '../supabase/functions/_shared/matching';
import { groupCommuteListingFit, blendGroupListingScore, groupScoreWithCommute, stationsNear } from '../utils/groupCommuteFit';
import { calculateGroupCompatibility } from '../utils/matchingAlgorithm';

beforeEach(() => { rpcCalls.length = 0; invokeCalls.length = 0; rpcImpl = () => ({ data: { id: 'c1' }, error: null }); });

describe('item 1: the card score is stored through record_swipe', () => {
  it('only integers 0-100 are sent', () => {
    expect(storableDeckScore(82.4)).toBe(82);
    expect(storableDeckScore('64')).toBe(64);
    expect(storableDeckScore(100.4)).toBe(100);
    expect(storableDeckScore(101)).toBeUndefined();
    expect(storableDeckScore(-1)).toBeUndefined();
    expect(storableDeckScore(NaN)).toBeUndefined();
    expect(storableDeckScore(undefined)).toBeUndefined();
    expect(storableDeckScore(null)).toBeUndefined();
  });
  it('passes p_score when known, omits it when unknown', async () => {
    await recordSwipeAction('u', 'r', 'like', 77.6);
    await recordSwipeAction('u', 'r', 'pass');
    expect(rpcCalls[0]).toEqual({ fn: 'record_swipe', args: { p_recipient_id: 'r', p_action: 'like', p_score: 78 } });
    expect(rpcCalls[1].args).toEqual({ p_recipient_id: 'r', p_action: 'pass' });
  });
  it('falls back to the 2-argument call on a server without draft 131', async () => {
    rpcImpl = (_fn, args) => (args.p_score !== undefined ? { data: null, error: { code: 'PGRST202' } } : { data: { id: 'c2' }, error: null });
    const card = await recordSwipeAction('u', 'r', 'like', 50);
    expect(card).toEqual({ id: 'c2' });
    expect(rpcCalls.map((c) => Object.keys(c.args).length)).toEqual([3, 2]);
  });
  it('native deck passes the shown % (RoommatesScreen storeScore)', () => {
    expect(fs.readFileSync('screens/renter/RoommatesScreen.tsx', 'utf8')).toMatch(/sendLike\(user!\.id, profileId, undefined, undefined, undefined, storeScore\)/);
  });
  it('a "New" card (storeScore null) stores no score', async () => {
    await sendLike('u', 'r', 40, undefined, undefined, null);
    expect(rpcCalls[0].args.p_score).toBeUndefined();
    await sendLike('u', 'r2', 82, undefined, undefined, 82);
    expect(rpcCalls.find((c) => c.args.p_recipient_id === 'r2')?.args.p_score).toBe(82);
  });
});

describe('item 2: no calculate-match-scores per like', () => {
  it('sendLike never invokes calculate-match-scores (or any paid AI function)', async () => {
    await sendLike('u', 'r', 70);
    expect(invokeCalls).not.toContain('calculate-match-scores');
    expect(invokeCalls.some((n) => /pi-|insight|explain|ai-/.test(n))).toBe(false);
  });
  it('the source no longer contains the per-like call', () => {
    const src = fs.readFileSync('services/discoverService.ts', 'utf8');
    expect(src).not.toMatch(/functions\.invoke\('calculate-match-scores'/);
  });
});

describe('item 3: preference model flag defaults off', () => {
  it('flag parsing', () => {
    expect(preferenceModelFlag(undefined)).toBe(false);
    expect(preferenceModelFlag('')).toBe(false);
    expect(preferenceModelFlag('1')).toBe(false);
    expect(preferenceModelFlag('TRUE')).toBe(true);
    expect(PREFERENCE_MODEL_ENABLED).toBe(false);
  });
  it('off -> no model and no query', async () => {
    expect(await loadPreferenceModelIfEnabled('u')).toBeNull();
    expect(prefModelCalls).toEqual([]);
    expect(await loadPreferenceModelIfEnabled('u2', true)).toEqual({ m: 1 });
  });
});

describe('item 5: open groups come from list_open_groups', () => {
  it('getGroups maps RPC rows (no member ids) and keeps the type filter and activity cutoff', async () => {
    const recent = new Date().toISOString();
    const old = new Date(Date.now() - 400 * 86400000).toISOString();
    rpcImpl = (fn) => fn === 'list_open_groups'
      ? { data: [
          { id: 'g1', name: 'A', member_count: 2, max_members: 4, type: 'roommate', last_activity_at: recent },
          { id: 'g2', name: 'B', member_count: 3, max_members: 4, type: 'preformed', last_activity_at: recent },
          { id: 'g3', name: 'C', member_count: 1, max_members: 4, type: 'roommate', last_activity_at: old },
        ], error: null }
      : { data: null, error: null };
    const rows: any[] = await getGroups(undefined, 'roommate');
    expect(rows.map((r) => r.id)).toEqual(['g1']);
    expect(rows[0].members).toEqual([]);
    expect(rows[0].member_count).toBe(2);
    expect(rpcCalls[0]).toEqual({ fn: 'list_open_groups', args: { p_city: null } });
  });
});

describe('item 8: inquiry groups have no invite code', () => {
  it('guard', () => {
    expect(groupSupportsInviteCode({ type: 'listing_inquiry' })).toBe(false);
    expect(groupSupportsInviteCode({ type: 'roommate' })).toBe(true);
    expect(groupSupportsInviteCode({})).toBe(true);
    expect(groupSupportsInviteCode(null)).toBe(false);
  });
  it('the web group page checks it before calling the RPC', () => {
    expect(fs.readFileSync('screens/web/WebGroupInfoScreen.tsx', 'utf8')).toMatch(/groupSupportsInviteCode\(d\)/);
  });
});

describe('item 9: religion-related interest tags carry no weight', () => {
  const prof = (interests: string[]) => ({ budget_max: 2000, preferred_neighborhoods: ['Astoria'], sleep_schedule: 'early', cleanliness: 4, interests });
  const pair = (a: string[], b: string[]) => scoreMatch(fromDbRow({ id: 'a', city: 'New York' }, prof(a)), fromDbRow({ id: 'b', city: 'New York' }, prof(b))).score;
  it('detects tags', () => {
    for (const t of ['halal', 'kosher', 'Shabbat dinners', 'Sikh community', 'bible_study', 'church choir', 'Ramadan', 'faith']) expect(isReligionRelatedTag(t)).toBe(true);
    for (const t of ['vegan', 'gluten_free', 'cooking', 'yoga', 'music']) expect(isReligionRelatedTag(t)).toBe(false);
  });
  it('sharing a religious tag does not change the score', () => {
    expect(pair(['halal', 'Shabbat dinners', 'Sikh community'], ['halal', 'Shabbat dinners', 'Sikh community'])).toBe(pair(['halal'], ['music']));
    expect(pair(['kosher', 'cooking'], ['kosher', 'cooking'])).toBe(pair(['cooking'], ['cooking']));
  });
  it('a religious tag alone is not an "answer" that unlocks starter defaults', () => {
    const r = scoreMatch(fromDbRow({ id: 'a', city: 'New York' }, { interests: ['halal'], sleep_schedule: 'flexible' }), fromDbRow({ id: 'b', city: 'New York' }, { interests: ['kosher'], sleep_schedule: 'flexible' }));
    const blank = scoreMatch(fromDbRow({ id: 'a', city: 'New York' }, { sleep_schedule: 'flexible' }), fromDbRow({ id: 'b', city: 'New York' }, { sleep_schedule: 'flexible' }));
    expect(r.score).toBe(blank.score);
  });
});

describe('item 7: group commute-area overlap', () => {
  const greenpoint = { lat: 40.731, lng: -73.9545 };
  const near = stationsNear(greenpoint);
  it('listing inside every member area -> 100 and worksForEveryone; one of two -> 50', () => {
    const f = groupCommuteListingFit([[...near, 5], [near[0], 9]], greenpoint);
    expect(f).toMatchObject({ active: true, score: 100, worksForEveryone: true, membersWithCommute: 2 });
    expect(groupCommuteListingFit([[near[0]], [1, 2]], greenpoint)).toMatchObject({ score: 50, worksForEveryone: false });
  });
  it('fewer than 2 commutes, or no exact listing point -> neutral (v22 formula)', () => {
    const one = groupCommuteListingFit([[near[0]], null, []], greenpoint);
    expect(one.active).toBe(false);
    expect(groupCommuteListingFit([[near[0]], [near[0]]], null).active).toBe(false);
    expect(blendGroupListingScore(0, 100, one)).toBe(55);
    expect(blendGroupListingScore(0, 100, { active: true, score: 100 })).toBe(70);
    expect(blendGroupListingScore(100, 100, { active: true, score: 0 })).toBe(75);
  });
  it('group number: commute counts 10 of 100 with the roommate curve; no overlap warns', () => {
    expect(groupScoreWithCommute(80, null).score).toBe(80);
    expect(groupScoreWithCommute(80, { membersWithCommute: 1, sharedCount: 0 }).score).toBe(80);
    const full = groupScoreWithCommute(80, { membersWithCommute: 2, sharedCount: 20, minAreaCount: 30 });
    expect(full.commuteSimilarity).toBe(1); expect(full.score).toBe(82);
    const none = groupScoreWithCommute(80, { membersWithCommute: 3, sharedCount: 0, minAreaCount: 30 });
    expect(none.score).toBe(73); expect(none.warning).toMatch(/commute/);
  });
  it('calculateGroupCompatibility exposes groupScore and leaves the pair average alone', () => {
    const m = (id: string) => ({ id, name: id, profileData: { budget: 2000, neighborhood: 'Astoria' } }) as any;
    const r = calculateGroupCompatibility([m('a'), m('b')], { membersWithCommute: 2, sharedCount: 0, minAreaCount: 10 });
    expect(r.groupScore).toBe(Math.round(r.averagePairwiseScore * 0.9 + 0.5));
    expect(calculateGroupCompatibility([m('a'), m('b')]).groupScore).toBe(calculateGroupCompatibility([m('a'), m('b')]).averagePairwiseScore);
  });
  it('the edge function source sends nothing to AI', () => {
    const src = fs.readFileSync('supabase/functions/match-groups-to-listings/index.ts', 'utf8');
    expect(src).not.toMatch(/anthropic|claude|openai|x\.ai|grok|functions\.invoke/i);
    expect(src).toMatch(/renter_commute_prefs/);
  });
});
