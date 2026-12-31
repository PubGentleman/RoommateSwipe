import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  QUICK_MATCH_QUESTIONS,
  buildQuickMatchSnapshot,
  evaluateQuickMatchTrigger,
  getNextQuickMatchQuestion,
  getUnansweredQuickMatchQuestions,
  isQuickMatchAnswered,
  quickMatchProfileUpdate,
  quickMatchQuestionNumber,
  preserveQuickMatchTags,
  recordQuickMatchListing,
  recordQuickMatchSwipe,
  getQuickMatchActivity,
  resetQuickMatchActivityForTests,
} from '../utils/quickMatchQuestions';
import { fromDbRow, fromClientUser, fromClientRoommate } from '../supabase/functions/_shared/matching/profile';
import { scoreMatch } from '../supabase/functions/_shared/matching';
import {
  PROFILE_PROMPT_COOLDOWN_DAYS,
  evaluateProfileGate,
  shouldShowFirstSessionPrompt,
} from '../utils/webMatchingPrompts';

const read = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const renter = (over: Record<string, any> = {}) => ({
  id: 'u1',
  role: 'renter',
  onboardingStep: 'complete',
  photos: [],
  profileData: { preferences: {} },
  ...over,
});

const DAY = 24 * 60 * 60 * 1000;

describe('quick match question queue', () => {
  it('asks the locked 8 core questions first in Errol locked order, followed by 16 vetted NYC daily-habit questions (24 total)', () => {
    expect(QUICK_MATCH_QUESTIONS).toHaveLength(24);
    expect(QUICK_MATCH_QUESTIONS.slice(0, 8).map((q) => q.id)).toEqual([
      'smoking', 'pets', 'sleepSchedule', 'cleanliness', 'quietHours', 'overnightStays', 'chores', 'socialVibe',
    ]);
    expect(QUICK_MATCH_QUESTIONS.slice(0, 8).map((q) => quickMatchQuestionNumber(q.id))).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    for (const q of QUICK_MATCH_QUESTIONS) expect(q.options.length).toBeGreaterThanOrEqual(3);
  });

  it('picks the next unanswered question and skips answered ones', () => {
    const snap = buildQuickMatchSnapshot(renter(), { sleep_schedule: 'early_bird', cleanliness: 5 });
    expect(getNextQuickMatchQuestion(snap)?.id).toBe('smoking');
    const snap2 = { ...snap, localAnswers: { smoking: 'no' } };
    expect(getNextQuickMatchQuestion(snap2)?.id).toBe('pets');
    expect(getNextQuickMatchQuestion(snap2, ['pets'])?.id).toBe('quietHours');
  });

  it('returns null once every core question is answered', () => {
    const localAnswers = Object.fromEntries(QUICK_MATCH_QUESTIONS.map((q) => [q.id, 'x'])) as any;
    expect(getUnansweredQuickMatchQuestions({ localAnswers })).toHaveLength(0);
    expect(getNextQuickMatchQuestion({ localAnswers })).toBeNull();
  });

  it('treats the default smoking=false as unanswered unless backed by a no-smoking dealbreaker', () => {
    expect(isQuickMatchAnswered('smoking', { smoking: false })).toBe(false);
    expect(isQuickMatchAnswered('smoking', { smoking: false, dealbreakers: ['no_smokers'] })).toBe(true);
    expect(isQuickMatchAnswered('smoking', { smoking: 'yes' })).toBe(true);
    expect(isQuickMatchAnswered('smoking', { smoking: false, localAnswers: { smoking: 'no' } })).toBe(true);
  });

  it('reads quiet hours / overnight stays from existing answers and chores / social vibe from qm tags', () => {
    expect(isQuickMatchAnswered('quietHours', { dealbreakers: ['quiet_hours'] })).toBe(true);
    expect(isQuickMatchAnswered('quietHours', { noiseTolerance: 3 })).toBe(true);
    expect(isQuickMatchAnswered('overnightStays', { dealbreakers: ['no_overnight_guests'] })).toBe(true);
    expect(isQuickMatchAnswered('overnightStays', { guestPolicy: 'occasionally' })).toBe(true);
    expect(isQuickMatchAnswered('overnightStays', { guests: 'sometimes' })).toBe(false);
    expect(isQuickMatchAnswered('chores', {})).toBe(false);
    expect(isQuickMatchAnswered('chores', { dealbreakers: ['qm:chores:take_turns'] })).toBe(true);
    expect(isQuickMatchAnswered('socialVibe', { dealbreakers: ['qm:social:private'] })).toBe(true);
    expect(isQuickMatchAnswered('smoking', { smoking: false, dealbreakers: ['qm:smoking:no'] })).toBe(true);
    expect(isQuickMatchAnswered('sleepSchedule', { sleepSchedule: 'flexible' })).toBe(false);
  });

  it('builds the snapshot from the profiles row first, then the auth user', () => {
    const user = renter({ profileData: { preferences: { sleepSchedule: 'flexible', guests: 'often' } } });
    const snap = buildQuickMatchSnapshot(user, { sleep_schedule: 'night_owl' });
    expect(snap.sleepSchedule).toBe('night_owl');
    expect(snap.guests).toBe('often');
  });
});

