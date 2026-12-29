/**
 * Elite features + host-with-roommate-profile rule (branch renter-plans-1215; Errol, Dec 15 2026 12:10 AM ET).
 * The paid renter plans stay OFF by default; these tests drive the ON paths through injected flags / deps.
 */
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'fs';
import path from 'path';
import {
  promotePriority, swipeCounterLabel, swipesLeft, countsAsRenterForRoommateGates, resolveRenterAccess,
  isRenterEliteRequiredError, isEliteBoostUsedError, ELITE_PRIORITY_LIFT, ELITE_MONTHLY_BOOST_HOURS, RENTER_TIER_LIMITS,
  type RenterAccess,
} from '../supabase/functions/_shared/renterPaywall.ts';
import { RENTER_PAID_PLANS } from '../supabase/functions/_shared/pricing.ts';
import { readRoleRow, isMissingColumnError, eliteIdsAmong, getRenterAccess as serverAccess, _resetRenterPaywallCache } from '../supabase/functions/_shared/renterPaywallServer.ts';
import { resolveRenterPurchase, PurchaseError } from '../supabase/functions/_shared/billing.ts';
import {
  fetchPriorityIds, getEliteBoost, claimEliteBoost, EliteBoostError, eliteBoostFromRpc, nextBoostLabel, NO_ELITE_BOOST,
  fetchHiddenLikeCount, hiddenLikesLine, handleUndoRefusal, fetchDirectUnreadCounts, sumCounts,
} from '../services/renterEliteService';
import { usageFromRpc, noteRenterSwipe, getRenterSwipeUsage, getRenterAccess, clearRenterAccessCache } from '../services/renterPaywallService';
import { onRenterPaywallRequest, onRenterAccessChanged } from '../utils/renterPaywallEvents';
import {
  advancedFactsOfProfile, passesAdvancedFilters, toggleAdvanced, advancedFilterLabels, advancedFilterCount,
} from '../utils/advancedRoommateFilters';
import { RenterSwipeCounterView, RenterSwipeCounter } from '../components/renterPaywall/RenterSwipeCounter';
import { EliteBoostCardView, eliteBoostCardMode, EliteBoostCard } from '../components/renterPaywall/EliteBoostCard';
import { RenterHiddenLikesTeaserView } from '../components/renterPaywall/RenterHiddenLikesTeaser';

vi.mock('@expo/vector-icons', () => import('./mocks/vectorIcons'));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('@react-navigation/native', () => ({ useNavigation: () => ({}), useRoute: () => ({ params: {} }), useFocusEffect: () => {} }));

const ROOT = path.resolve(__dirname, '..');
const src = (p: string) => readFileSync(path.join(ROOT, p), 'utf8');
const UID = '4062bad3-1a72-4688-bb1e-2328e61ab661';
const text = (el: React.ReactElement) => renderToStaticMarkup(el).replace(/<[^>]+>/g, ' ').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

const PLUS: RenterAccess = { gated: true, tier: 'plus', exempt: null };
const ELITE: RenterAccess = { gated: true, tier: 'elite', exempt: null };
const FREE: RenterAccess = { gated: true, tier: 'free', exempt: null };
const OFF: RenterAccess = { gated: false, tier: 'free', exempt: 'paywall_off' };

