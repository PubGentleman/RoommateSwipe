/**
 * Live-in host matching (Dec 15 2026): "What are you looking for?", "About you" for live-in hosts, "You & the host" score,
 * and live-in reactions feeding the existing learning pipeline. Everything is behind LIVE_IN_HOST_MATCHING_ENABLED (default off).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const invoke = vi.fn(async (_fn: string, _opts: any) => ({ data: { recorded: true, scores: {} }, error: null }));
vi.mock('../lib/supabase', () => ({ supabase: { functions: { invoke: (fn: string, opts: any) => invoke(fn, opts) }, auth: { getSession: async () => ({ data: { session: { access_token: 'user-jwt', expires_at: Math.floor(Date.now()/1000) + 3600 } } }), refreshSession: async () => ({ data: { session: { access_token: 'user-jwt-2' } } }) } } }));

import {
  HOST_RENTER_SEARCH_CHOICES, normalizeHostRenterSearch, hostRenterSearchProfileUpdates, shouldAskHostRenterSearch,
  roommateSwitchAllowedForSearch, validateWholeApartmentPrefs, wholeApartmentProfileUpdates,
  ABOUT_YOU_QUESTIONS, ABOUT_YOU_KEYS, ABOUT_YOU_DEALBREAKERS, ABOUT_YOU_HOUSEHOLD_PREF_OPTIONS, aboutYouFromProfile, aboutYouCoreCount, aboutYouProfileUpdates,
  hostAnsweredAboutYou, isLiveInHostListing, APARTMENT_FIT_CATEGORIES, HOUSEHOLD_CATEGORIES, householdProfile, scoreHousehold,
  scoreHouseholdMembers, householdPayload, householdGenderOk, liveInSignalType, LIVE_IN_EVENTS, householdFeatureVector,
  liveInServerEnabled, isLiveInNotAppliedError, HOUSEHOLD_MIN_CONFIDENCE,
} from '../supabase/functions/_shared/liveInHost';
import {
  CATEGORIES, fromDbRow, scoreMatch, learnPreferenceModel, genderPreferenceAllows, normalizeGenderPreference, normalizeSelfGender,
  DEALBREAKER_LABELS, type LearningSignal,
} from '../supabase/functions/_shared/matching/index.ts';
import { LIVE_IN_HOST_MATCHING_ENABLED } from '../supabase/functions/_shared/featureFlags';
import { LIVE_IN_HOST_MATCHING_ENABLED as CLIENT_FLAG } from '../constants/liveInHostFlag';
import {
  recordLiveInSignal, requestRenterHostScore, requestHostRenterScore, getCachedScore, __setLiveInScore, __resetLiveInScores,
  markHostBreakdownViewed, hostScoreShownFor,
} from '../services/liveInScoreService';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

const prof = (id: string, over: Record<string, any> = {}, user: Record<string, any> = {}) => fromDbRow({ id, city: 'New York', ...user }, {
  user_id: id, sleep_schedule: 'early_bird', cleanliness: 5, noise_tolerance: 1, guest_policy: 'rarely', smoking: 'no', drinking: 'social',
  has_pets: false, pets_okay: 'yes', wfh_days: 1, budget_max: 2000, preferred_neighborhoods: ['Astoria'], move_in_date: '2027-01-15', ...over,
});

describe('1. "What are you looking for?"', () => {
  it('two choices; normalize rejects anything else', () => {
    expect(HOST_RENTER_SEARCH_CHOICES.map((c) => c.key)).toEqual(['whole_apartment', 'with_roommates']);
    expect(normalizeHostRenterSearch('whole_apartment')).toBe('whole_apartment');
    expect(normalizeHostRenterSearch('room')).toBeNull();
    expect(normalizeHostRenterSearch(null)).toBeNull();
  });
  it('writes the same renter search fields a renter gets', () => {
    expect(hostRenterSearchProfileUpdates('whole_apartment')).toEqual({ apartment_search_type: 'entire_apartment', listing_type_preference: 'entire_apartment' });
    expect(hostRenterSearchProfileUpdates('with_roommates')).toEqual({ apartment_search_type: 'with_roommates', listing_type_preference: 'room' });
  });
  it('asked once: individual host, renter mode, flag on, no stored answer', () => {
    const host = { role: 'host', hostType: 'individual', activeMode: 'renter' };
    expect(shouldAskHostRenterSearch(host, null, true)).toBe(true);
    expect(shouldAskHostRenterSearch(host, 'with_roommates', true)).toBe(false);
    expect(shouldAskHostRenterSearch(host, null, false)).toBe(false);
    expect(shouldAskHostRenterSearch({ ...host, activeMode: 'host' }, null, true)).toBe(false);
    expect(shouldAskHostRenterSearch({ ...host, hostType: 'agent' }, null, true)).toBe(false);
    expect(shouldAskHostRenterSearch({ ...host, hostType: 'company' }, null, true)).toBe(false);
    expect(shouldAskHostRenterSearch({ role: 'renter', activeMode: 'renter' }, null, true)).toBe(false);
  });
  it('whole apartment hides the roommate-profile switch; roommates / unanswered keep it', () => {
    expect(roommateSwitchAllowedForSearch('whole_apartment')).toBe(false);
    expect(roommateSwitchAllowedForSearch('with_roommates')).toBe(true);
    expect(roommateSwitchAllowedForSearch(null)).toBe(true);
  });
  it('validates budget, neighborhoods and move-in date', () => {
    const today = new Date('2026-12-15T12:00:00Z');
    const ok = { budgetMax: '2,400', neighborhoods: ['Astoria'], moveInDate: '2027-02-01' };
    expect(validateWholeApartmentPrefs(ok, today)).toBeNull();
    expect(validateWholeApartmentPrefs({ ...ok, budgetMax: '200' }, today)).toMatch(/budget/);
    expect(validateWholeApartmentPrefs({ ...ok, budgetMax: '90000' }, today)).toMatch(/too high/);
    expect(validateWholeApartmentPrefs({ ...ok, neighborhoods: [] }, today)).toMatch(/neighborhood/);
    expect(validateWholeApartmentPrefs({ ...ok, moveInDate: '02/01/2027' }, today)).toMatch(/YYYY-MM-DD/);
    expect(validateWholeApartmentPrefs({ ...ok, moveInDate: '2027-02-31' }, today)).toMatch(/real/);
    expect(validateWholeApartmentPrefs({ ...ok, moveInDate: '2026-12-01' }, today)).toMatch(/today/);
    expect(validateWholeApartmentPrefs({ ...ok, moveInDate: '2026-12-15' }, today)).toBeNull();
  });
  it('whole-apartment profile fields: rounded budget, deduped neighborhoods, search type, and no roommate fields', () => {
    const u = wholeApartmentProfileUpdates({ budgetMax: 2400.4, neighborhoods: ['Astoria', ' Astoria ', 'LIC'], moveInDate: '2027-02-01' });
    expect(u).toEqual({ budget_max: 2400, preferred_neighborhoods: ['Astoria', 'LIC'], move_in_date: '2027-02-01', apartment_search_type: 'entire_apartment', listing_type_preference: 'entire_apartment' });
    for (const k of ABOUT_YOU_KEYS) expect(k in u).toBe(false);
  });
});

describe('2. "About you" for live-in hosts', () => {
  it('asks the renter lifestyle questions, never budget / neighborhoods / move-in', () => {
    expect(ABOUT_YOU_KEYS).toEqual(expect.arrayContaining(['sleep_schedule', 'cleanliness', 'noise_tolerance', 'guest_policy', 'smoking', 'drinking', 'has_pets', 'pets_okay', 'wfh_days']));
    for (const k of ['budget_max', 'preferred_neighborhoods', 'move_in_date']) expect(ABOUT_YOU_KEYS as string[]).not.toContain(k);
  });
  it('every option value is one the shared matching profile reads (renter fields, same values)', () => {
    for (const k of ABOUT_YOU_KEYS) {
      // A profile that has answered something else, so starter-value rules (sleep 'flexible' etc.) do not hide the answer.
      const base: Record<string, any> = k === 'guest_policy' ? { cleanliness: 3 } : { guest_policy: 'rarely' };
      for (const o of ABOUT_YOU_QUESTIONS[k].options as ReadonlyArray<{ value: any }>) {
        const p = fromDbRow({ id: 'x' }, { ...base, [k]: o.value });
        expect(JSON.stringify(p), k + '=' + String(o.value)).not.toBe(JSON.stringify(fromDbRow({ id: 'x' }, base)));
      }
    }
  });
  it('dealbreaker ids are the canonical matching ones', () => {
    const canon = new Set(Object.keys(DEALBREAKER_LABELS));
    for (const d of ABOUT_YOU_DEALBREAKERS) expect(canon.has(d.value), d.value).toBe(true);
  });
  it('reads older scales back and writes only answered values', () => {
    const a = aboutYouFromProfile({ sleep_schedule: 'early', cleanliness: 9, noise_tolerance: 2, smoking: 'non_smoker', wfh_days: 4, dealbreakers: ['no_smoking_indoors', 'junk'] });
    expect(a).toMatchObject({ sleep_schedule: 'early_bird', cleanliness: 5, noise_tolerance: 1, smoking: 'no', wfh_days: 3, dealbreakers: ['no_smoking_indoors'] });
    expect(aboutYouCoreCount(a)).toBe(4);
    const u = aboutYouProfileUpdates({ sleep_schedule: 'night_owl', cleanliness: null, dealbreakers: [] }, false);
    expect(u).toEqual({ sleep_schedule: 'night_owl', dealbreakers: [] });
  });
  it('roommate preference follows the renter rule: only while gender prefs are on; opt-in only for a non-any choice', () => {
    expect(aboutYouProfileUpdates({ household_gender_preference: 'female_only' }, false)).not.toHaveProperty('household_gender_preference');
    const on = aboutYouProfileUpdates({ household_gender_preference: 'female_only' }, true);
    // Dec 24 2026: About you never turns the opt-in on.
    expect(on).toMatchObject({ household_gender_preference: 'female_only' });
    expect(on).not.toHaveProperty('gender_filter_opt_in');
    expect(aboutYouProfileUpdates({ household_gender_preference: 'junk' }, true)).toMatchObject({ household_gender_preference: 'any' });
    expect(aboutYouProfileUpdates({ household_gender_preference: 'junk' }, true)).not.toHaveProperty('gender_filter_opt_in');
    for (const o of ABOUT_YOU_HOUSEHOLD_PREF_OPTIONS) expect(normalizeGenderPreference(o.value)).toBe(o.value);
    expect(aboutYouProfileUpdates({ household_gender_preference: 'any' } as any, true)).not.toHaveProperty('gender_filter_opt_in');
  });
  it('answered = server marker plus at least 3 core answers', () => {
    const p = { sleep_schedule: 'early_bird', cleanliness: 5, noise_tolerance: 1 };
    expect(hostAnsweredAboutYou(p)).toBe(false);
    expect(hostAnsweredAboutYou({ ...p, host_about_you_at: '2026-12-15T00:00:00Z' })).toBe(true);
    expect(hostAnsweredAboutYou({ sleep_schedule: 'early_bird', host_about_you_at: '2026-12-15' })).toBe(false);
  });
});

describe('3. "You & the host" score', () => {
  it('live-in listing = host lives in + a room, never agent / company / whole unit', () => {
    expect(isLiveInHostListing({ host_lives_in: true, room_type: 'room' })).toBe(true);
    expect(isLiveInHostListing({ hostLivesIn: true, roomType: 'shared' })).toBe(true);
    expect(isLiveInHostListing({ host_lives_in: true, room_type: 'entire' })).toBe(false);
    expect(isLiveInHostListing({ host_lives_in: false, room_type: 'room' })).toBe(false);
    expect(isLiveInHostListing({ host_lives_in: true, room_type: 'room', host_type: 'agent' })).toBe(false);
    expect(isLiveInHostListing(null)).toBe(false);
  });
  it('apartment-fit and household categories split every scoring category with no overlap', () => {
    expect([...APARTMENT_FIT_CATEGORIES, ...HOUSEHOLD_CATEGORIES].sort()).toEqual([...CATEGORIES].sort());
    for (const c of APARTMENT_FIT_CATEGORIES) expect(HOUSEHOLD_CATEGORIES).not.toContain(c);
  });
  it('is the roommate algorithm (scoreMatch) on the living-together profiles, not a fork', () => {
    const a = prof('a'), b = prof('b', { sleep_schedule: 'night_owl', guest_policy: 'frequently' });
    const r = scoreHousehold(a, b)!;
    expect(r).toEqual(scoreMatch(householdProfile(a), householdProfile(b), { multipliers: undefined }));
    expect(read('supabase/functions/_shared/liveInHost.ts')).toContain("from './matching/index.ts'");
  });
  it('budget, neighborhood and move-in differences do not change it', () => {
    const a = prof('a');
    const near = prof('b'), far = prof('c', { budget_max: 900, preferred_neighborhoods: ['Bushwick'], move_in_date: '2027-09-01' });
    expect(scoreHousehold(a, near)!.score).toBe(scoreHousehold(a, far)!.score);
    for (const c of scoreHousehold(a, far)!.categories) if (APARTMENT_FIT_CATEGORIES.includes(c.category)) expect(c.similarity).toBeNull();
  });
  it('similar lifestyles score higher than opposite ones; the viewer weights (multipliers) apply', () => {
    const a = prof('a');
    const same = scoreHousehold(a, prof('b'))!.score;
    const opp = scoreHousehold(a, prof('c', { sleep_schedule: 'night_owl', cleanliness: 1, noise_tolerance: 5, guest_policy: 'frequently' }))!.score;
    expect(same).toBeGreaterThan(opp);
    const other = prof('d', { cleanliness: 1 });
    const heavy = scoreHousehold(a, other, { cleanliness: 1.2 } as any)!.score;
    const light = scoreHousehold(a, other, { cleanliness: 0.8 } as any)!.score;
    expect(heavy).toBeLessThan(light);
  });
  it('no score without enough shared answers (so only Apartment fit shows)', () => {
    expect(scoreHousehold(prof('a'), fromDbRow({ id: 'h', city: 'New York' }, { budget_max: 2000 }))).toBeNull();
    expect(HOUSEHOLD_MIN_CONFIDENCE).toBeGreaterThan(0);
  });
  it('household hook: today only the host counts; no host means no score', () => {
    const a = prof('a'), h = prof('h');
    expect(scoreHouseholdMembers(a, [{ kind: 'host', profile: h }])).toEqual(scoreHousehold(a, h));
    expect(scoreHouseholdMembers(a, [{ kind: 'roommate', profile: h }])).toBeNull();
  });
  it('payload exposes bands and reasons, never raw lifestyle answers', () => {
    const p = householdPayload(scoreHousehold(prof('a'), prof('b', { smoking: 'only_outside' }))!);
    expect(p.score).toBeGreaterThan(0);
    expect(p.rows.length).toBeGreaterThan(0);
    for (const r of p.rows) {
      expect(HOUSEHOLD_CATEGORIES).toContain(r.category);
      expect(['strong', 'partial', 'different']).toContain(r.match);
      expect(Object.keys(r).sort()).toEqual(['category', 'label', 'match', 'points']);
    }
    const s = JSON.stringify(p);
    for (const raw of ['early_bird', 'only_outside', 'rarely', 'pets_okay', 'budget']) expect(s).not.toContain(raw);
  });
  it('a host dealbreaker zeroes the score and is flagged', () => {
    const p = householdPayload(scoreHousehold(prof('a', { smoking: 'yes' }), prof('h', { dealbreakers: ['no_smoking_indoors'] }))!);
    expect(p.score).toBe(0);
    expect(p.dealbreaker).toBe(true);
  });
});

describe('gender: the renter-to-renter rule, exactly', () => {
  const genders = ['male', 'female', 'non_binary', null];
  const prefs = ['any', 'female_only', 'male_only', 'same_gender', 'women_and_nonbinary', null];
  it('matches genderPreferenceAllows on both sides for every combination (opt-in implied by a non-any preference)', () => {
    for (const ga of genders) for (const gb of genders) for (const pa of prefs) for (const pb of prefs) {
      const A = { gender: ga, household_gender_preference: pa }, B = { gender: gb, household_gender_preference: pb };
      const side = (me: any, them: any) => {
        const pref = normalizeGenderPreference(me.household_gender_preference);
        return pref === 'any' || genderPreferenceAllows(pref, normalizeSelfGender(me.gender), normalizeSelfGender(them.gender)) === true;
      };
      expect(householdGenderOk(A, B, true), JSON.stringify([A, B])).toBe(side(A, B) && side(B, A));
    }
  });
  it('explicit opt-out ignores the stored preference; unknown gender does not pass an opted-in preference; flag off allows all', () => {
    expect(householdGenderOk({ gender: 'male' }, { gender: 'female', household_gender_preference: 'female_only', gender_filter_opt_in: false }, true)).toBe(true);
    expect(householdGenderOk({ gender: 'male' }, { gender: 'female', household_gender_preference: 'female_only' }, true)).toBe(false);
    expect(householdGenderOk({ gender: null }, { gender: 'female', household_gender_preference: 'female_only', gender_filter_opt_in: true }, true)).toBe(false);
    expect(householdGenderOk({ gender: 'female' }, { gender: 'female', household_gender_preference: 'female_only' }, true)).toBe(true);
    expect(householdGenderOk({ gender: 'male' }, { gender: 'female', household_gender_preference: 'female_only' }, false)).toBe(true);
  });
  it('gender is never a scoring input', () => {
    const a = prof('a', {}, { gender: 'male' }), b = prof('b', {}, { gender: 'female' }), c = prof('c', {}, { gender: 'male' });
    expect(scoreHousehold(a, b)!.score).toBe(scoreHousehold(a, c)!.score);
  });
});

describe('4. learning from live-in reactions (existing pipeline)', () => {
  it('host accept = like, decline = pass; renter interest / save only after opening the breakdown; not-for-me = pass', () => {
    expect(LIVE_IN_EVENTS.length).toBe(5);
    expect(liveInSignalType('host_accept')).toBe('like');
    expect(liveInSignalType('host_decline')).toBe('pass');
    expect(liveInSignalType('renter_interest')).toBeNull();
    expect(liveInSignalType('renter_save')).toBeNull();
    expect(liveInSignalType('renter_interest', { breakdownViewed: true })).toBe('like');
    expect(liveInSignalType('renter_save', { breakdownViewed: true })).toBe('like');
    expect(liveInSignalType('renter_not_for_me')).toBe('pass');
  });
  it('only household categories are stored, so apartment-fit signals are never counted twice', () => {
    const v = householdFeatureVector(scoreHousehold(prof('a'), prof('b'))!);
    expect(Object.keys(v).length).toBeGreaterThan(0);
    for (const k of Object.keys(v)) expect(HOUSEHOLD_CATEGORIES).toContain(k);
    for (const c of APARTMENT_FIT_CATEGORIES) expect(v).not.toHaveProperty(c);
  });
  it('feeds learnPreferenceModel unchanged: a host who keeps accepting tidy renters and declining messy ones learns cleanliness', () => {
    const host = prof('h');
    const sigs: LearningSignal[] = [];
    for (let i = 0; i < 12; i++) {
      const tidy = scoreHousehold(host, prof('t' + i, { cleanliness: 5, sleep_schedule: i % 2 ? 'night_owl' : 'early_bird' }))!;
      const messy = scoreHousehold(host, prof('m' + i, { cleanliness: 1, sleep_schedule: i % 2 ? 'night_owl' : 'early_bird' }))!;
      sigs.push({ target_user_id: 't' + i, signal_type: liveInSignalType('host_accept')!, features: householdFeatureVector(tidy) });
      sigs.push({ target_user_id: 'm' + i, signal_type: liveInSignalType('host_decline')!, features: householdFeatureVector(messy) });
    }
    const m = learnPreferenceModel(sigs);
    expect(m.signalCount).toBe(24);
    expect(m.adjustments.cleanliness).toBeGreaterThan(1);
    expect(m.adjustments.budget).toBe(1);
    expect(m.adjustments.location).toBe(1);
    // and those learned weights change that host's "You & them" score
    const r = prof('r', { cleanliness: 1 });
    expect(scoreHousehold(host, r, m.adjustments)!.score).toBeLessThan(scoreHousehold(host, r)!.score);
  });
  it('the edge function reuses match_learning_signals + match_preference_models + learnPreferenceModel (no new table)', () => {
    const fn = read('supabase/functions/livein-host-score/index.ts');
    expect(fn).toContain("from('match_learning_signals')");
    expect(fn).toContain("'match_preference_models'");
    expect(fn).toContain('learnPreferenceModel(');
    expect(fn).toContain('householdFeatureVector(');
    expect(fn).toContain('combineMultipliers(');
    expect(fn).toContain('householdGenderOk(');
    expect(fn).toContain('hostAnsweredAboutYou(');
    expect(fn).toContain('liveInServerEnabled(');
    expect(fn).not.toMatch(/filter_roommate_candidates/);
  });
});

describe('flag and wiring', () => {
  beforeEach(() => { invoke.mockClear(); __resetLiveInScores(); });
  it('both flags default OFF', () => {
    expect(LIVE_IN_HOST_MATCHING_ENABLED).toBe(false);
    expect(CLIENT_FLAG).toBe(false);
    expect(liveInServerEnabled(false, undefined)).toBe(false);
    expect(liveInServerEnabled(false, 'true')).toBe(true);
  });
  it('flag off: no score requests and no learning signals', async () => {
    requestRenterHostScore('L1');
    requestHostRenterScore('L1', 'R1');
    expect(getCachedScore('l:L1')).toBeUndefined();
    expect(await recordLiveInSignal({ event: 'host_accept', cardId: 'c1' })).toBe(false);
    expect(invoke).not.toHaveBeenCalled();
  });
  it('flag on: host events need a card; renter events only after a host score was shown, and pass breakdown_viewed', async () => {
    expect(await recordLiveInSignal({ event: 'host_accept' }, true)).toBe(false);
    expect(await recordLiveInSignal({ event: 'host_accept', cardId: 'c1' }, true)).toBe(true);
    expect(invoke).toHaveBeenLastCalledWith('livein-host-score', expect.objectContaining({ body: { action: 'signal', event: 'host_accept', card_id: 'c1' } }));
    expect(await recordLiveInSignal({ event: 'renter_save', listingId: 'L9' }, true)).toBe(false);
    __setLiveInScore('l:L9', { score: 80, confidence: 0.8, reasons: [], rows: [], dealbreaker: false });
    expect(hostScoreShownFor('L9')).toBe(true);
    markHostBreakdownViewed('L9');
    expect(await recordLiveInSignal({ event: 'renter_save', listingId: 'L9' }, true)).toBe(true);
    expect(invoke).toHaveBeenLastCalledWith('livein-host-score', expect.objectContaining({ body: { action: 'signal', event: 'renter_save', listing_id: 'L9', breakdown_viewed: true } }));
  });
  it('flag on: score requests are batched into one call', async () => {
    invoke.mockResolvedValueOnce({ data: { scores: { A: { score: 70, confidence: 0.7, reasons: [], rows: [], dealbreaker: false }, B: null } } as any, error: null });
    requestRenterHostScore('A', true); requestRenterHostScore('B', true); requestRenterHostScore('A', true);
    await new Promise((r) => setTimeout(r, 80));
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke.mock.calls[0][1]).toMatchObject({ body: { action: 'renter_scores', listing_ids: ['A', 'B'] } });
    expect(getCachedScore('l:A')?.value?.score).toBe(70);
    expect(getCachedScore('l:B')).toEqual({ status: 'ready', value: null });
  });
  it('signal hooks are wired into accept / decline / interest / save', () => {
    const disc = read('services/discoverService.ts');
    expect(disc).toMatch(/recordLiveInSignal\(\{ event: 'host_accept'/);
    expect(disc).toMatch(/recordLiveInSignal\(\{ event: 'host_decline'/);
    expect(read('services/listingInterestService.ts')).toMatch(/event: 'renter_interest'/);
    expect(read('services/savedListingService.ts')).toMatch(/event: 'renter_save'/);
  });
  it('screens show both scores and the host-side pill; the listing flow has About you; the prompt is mounted', () => {
    for (const f of ['screens/web/WebListingDetailScreen.tsx', 'screens/renter/ExploreScreen.tsx']) expect(read(f), f).toContain('<FitWithHostRow');
    expect(read('screens/host/HostInquiriesScreen.tsx')).toContain('<HostRenterScorePill');
    const webInquiries = read('screens/web/WebHostInquiriesScreen.tsx');
    expect(webInquiries).toContain('<InquiryMatchPill listingId={i.listingId ?? null} renterId={i.senderId} />');
    expect(webInquiries).toContain('const score = useHostRenterScore(listingId, renterId);');
    expect(webInquiries).toContain('{Math.round(score.score)}% match');
    for (const f of ['screens/web/WebCreateListingScreen.tsx', 'screens/host/CreateEditListingScreen.tsx']) expect(read(f), f).toContain('useLiveInAboutYou(');
    expect(read('App.tsx')).toContain('<HostRenterSearchPrompt />');
    expect(read('screens/shared/ProfileScreen.tsx')).toContain('<HostRenterSearchSetting');
    expect(read('screens/web/WebProfileScreen.tsx')).toContain('<HostRenterSearchSetting');
    expect(read('components/HostRoommateProfileSwitch.tsx')).toContain("search === 'whole_apartment'");
    expect(read('components/ApartmentFitRow.tsx')).toContain('labelPrefix');
  });
  it('isLiveInNotAppliedError recognizes a missing draft-192 column / RPC', () => {
    expect(isLiveInNotAppliedError({ code: '42703', message: 'column users.host_renter_search does not exist' })).toBe(true);
    expect(isLiveInNotAppliedError({ code: 'PGRST202', message: 'Could not find the function public.set_my_host_renter_search' })).toBe(true);
    expect(isLiveInNotAppliedError({ code: '23505', message: 'duplicate' })).toBe(false);
    expect(isLiveInNotAppliedError(null)).toBe(false);
  });
});

describe('draft 192 (proposed, not applied)', () => {
  const up = read('supabase/drafts/192_livein_host_matching_APPLIED_IN_PROD.sql');
  const down = read('supabase/drafts/192_livein_host_matching.rollback.sql');
  it('adds the two columns, locks them, and writes only through definer RPCs granted to authenticated', () => {
    expect(up).toMatch(/host_renter_search/);
    expect(up).toMatch(/host_about_you_at/);
    expect(up).toMatch(/revoke update \(host_renter_search\)/i);
    expect(up).toMatch(/revoke update \(host_about_you_at\)/i);
    expect(up).toMatch(/function public\.set_my_host_renter_search/i);
    expect(up).toMatch(/function public\.mark_my_host_about_you/i);
    expect(up).toMatch(/security definer/i);
    expect(up).toMatch(/grant execute on function public\.set_my_host_renter_search\(text\) to authenticated/i);
    expect(up).not.toMatch(/to anon/i);
  });
  it('rollback drops what it adds', () => {
    expect(down).toMatch(/drop function if exists public\.set_my_host_renter_search/i);
    expect(down).toMatch(/drop function if exists public\.mark_my_host_about_you/i);
    expect(down).toMatch(/drop column if exists host_renter_search/i);
    expect(down).toMatch(/drop column if exists host_about_you_at/i);
  });
  it('no live migration was added for this feature', () => {
    // Separate, forward-only change to the host gender visibility gate; it does not apply draft 192.
    const gateFix = '20261229233000_host_gender_gate_live_in_fix.sql';
    const gateSql = read('supabase/migrations/' + gateFix);
    const defined = Array.from(gateSql.matchAll(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+([\w.]+)/gi), (m) => m[1]);
    expect(defined).toEqual(['private.host_can_see_gender', 'public.enforce_listing_fair_housing_gate', 'public.filter_host_deck_candidates']);
    const live = fs.readdirSync(path.join(root, 'supabase/migrations')).filter((f) => /host_renter_search|livein|live_in/.test(f) && f !== gateFix);
    expect(live).toEqual([]);
  });
});