describe('quick match pop-up trigger', () => {
  const empty = {};
  it('shows for an onboarded renter with unanswered questions', () => {
    const d = evaluateQuickMatchTrigger({ user: renter(), snapshot: empty, swipes: 3 });
    expect(d.show).toBe(true);
    expect(d.question?.id).toBe('smoking');
  });

  it('never shows signed out, to hosts / agents / companies, or during sign-up onboarding', () => {
    expect(evaluateQuickMatchTrigger({ user: null, snapshot: empty }).reason).toBe('signed_out');
    expect(evaluateQuickMatchTrigger({ user: renter({ role: 'host' }), snapshot: empty }).reason).toBe('not_renter');
    expect(evaluateQuickMatchTrigger({ user: renter({ role: 'agent', hostType: 'agent' }), snapshot: empty }).reason).toBe('not_renter');
    expect(evaluateQuickMatchTrigger({ user: renter({ role: 'company', hostType: 'company' }), snapshot: empty }).reason).toBe('not_renter');
    expect(evaluateQuickMatchTrigger({ user: renter({ onboardingStep: 'profile' }), snapshot: empty }).reason).toBe('onboarding');
  });

  it('does not show to solo whole-apartment seekers', () => {
    const u = renter({ profileData: { apartment_search_type: 'entire_apartment', preferences: {} } });
    expect(evaluateQuickMatchTrigger({ user: u, snapshot: empty }).reason).toBe('not_renter');
  });

  it('stops once all core questions are answered', () => {
    const localAnswers = Object.fromEntries(QUICK_MATCH_QUESTIONS.map((q) => [q.id, 'x'])) as any;
    expect(evaluateQuickMatchTrigger({ user: renter(), snapshot: { localAnswers } }).reason).toBe('all_answered');
  });

  it('never shows on first load: waits for the 3rd swipe or 2 listings viewed / saved', () => {
    expect(evaluateQuickMatchTrigger({ user: renter(), snapshot: empty }).reason).toBe('not_earned');
    expect(evaluateQuickMatchTrigger({ user: renter(), snapshot: empty, swipes: 2, listings: 1 }).reason).toBe('not_earned');
    expect(evaluateQuickMatchTrigger({ user: renter(), snapshot: empty, swipes: 3 }).show).toBe(true);
    expect(evaluateQuickMatchTrigger({ user: renter(), snapshot: empty, listings: 2 }).show).toBe(true);
  });

  it('counts distinct listings and swipes for the earned trigger', () => {
    resetQuickMatchActivityForTests();
    recordQuickMatchListing('a'); recordQuickMatchListing('a'); recordQuickMatchSwipe();
    expect(getQuickMatchActivity()).toEqual({ swipes: 1, listings: 1 });
    recordQuickMatchListing('b');
    expect(getQuickMatchActivity().listings).toBe(2);
    resetQuickMatchActivityForTests();
  });

  it('shows at most once per session', () => {
    expect(evaluateQuickMatchTrigger({ user: renter(), snapshot: empty, swipes: 3, shownThisSession: true }).reason).toBe('session');
  });

  it('respects the skip / dismiss cooldown and the answered cooldown', () => {
    const now = Date.now();
    const e = { swipes: 3 };
    expect(evaluateQuickMatchTrigger({ user: renter(), snapshot: empty, ...e, dismissedAt: new Date(now - 0.5 * DAY).toISOString(), now }).reason).toBe('dismiss_cooldown');
    expect(evaluateQuickMatchTrigger({ user: renter(), snapshot: empty, ...e, dismissedAt: new Date(now - 1.1 * DAY).toISOString(), now }).show).toBe(true);
    expect(evaluateQuickMatchTrigger({ user: renter(), snapshot: empty, ...e, answeredAt: new Date(now - 2 * 60 * 60 * 1000).toISOString(), now }).reason).toBe('answered_cooldown');
    expect(evaluateQuickMatchTrigger({ user: renter(), snapshot: empty, ...e, answeredAt: new Date(now - 2 * DAY).toISOString(), now }).show).toBe(true);
    expect(evaluateQuickMatchTrigger({ user: renter(), snapshot: empty, ...e, dismissedAt: 'garbage', now }).show).toBe(true);
  });
});