function fakeAdmin(seed: { users?: any[]; subs?: any[]; config?: any[]; noColumn?: boolean; renterPlans?: any[]; noRenterTable?: boolean } = {}) {
  const tables: Record<string, any[]> = { users: seed.users ?? [], subscriptions: seed.subs ?? [], app_config: seed.config ?? [], admin_users: [], renter_plan_subscriptions: seed.renterPlans ?? [] };
  const selects: string[] = [];
  return {
    selects,
    from(name: string) {
      const rows = tables[name];
      if (!rows) throw new Error('unexpected table ' + name);
      const q: any = { _f: [] as [string, any][], _in: null as null | [string, any[]], _sel: '' };
      const run = () => rows.filter((r) => q._f.every(([k, v]: [string, any]) => r[k] === v) && (!q._in || q._in[1].includes(r[q._in[0]])));
      const result = () => (seed.noColumn && name === 'users' && /roommate_profile_visible/.test(q._sel)
        ? { data: null, error: { code: '42703', message: 'column users.roommate_profile_visible does not exist' } }
        : seed.noRenterTable && name === 'renter_plan_subscriptions'
          ? { data: null, error: { code: '42P01', message: 'relation "public.renter_plan_subscriptions" does not exist' } }
          : null);
      q.select = (s: string) => { q._sel = s; if (name === 'users') selects.push(s); return q; };
      q.eq = (k: string, v: any) => { q._f.push([k, v]); return q; };
      q.in = (k: string, v: any[]) => { q._in = [k, v]; return q; };
      q.maybeSingle = () => Promise.resolve(result() ?? { data: run()[0] ?? null, error: null });
      q.then = (res: any) => res(result() ?? { data: run(), error: null });
      return q;
    },
  };
}
const ON = [{ key: 'renter_paywall_enabled', value: true }];

describe('pricing / limits for the Elite extras', () => {
  it('Elite: 24h monthly boost and a priority lift; Plus has neither; Plus keeps 50 swipes, Elite unlimited', () => {
    expect(RENTER_PAID_PLANS.renter_elite.freeBoostHours).toBe(24);
    expect(RENTER_PAID_PLANS.renter_plus.freeBoostHours).toBe(0);
    expect(RENTER_PAID_PLANS.renter_plus.priorityLift).toBe(0);
    expect(ELITE_PRIORITY_LIFT).toBeGreaterThan(0);
    expect(ELITE_MONTHLY_BOOST_HOURS).toBe(24);
    expect(RENTER_TIER_LIMITS.plus.dailyRoommateSwipes).toBe(50);
    expect(RENTER_TIER_LIMITS.elite.dailyRoommateSwipes).toBe(-1);
  });
});