describe('quick match answer payloads', () => {
  it('maps answers to live profiles columns with values matching the live column types', () => {
    expect(quickMatchProfileUpdate('sleepSchedule', 'early_sleeper')).toEqual({ sleep_schedule: 'early_bird' });
    expect(quickMatchProfileUpdate('sleepSchedule', 'late_sleeper')).toEqual({ sleep_schedule: 'night_owl' });
    expect(quickMatchProfileUpdate('sleepSchedule', 'irregular')).toEqual({ sleep_schedule: 'irregular' });
    expect(quickMatchProfileUpdate('cleanliness', 'very_tidy')).toEqual({ cleanliness: 5 });
    expect(quickMatchProfileUpdate('quietHours', 'strict')).toEqual({ noise_tolerance: 1 });
    expect(quickMatchProfileUpdate('overnightStays', 'fine')).toEqual({ guest_policy: 'frequently', guests: 'often' });
    // Live profiles.smoking is BOOLEAN: every smoking answer writes a boolean ("only_outside" as text would fail).
    expect(quickMatchProfileUpdate('smoking', 'only_outside')).toEqual({ smoking: false, dealbreakers: ['qm:smoking:outside'] });
    expect(quickMatchProfileUpdate('smoking', 'yes', ['no_pets'])).toEqual({ smoking: true, dealbreakers: ['no_pets', 'qm:smoking:yes'] });
    expect(quickMatchProfileUpdate('smoking', 'no', ['qm:smoking:outside', 'no_pets'])).toEqual({ smoking: false, dealbreakers: ['no_pets', 'qm:smoking:no'] });
    for (const v of ['no', 'only_outside', 'yes']) expect(typeof (quickMatchProfileUpdate('smoking', v) as any).smoking).toBe('boolean');
    expect(quickMatchProfileUpdate('pets', 'no_pets')).toEqual({ pets: 'no_pets', has_pets: false, pets_okay: 'no' });
  });

  it('saves quiet hours to noise_tolerance and overnight guests to guest_policy (both scored by smart-v2)', () => {
    expect(quickMatchProfileUpdate('quietHours', 'flexible')).toEqual({ noise_tolerance: 3 });
    expect(quickMatchProfileUpdate('quietHours', 'none')).toEqual({ noise_tolerance: 5 });
    expect(quickMatchProfileUpdate('overnightStays', 'no_overnight')).toEqual({ guest_policy: 'prefer_no_guests', guests: 'rarely' });
  });

  it('saves chores and social vibe as private qm tags in dealbreakers without dropping existing ones', () => {
    expect(quickMatchProfileUpdate('chores', 'take_turns', ['no_pets'])).toEqual({ dealbreakers: ['no_pets', 'qm:chores:take_turns'] });
    expect(quickMatchProfileUpdate('chores', 'relaxed', ['qm:chores:take_turns'])).toEqual({ dealbreakers: ['qm:chores:relaxed'] });
    expect(quickMatchProfileUpdate('socialVibe', 'private', ['qm:chores:relaxed'])).toEqual({ dealbreakers: ['qm:chores:relaxed', 'qm:social:private'] });
    expect(preserveQuickMatchTags(['no_pets', 'qm:social:private'], ['no_smoking'])).toEqual(['no_smoking', 'qm:social:private']);
  });

  it('smart-v2 reads the qm tags: outside smoking, chores (q3) and social vibe (q4)', () => {
    const base = { user_id: 'u', budget_max: 1500, smoking: false, dealbreakers: ['qm:smoking:outside', 'qm:chores:split_equally', 'qm:social:social'] };
    const m = fromDbRow(null, base);
    expect(m.smoking).toBe('outside');
    expect(m.quiz.q3).toBe('immediate');
    expect(m.quiz.q4).toBe('friends');
    const c = fromClientUser({ id: 'u', profileData: { budget: 1500, dealbreakers: ['qm:smoking:no', 'qm:social:private'], preferences: { smoking: false } } });
    expect(c.smoking).toBe('no');
    expect(c.quiz.q4).toBe('parallel');
    // qm tags alone are not real dealbreakers and do not turn starter values into answers.
    const starter = fromDbRow(null, { user_id: 's', sleep_schedule: 'flexible', smoking: false, pets: 'no_pets', dealbreakers: ['qm:chores:relaxed'] });
    expect(starter.sleep).toBeUndefined();
    expect(starter.dealbreakers).toEqual([]);
  });

  it('"Only outside" is saved and parsed into ranking for both tag spellings (qm:smoking:outside and qm:smoking:only_outside)', () => {
    const option = QUICK_MATCH_QUESTIONS.find((q) => q.id === 'smoking')!.options.find((o) => o.value === 'only_outside')!;
    expect(option.value).toBe('only_outside');
    // Writer: the boolean column stays false, the nuance is kept as the private tag qm:smoking:outside.
    const saved = quickMatchProfileUpdate('smoking', option.value, ['no_pets'])!;
    expect(saved).toEqual({ smoking: false, dealbreakers: ['no_pets', 'qm:smoking:outside'] });
    expect(isQuickMatchAnswered('smoking', { smoking: saved.smoking, dealbreakers: saved.dealbreakers })).toBe(true);

    for (const tag of ['qm:smoking:outside', 'qm:smoking:only_outside']) {
      const row = { user_id: 'u', budget_max: 1500, smoking: false, dealbreakers: ['no_pets', tag] };
      expect(fromDbRow(null, row).smoking, tag).toBe('outside');
      expect(fromClientUser({ id: 'u', profileData: { budget: 1500, dealbreakers: ['no_pets', tag], preferences: { smoking: false } } }).smoking, tag).toBe('outside');
      expect(fromClientRoommate({ id: 'u', budget: 1500, profileData: { dealbreakers: ['no_pets', tag], preferences: { smoking: false } } }).smoking, tag).toBe('outside');
    }

    // Ranking: an "Only outside" answer scores like outside smoking, not like a plain non-smoker.
    const outsidePeer = fromDbRow(null, { user_id: 'p', budget_max: 1500, smoking: false, dealbreakers: ['qm:smoking:outside'] });
    const savedOutside = fromDbRow(null, { user_id: 'a', budget_max: 1500, ...saved });
    const legacyOutside = fromDbRow(null, { user_id: 'b', budget_max: 1500, smoking: false, dealbreakers: ['no_pets', 'qm:smoking:only_outside'] });
    const plainNo = fromDbRow(null, { user_id: 'c', budget_max: 1500, smoking: false, dealbreakers: ['no_pets', 'qm:smoking:no'] });
    const sSaved = scoreMatch(savedOutside, outsidePeer).score;
    const sLegacy = scoreMatch(legacyOutside, outsidePeer).score;
    const sNo = scoreMatch(plainNo, outsidePeer).score;
    expect(sLegacy).toBe(sSaved);
    expect(sSaved).toBeGreaterThan(sNo);
  });
});

describe('web first-session profile prompt (native parity)', () => {
  const incomplete = renter();
  it('shows for an onboarded renter at or below 50% completion', () => {
    expect(shouldShowFirstSessionPrompt({ user: incomplete })).toBe(true);
  });
  it('never shows to hosts, signed-out visitors, or during onboarding', () => {
    expect(shouldShowFirstSessionPrompt({ user: null })).toBe(false);
    expect(shouldShowFirstSessionPrompt({ user: renter({ role: 'host' }) })).toBe(false);
    expect(shouldShowFirstSessionPrompt({ user: renter({ onboardingStep: 'photos' }) })).toBe(false);
  });
  it('does not show above 50% completion', () => {
    const complete = renter({
      photos: ['a'], profilePicture: 'a',
      profileData: { bio: 'I am a friendly roommate looking for a calm home.', occupation: 'Designer', budget: 1500, city: 'New York', interests: ['a', 'b', 'c'], preferences: { sleepSchedule: 'flexible', cleanliness: 4 } },
    });
    expect(shouldShowFirstSessionPrompt({ user: complete })).toBe(false);
  });
  it('respects the 7-day dismiss cooldown', () => {
    const now = Date.now();
    expect(PROFILE_PROMPT_COOLDOWN_DAYS).toBe(7);
    expect(shouldShowFirstSessionPrompt({ user: incomplete, dismissedDate: new Date(now - 2 * DAY).toISOString(), now })).toBe(false);
    expect(shouldShowFirstSessionPrompt({ user: incomplete, dismissedDate: new Date(now - 8 * DAY).toISOString(), now })).toBe(true);
    expect(shouldShowFirstSessionPrompt({ user: incomplete, seen: 'true', dismissedDate: new Date(now - 8 * DAY).toISOString(), now })).toBe(false);
  });
  it('yields while the quick match pop-up is active', () => {
    expect(shouldShowFirstSessionPrompt({ user: incomplete, quickMatchActive: true })).toBe(false);
  });
});