describe('a) priority placement', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  it('moves an Elite candidate up at most the lift, keeps everyone else in order, adds nobody', () => {
    const out = promotePriority(ids, (x) => x === 'f', 3);
    expect(out).toEqual(['a', 'b', 'f', 'c', 'd', 'e', 'g']);
    expect([...out].sort()).toEqual(ids);
  });
  it('never jumps over the floor (boosted block) or an earlier priority item; no-op with none / lift 0', () => {
    expect(promotePriority(ids, (x) => x === 'c', 3, 1)).toEqual(['a', 'c', 'b', 'd', 'e', 'f', 'g']);
    expect(promotePriority(ids, (x) => x === 'b' || x === 'c', 3)).toEqual(['b', 'c', 'a', 'd', 'e', 'f', 'g']);
    expect(promotePriority(ids, () => false)).toEqual(ids);
    expect(promotePriority(ids, () => true, 0)).toEqual(ids);
  });
  it('fetchPriorityIds: no network while OFF; server answer while ON; errors give no priority', async () => {
    const rpc = vi.fn(async () => ({ data: ['b', { roommate_priority_ids: 'c' }], error: null }));
    expect((await fetchPriorityIds(['a', 'b'], { enabled: false, rpc })).size).toBe(0);
    expect(rpc).not.toHaveBeenCalled();
    expect([...(await fetchPriorityIds(['a', 'b', 'c'], { enabled: true, rpc }))]).toEqual(['b', 'c']);
    expect(rpc).toHaveBeenCalledWith('roommate_priority_ids', { p_candidate_ids: ['a', 'b', 'c'] });
    expect((await fetchPriorityIds(['a'], { enabled: true, rpc: async () => ({ data: null, error: { code: 'PGRST202' } }) })).size).toBe(0);
  });
  it('eliteIdsAmong (pi-rerank-deck): empty while OFF; only active Elite subscribers while ON', async () => {
    const subs = [
      { user_id: 'x', plan: 'renter_elite', status: 'active', current_period_end: '2099-01-01' },
      { user_id: 'y', plan: 'renter_plus', status: 'active', current_period_end: '2099-01-01' },
      { user_id: 'z', plan: 'renter_elite', status: 'canceled', current_period_end: '2000-01-01' },
    ];
    _resetRenterPaywallCache();
    expect((await eliteIdsAmong(fakeAdmin({ subs }), ['x', 'y', 'z'])).size).toBe(0);
    _resetRenterPaywallCache();
    expect([...(await eliteIdsAmong(fakeAdmin({ subs, config: ON }), ['x', 'y', 'z']))]).toEqual(['x']);
    _resetRenterPaywallCache();
  });
  it('wired into the deck (app), the web Best Match sort and pi-rerank-deck (server)', () => {
    const deck = src('services/discoverService.ts');
    expect(deck).toMatch(/fetchPriorityIds\(/);
    expect(deck).toMatch(/promotePriority\(/);
    const web = src('screens/web/WebRoommatesScreen.tsx');
    expect(web).toMatch(/promotePriority\(list/);
    const pi = src('supabase/functions/pi-rerank-deck/index.ts');
    expect(pi).toMatch(/eliteIdsAmong\(/);
    expect(pi.match(/withPriority\(/g)?.length).toBeGreaterThanOrEqual(2);
  });
});

describe('b) Elite monthly free boost', () => {
  it('maps the server state and labels the next month', () => {
    const st = eliteBoostFromRpc({ eligible: true, period: '2026-12-01', claimed_at: '2026-12-15T05:00:00Z', boost_expires_at: '2026-12-16T05:00:00Z', next_period: '2027-01-01' });
    expect(st.claimedAt).toBeTruthy();
    expect(nextBoostLabel(st)).toBe('Your next free boost is ready on January 1.');
    expect(eliteBoostFromRpc(null)).toEqual(NO_ELITE_BOOST);
    expect(nextBoostLabel(NO_ELITE_BOOST)).toBeNull();
  });
  it('get/claim do nothing while OFF', async () => {
    const rpc = vi.fn();
    expect(await getEliteBoost({ enabled: false, rpc: rpc as any })).toEqual(NO_ELITE_BOOST);
    await expect(claimEliteBoost({ enabled: false, rpc: rpc as any })).rejects.toBeInstanceOf(EliteBoostError);
    expect(rpc).not.toHaveBeenCalled();
  });
  it('claim: success returns the end time; second claim = already_used; Plus = elite_required + paywall', async () => {
    const ok = await claimEliteBoost({ enabled: true, rpc: async () => ({ data: [{ status: 'applied', expires_at: '2026-12-16T05:00:00Z' }], error: null }) });
    expect(ok.expiresAt).toBe('2026-12-16T05:00:00Z');
    const used: any = await claimEliteBoost({ enabled: true, rpc: async () => ({ data: null, error: { message: "rhome_elite_boost_used: You already used this month's free boost. The next one is ready on January 1.", hint: 'rhome_elite_boost_used' } }) }).catch((e) => e);
    expect(used.kind).toBe('already_used');
    expect(used.message).toMatch(/^You already used/);
    const reasons: string[] = [];
    const off = onRenterPaywallRequest((r) => reasons.push(r));
    const plus: any = await claimEliteBoost({ enabled: true, rpc: async () => ({ data: null, error: { message: 'rhome_renter_elite_required: The free monthly boost is part of Rhome Elite.', hint: 'rhome_renter_elite_required' } }) }).catch((e) => e);
    off();
    expect(plus.kind).toBe('elite_required');
    expect(reasons).toEqual(['monthly_boost']);
    const fail: any = await claimEliteBoost({ enabled: true, rpc: async () => ({ data: null, error: { message: 'boom' } }) }).catch((e) => e);
    expect(fail.kind).toBe('failed');
  });
  it('error markers', () => {
    expect(isEliteBoostUsedError({ message: 'rhome_elite_boost_used: x' })).toBe(true);
    expect(isRenterEliteRequiredError({ hint: 'rhome_renter_elite_required' })).toBe(true);
    expect(isRenterEliteRequiredError({ message: 'other' })).toBe(false);
  });
  it('card: teaser for Plus, claim button for Elite, used state with next date; nothing while OFF', () => {
    expect(eliteBoostCardMode(false, null)).toBe('teaser');
    expect(eliteBoostCardMode(true, null)).toBe('loading');
    expect(eliteBoostCardMode(true, { ...NO_ELITE_BOOST, eligible: true })).toBe('ready');
    expect(eliteBoostCardMode(true, { ...NO_ELITE_BOOST, eligible: true, claimedAt: 'x', nextPeriod: '2027-01-01' })).toBe('used');
    expect(text(<EliteBoostCardView mode="teaser" state={null} />)).toMatch(/one free 24-hour profile boost every month/);
    expect(text(<EliteBoostCardView mode="ready" state={{ ...NO_ELITE_BOOST, eligible: true }} />)).toMatch(/Use my free boost/);
    expect(text(<EliteBoostCardView mode="used" state={{ ...NO_ELITE_BOOST, claimedAt: 'x', boostExpiresAt: '2000-01-01T00:00:00Z', nextPeriod: '2027-01-01' }} />)).toMatch(/used this month's free boost.*January 1/);
    expect(renderToStaticMarkup(<EliteBoostCard />)).toBe('');
    expect(src('screens/web/WebProfileBoostScreen.tsx')).toMatch(/<EliteBoostCard onClaimed=\{load\} \/>/);
  });
});

describe('c) advanced filters: pets and schedule', () => {
  const dogOwner = { pets: 'has_dogs', pet_kinds: ['dog'], sleep_schedule: 'night_owl', home_during_day: true };
  const catOwner = { has_pets: true, pet_kinds: ['cat'], sleep_schedule: 'early_bird', home_during_day: false };
  const noPets = { pets: 'no_pets', has_pets: false, sleep_schedule: 'normal', wfh: true };
  const blank = {};
  it('reads facts from the public profile columns', () => {
    expect(advancedFactsOfProfile(dogOwner)).toMatchObject({ hasDog: true, hasCat: false, hasAnyPet: true });
    expect(advancedFactsOfProfile(noPets)).toMatchObject({ saysNoPets: true, worksFromHome: true });
    expect(advancedFactsOfProfile(null)).toMatchObject({ hasAnyPet: false, saysNoPets: false, sleep: null, homeDuringDay: null });
  });
  it('pets: hides only people whose profile does not fit; blank answers are kept', () => {
    const keep = (choice: any) => [dogOwner, catOwner, noPets, blank].map((p) => passesAdvancedFilters(p, choice));
    expect(keep({ pets: ['no_pets'], schedule: [] })).toEqual([false, false, true, true]);
    expect(keep({ pets: ['has_pets'], schedule: [] })).toEqual([true, true, false, true]);
    expect(keep({ pets: ['no_dogs'], schedule: [] })).toEqual([false, true, true, true]);
    expect(keep({ pets: ['no_cats'], schedule: [] })).toEqual([true, false, true, true]);
  });
  it('schedule: early bird / night owl / home / out during the day; several choices must all fit', () => {
    const keep = (choice: any) => [dogOwner, catOwner, noPets, blank].map((p) => passesAdvancedFilters(p, choice));
    expect(keep({ pets: [], schedule: ['early_bird'] })).toEqual([false, true, true, true]);
    expect(keep({ pets: [], schedule: ['night_owl'] })).toEqual([true, false, true, true]);
    expect(keep({ pets: [], schedule: ['home_during_day'] })).toEqual([true, false, true, true]);
    expect(keep({ pets: [], schedule: ['out_during_day'] })).toEqual([false, true, false, true]);
    expect(keep({ pets: ['no_dogs'], schedule: ['early_bird'] })).toEqual([false, true, true, true]);
    expect(passesAdvancedFilters(dogOwner, { pets: [], schedule: [] })).toBe(true);
  });
  it('opposite choices replace each other; labels and counts', () => {
    expect(toggleAdvanced(['no_pets'], 'has_pets')).toEqual(['has_pets']);
    expect(toggleAdvanced(['no_dogs'], 'no_cats')).toEqual(['no_dogs', 'no_cats']);
    expect(toggleAdvanced(['early_bird'], 'early_bird')).toEqual([]);
    expect(advancedFilterLabels({ pets: ['no_dogs'], schedule: ['night_owl'] })).toEqual(['No dogs', 'Night owl']);
    expect(advancedFilterCount({ pets: ['no_dogs'], schedule: ['night_owl'] })).toBe(2);
  });
  it('phone sheet and web panel: shown only while ON, Elite-locked, stripped when locked, applied to the deck rows', () => {
    const sheet = src('components/RoommateFilterSheet.tsx');
    expect(sheet).toMatch(/RENTER_PAYWALL_ENABLED \? \(/);
    expect(sheet).toMatch(/lifestyle: \[\], pets: \[\], schedule: \[\]/);
    expect(sheet).toMatch(/passesAdvancedFilters\(p\._deckRow\?\.profile/);
    expect(sheet).toMatch(/filters are part of Rhome Elite/);
    const web = src('screens/web/WebRoommatesScreen.tsx');
    expect(web).toMatch(/RENTER_PAYWALL_ENABLED \? \(\s*<View testID="web-advanced-elite-filters"/);
    expect(web).toMatch(/requestRenterPaywall\('advanced_filters'\)/);
    expect(web).toMatch(/passesAdvancedFilters\(c\.profileRow/);
  });
});

describe('d) daily swipe counter', () => {
  it('Plus: N of 50 left; Elite: unlimited; nothing for free / exempt / OFF', () => {
    expect(swipeCounterLabel(PLUS, { swipesToday: 13, swipeLimit: 50 })).toBe('37 of 50 swipes left today');
    expect(swipeCounterLabel(PLUS, { swipesToday: 80, swipeLimit: 50 })).toBe('0 of 50 swipes left today');
    expect(swipeCounterLabel(PLUS, null)).toBe('50 of 50 swipes left today');
    expect(swipeCounterLabel(ELITE, null)).toBe('Unlimited swipes');
    expect(swipeCounterLabel(FREE, null)).toBeNull();
    expect(swipeCounterLabel(OFF, null)).toBeNull();
    expect(swipesLeft(PLUS, { swipesToday: 45, swipeLimit: 50 })).toBe(5);
    expect(swipesLeft(ELITE, null)).toBeNull();
  });
  it('usage comes from my_renter_access and follows swipes / undos locally', async () => {
    expect(usageFromRpc({ enabled: false, swipes_today: 3 })).toBeNull();
    expect(usageFromRpc([{ enabled: true, swipes_today: 3, swipe_limit: 50 }])).toEqual({ swipesToday: 3, swipeLimit: 50 });
    clearRenterAccessCache();
    await getRenterAccess(UID, { force: true, enabled: true, deps: { rpc: async () => ({ data: { enabled: true, tier: 'plus', swipes_today: 3, swipe_limit: 50 }, error: null }) } as any });
    expect(getRenterSwipeUsage()).toEqual({ swipesToday: 3, swipeLimit: 50 });
    const kinds: string[] = [];
    const off = onRenterAccessChanged((k) => kinds.push(k));
    noteRenterSwipe(1, true); noteRenterSwipe(1, true); noteRenterSwipe(-1, true);
    noteRenterSwipe(1, false);
    off();
    expect(getRenterSwipeUsage()?.swipesToday).toBe(4);
    expect(kinds).toEqual(['usage', 'usage', 'usage']);
    clearRenterAccessCache();
  });
  it('pill: low-count styling + Elite link at 0; renders nothing while OFF', () => {
    expect(text(<RenterSwipeCounterView label="37 of 50 swipes left today" left={37} />)).toBe('37 of 50 swipes left today');
    expect(text(<RenterSwipeCounterView label="0 of 50 swipes left today" left={0} />)).toMatch(/Go unlimited with Elite/);
    expect(renderToStaticMarkup(<RenterSwipeCounterView label={null} left={null} />)).toBe('');
    expect(renderToStaticMarkup(<RenterSwipeCounter />)).toBe('');
    expect(src('screens/renter/RoommatesScreen.tsx')).toMatch(/<RenterSwipeCounter compact \/>/);
    expect(src('screens/web/WebRoommatesScreen.tsx')).toMatch(/<RenterSwipeCounter \/>/);
    expect(src('services/discoverService.ts')).toMatch(/noteRenterSwipe\(1\)/);
    expect(src('services/discoverService.ts')).toMatch(/noteRenterSwipe\(-1\)/);
  });
});

describe('e) server enforcement: who liked you, undo, read receipts', () => {
  it('who liked you: count only, as a teaser line', async () => {
    expect(await fetchHiddenLikeCount({ enabled: false, rpc: vi.fn() as any })).toBeNull();
    expect(await fetchHiddenLikeCount({ enabled: true, rpc: async () => ({ data: 3, error: null }) })).toBe(3);
    expect(await fetchHiddenLikeCount({ enabled: true, rpc: async () => ({ data: null, error: { message: 'x' } }) })).toBeNull();
    expect(hiddenLikesLine(0)).toBeNull();
    expect(hiddenLikesLine(1)).toBe('1 person liked you.');
    expect(text(<RenterHiddenLikesTeaserView count={3} />)).toBe('3 people liked you. Upgrade to Elite to see who.');
    expect(src('components/renterPaywall/RenterGate.tsx')).toMatch(/reason !== 'see_who_liked'[\s\S]*<RenterHiddenLikesTeaser \/>/);
  });
  it('undo: the server refusal opens the Elite paywall (only while ON)', () => {
    const reasons: string[] = [];
    const off = onRenterPaywallRequest((r) => reasons.push(r));
    const err = { message: 'rhome_renter_elite_required: Undo is part of Rhome Elite.' };
    expect(handleUndoRefusal(err, false)).toBe(false);
    expect(handleUndoRefusal({ message: 'other' }, true)).toBe(false);
    expect(handleUndoRefusal(err, true)).toBe(true);
    off();
    expect(reasons).toEqual(['undo_last_swipe']);
    expect(src('services/discoverService.ts')).toMatch(/handleUndoRefusal\(/);
  });
  it('unread counts: server RPC (reader position aware), falls back to the old read=false count', async () => {
    const legacy = vi.fn(async () => new Map([['m1', 9]]));
    const viaRpc = await fetchDirectUnreadCounts('u', ['m1', 'm2'], { enabled: true, rpc: async () => ({ data: [{ match_id: 'm1', unread: 2 }, { match_id: 'm2', unread: 0 }], error: null }), legacy });
    expect(Object.fromEntries(viaRpc)).toEqual({ m1: 2, m2: 0 });
    expect(sumCounts(viaRpc)).toBe(2);
    expect(legacy).not.toHaveBeenCalled();
    const missing = await fetchDirectUnreadCounts('u', ['m1'], { enabled: true, rpc: async () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }), legacy });
    expect(missing.get('m1')).toBe(9);
    const thrown = await fetchDirectUnreadCounts('u', ['m1'], { enabled: true, rpc: async () => { throw new Error('net'); }, legacy });
    expect(thrown.get('m1')).toBe(9);
    expect((await fetchDirectUnreadCounts('u', [], { legacy })).size).toBe(0);
    const offRpc = vi.fn();
    expect((await fetchDirectUnreadCounts('u', ['m1'], { enabled: false, rpc: offRpc as any, legacy })).get('m1')).toBe(9);
    expect(offRpc).not.toHaveBeenCalled();
    expect(src('services/messageService.ts')).toMatch(/fetchDirectUnreadCounts\(/);
    expect(src('screens/host/HostDashboardScreen.tsx')).toContain('<HostDashboardD3');
    const hostNav = src('navigation/HostTabNavigator.tsx');
    expect(hostNav).toContain('unreadMessageCount');
    expect(hostNav).toContain("const badgeCount = route.name === 'Messages' ? unreadMessageCount : unreadCount;");
  });
});

describe('f) web chat read receipts', () => {
  it('Read / Sent on my own 1:1 messages, free for everyone (CTO-63)', () => {
    const web = src('screens/web/WebChatScreen.tsx');
    expect(web).toMatch(/webReceiptsVisible\(RENTER_PAYWALL_ENABLED, !!chatGroupId, renterAccess\.loading, renterAccess\.eliteLocked\('read_receipts'\)\)/);
    expect(web).toMatch(/showReceipts && isMe && !m\.id\.startsWith\('temp-'\)/);
    expect(web).toMatch(/subscribeToMessageReads\(matchId/);
    expect(src('services/messageService.ts')).toMatch(/event: 'UPDATE', schema: 'public', table: 'messages'/);
  });
  it('visibility rule and read detection', async () => {
    const { webReceiptsVisible, isMessageRead, WebReadReceipt } = await import('../components/renterPaywall/WebReadReceipt');
    // CTO-63 (Dec 11): read receipts are free, so they show even while the renter paywall switch is OFF.
    expect(webReceiptsVisible(false, false, false, false)).toBe(true);
    expect(webReceiptsVisible(true, true, false, false)).toBe(false);
    expect(webReceiptsVisible(true, false, true, false)).toBe(false);
    expect(webReceiptsVisible(true, false, false, true)).toBe(true); // free for everyone
    expect(webReceiptsVisible(true, false, false, false)).toBe(true);
    expect(isMessageRead({ read: false, read_at: null })).toBe(false);
    expect(isMessageRead({ read_at: '2026-12-15T05:00:00Z' })).toBe(true);
    expect(text(<WebReadReceipt read />)).toBe('Read');
    expect(text(<WebReadReceipt read={false} />)).toBe('Sent');
  });
});

describe('host with a roommate profile counts as a renter (integration point for branch host-roommate-profile-1214)', () => {
  it('rule: renter, or host with roommate_profile_visible = true', () => {
    expect(countsAsRenterForRoommateGates({ role: 'renter' })).toBe(true);
    expect(countsAsRenterForRoommateGates({ role: 'host' })).toBe(false);
    expect(countsAsRenterForRoommateGates({ role: 'host', roommate_profile_visible: true })).toBe(true);
    expect(countsAsRenterForRoommateGates({ role: 'host', roommateProfileVisible: true })).toBe(true);
    expect(countsAsRenterForRoommateGates({ role: 'host', roommate_profile_visible: false })).toBe(false);
    expect(countsAsRenterForRoommateGates({ role: 'company', roommate_profile_visible: true })).toBe(false);
    expect(countsAsRenterForRoommateGates(null)).toBe(false);
    expect(resolveRenterAccess({ paywallEnabled: true, role: 'host' }).gated).toBe(false);
    expect(resolveRenterAccess({ paywallEnabled: true, role: 'host', roommateProfileVisible: true })).toMatchObject({ gated: true, tier: 'free' });
  });
  it('same rule and name as the host-roommate branch helper', () => {
    expect(src('supabase/functions/_shared/renterPaywall.ts')).toMatch(/INTEGRATION POINT/);
    expect(src('supabase/drafts/renter-plans-1214/01_renter_paywall_DRAFT.sql')).toMatch(/to_jsonb\(u\) ->> 'roommate_profile_visible'/);
  });
  it('works before draft 191 adds the column (retries with role only)', async () => {
    expect(isMissingColumnError({ code: '42703' })).toBe(true);
    const a = fakeAdmin({ users: [{ id: UID, role: 'host' }], noColumn: true });
    const r = await readRoleRow(a, UID);
    expect(r.data).toEqual({ id: UID, role: 'host' });
    expect(a.selects).toEqual(['role, roommate_profile_visible', 'role']);
    _resetRenterPaywallCache();
    expect((await serverAccess(fakeAdmin({ users: [{ id: UID, role: 'host' }], noColumn: true, config: ON }), UID)).gated).toBe(false);
    _resetRenterPaywallCache();
    expect((await serverAccess(fakeAdmin({ users: [{ id: UID, role: 'host', roommate_profile_visible: true }], config: ON }), UID)).gated).toBe(true);
    _resetRenterPaywallCache();
  });
  it('an opted-in host can buy Plus / Elite; a plain host cannot', async () => {
    const ok = await resolveRenterPurchase(fakeAdmin({ users: [{ id: UID, role: 'host', roommate_profile_visible: true }] }), UID, { plan: 'renter_plus' }, true);
    expect(ok.plan).toBe('plus');
    const e: any = await resolveRenterPurchase(fakeAdmin({ users: [{ id: UID, role: 'host' }], noColumn: true }), UID, { plan: 'renter_plus' }, true).catch((x) => x);
    expect(e).toBeInstanceOf(PurchaseError);
    expect(e.status).toBe(403);
  });
});

describe('draft 02 (Elite server side) + rollback', () => {
  const d = src('supabase/drafts/renter-plans-1214/02_elite_features_DRAFT.sql');
  const rb = src('supabase/drafts/renter-plans-1214/02_elite_features_DRAFT.rollback.sql');
  it('has every piece, all inert while the switch is OFF', () => {
    for (const s of [
      'function public.roommate_priority_ids', 'table if not exists public.renter_elite_boost_grants', 'function private.grant_elite_monthly_boosts',
      'function public.get_my_elite_boost', 'function public.claim_my_elite_boost', "'elite_monthly:'", 'public.apply_paid_profile_boost(',
      'renter_paywall_hide_likes', 'as restrictive', 'function public.my_hidden_like_count', 'private.undo_last_swipe_base',
      'table if not exists public.direct_chat_reads', 'renter_paywall_receipts', 'function public.my_direct_unread_counts', 'grant-elite-monthly-boosts',
    ]) expect(d.toLowerCase(), s).toContain(s.toLowerCase());
    expect(d).toMatch(/private\.renter_paywall_on\(\)/);
    expect(d).not.toMatch(/drop table|truncate/i);
  });
  it('rollback removes it all and restores the original undo', () => {
    for (const s of ['cron.unschedule', 'drop policy if exists renter_paywall_hide_likes', 'drop trigger if exists renter_paywall_receipts', 'drop table if exists public.direct_chat_reads', 'drop table if exists public.renter_elite_boost_grants', 'undo_last_swipe_base() rename to undo_last_swipe', 'grant execute on function public.undo_last_swipe() to authenticated']) {
      expect(rb.toLowerCase(), s).toContain(s.toLowerCase());
    }
  });
  it('local check script runs both drafts, both scenario files and both rollbacks', () => {
    const run = src('supabase/drafts/renter-plans-1214/local-check/run.sh');
    for (const f of ['stubs.sql', '01_renter_paywall_DRAFT.sql', '02_elite_features_DRAFT.sql', 'scenarios.sql', 'scenarios-02.sql', '02_elite_features_DRAFT.rollback.sql', '01_renter_paywall_DRAFT.rollback.sql']) expect(run).toContain(f);
  });
});