describe('web action-triggered profile gate (native rules)', () => {
  it('allows a bronze renter to swipe but still blocks saving and Super messages', () => {
    const u = renter();
    const swipe = evaluateProfileGate(u, 'swipe');
    expect(swipe.blocked).toBe(false);
    expect(swipe.requiredTier).toBe('bronze');
    expect(swipe.feature).toBe('Swiping');
    expect(swipe.nextItems).toEqual([]);
    const save = evaluateProfileGate(u, 'save_listing');
    expect(save.blocked).toBe(true);
    expect(save.requiredTier).toBe('silver');
    expect(save.nextItems.length).toBeGreaterThan(0);
    const sup = evaluateProfileGate(u, 'super_interest');
    expect(sup.blocked).toBe(true);
    expect(sup.requiredTier).toBe('gold');
  });

  it('allows a renter who meets the tier', () => {
    const silver = renter({ profilePicture: 'p', profileData: { city: 'New York', bio: 'A bio that is long enough to count.', preferences: {} } });
    expect(evaluateProfileGate(silver, 'swipe').blocked).toBe(false);
    expect(evaluateProfileGate(silver, 'save_listing').blocked).toBe(false);
    expect(evaluateProfileGate(silver, 'super_interest').blocked).toBe(true);
  });

  it('never gates hosts or signed-out visitors', () => {
    expect(evaluateProfileGate(renter({ role: 'host' }), 'save_listing').blocked).toBe(false);
    expect(evaluateProfileGate(null, 'swipe').blocked).toBe(false);
  });
});

describe('wiring across the four surfaces', () => {
  it('web Roommates has no inline daily question card, and keeps the first-session prompt and quick pop-up, with no swipe gate', () => {
    const s = read('screens/web/WebRoommatesScreen.tsx');
    // Dec 28 2026 (Errol): the inline Question of the Day card above the Roommates deck is removed; progressive pop-ups ask the questions.
    expect(s).not.toContain('<WebDailyQuestionCard');
    expect(s).toContain('<WebProfileCompletionPrompt />');
    expect(s).toContain('<QuickMatchQuestionPrompt surface="roommates" />');
    expect(s).not.toContain("guardProfileGate('swipe')");
    expect(s).toContain("guardProfileGate('super_interest')");
    expect(s).toContain('{gateModal}');
  });
  it('web Explore and listing detail gate saving; roommate detail gates Super Interest', () => {
    expect(read('screens/web/WebExploreScreen.tsx')).toContain("guardProfileGate('save_listing')");
    expect(read('screens/web/WebExploreScreen.tsx')).toContain('<QuickMatchQuestionPrompt surface="explore" />');
    expect(read('screens/web/WebListingDetailScreen.tsx')).toContain("guardProfileGate('save_listing')");
    expect(read('screens/web/WebRoommateDetailScreen.tsx')).toContain("guardProfileGate('super_interest')");
  });
  it('native iOS / Android Roommates and Explore mount the quick pop-up', () => {
    expect(read('screens/renter/RoommatesScreen.tsx')).toContain('<QuickMatchQuestionPrompt surface="roommates" />');
    expect(read('screens/renter/ExploreScreen.tsx')).toContain('<QuickMatchQuestionPrompt surface="explore" />');
  });
  it('web daily question card uses the same service path as native', () => {
    const web = read('components/web/WebDailyQuestionCard.tsx');
    const native = read('components/DailyQuestionCard.tsx');
    for (const fn of ['getDailyQuestion', 'answerDailyQuestion']) {
      expect(web).toContain(fn);
      expect(native).toContain(fn);
    }
  });
  it('quick pop-up saves through profileService.updateProfile and offers Skip for now', () => {
    const s = read('components/QuickMatchQuestionModal.tsx');
    expect(s).toContain("from '../services/profileService'");
    expect(s).toContain('updateProfile(userId');
    expect(s).toContain('Skip for now');
    expect(s).toContain('Answer one more');
    expect(s).toContain('Saved — refining your matches');
    expect(s).toContain('Tune your matches · ');
    expect(s).toContain('notifyQuickMatchAnswerSaved()');
  });
  it('adds no Fair Housing disclaimer boxes', () => {
    for (const f of ['components/QuickMatchQuestionModal.tsx', 'components/web/WebDailyQuestionCard.tsx', 'components/web/WebFeatureGateModal.tsx', 'components/web/WebProfileCompletionPrompt.tsx']) {
      expect(read(f)).not.toMatch(/Fair Housing/i);
    }
  });
  it('chat stays ungated on web, matching native (CTO-63 removed the chat gold gate)', () => {
    expect(read('screens/web/WebChatScreen.tsx')).not.toContain('useWebProfileGate');
    expect(read('screens/web/WebMessagesScreen.tsx')).not.toContain('useWebProfileGate');
  });
});
