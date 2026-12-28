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
} from '../utils/quickMatchQuestions';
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
  it('covers the nine core matching / lifestyle questions', () => {
    expect(QUICK_MATCH_QUESTIONS.map((q) => q.id)).toEqual([
      'sleepSchedule', 'cleanliness', 'noiseTolerance', 'guestPolicy', 'smoking', 'pets', 'quietHours', 'chores', 'overnightStays',
    ]);
    for (const q of QUICK_MATCH_QUESTIONS) expect(q.options.length).toBeGreaterThanOrEqual(3);
  });

  it('picks the next unanswered question and skips answered ones', () => {
    const snap = buildQuickMatchSnapshot(renter(), { sleep_schedule: 'early_bird', cleanliness: 5 });
    expect(getNextQuickMatchQuestion(snap)?.id).toBe('noiseTolerance');
    const snap2 = { ...snap, localAnswers: { noiseTolerance: 'prefer_quiet', guestPolicy: 'rarely' } };
    expect(getNextQuickMatchQuestion(snap2)?.id).toBe('smoking');
    expect(getNextQuickMatchQuestion(snap2, ['smoking'])?.id).toBe('pets');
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

  it('reads quiet hours and overnight stays from existing dealbreakers', () => {
    expect(isQuickMatchAnswered('quietHours', { dealbreakers: ['quiet_hours'] })).toBe(true);
    expect(isQuickMatchAnswered('overnightStays', { dealbreakers: ['no_overnight_guests'] })).toBe(true);
    expect(isQuickMatchAnswered('chores', {})).toBe(false);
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
    const d = evaluateQuickMatchTrigger({ user: renter(), snapshot: empty });
    expect(d.show).toBe(true);
    expect(d.question?.id).toBe('sleepSchedule');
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

  it('shows at most once per session', () => {
    expect(evaluateQuickMatchTrigger({ user: renter(), snapshot: empty, shownThisSession: true }).reason).toBe('session');
  });

  it('respects the skip / dismiss cooldown and the answered cooldown', () => {
    const now = Date.now();
    expect(evaluateQuickMatchTrigger({ user: renter(), snapshot: empty, dismissedAt: new Date(now - 1 * DAY).toISOString(), now }).reason).toBe('dismiss_cooldown');
    expect(evaluateQuickMatchTrigger({ user: renter(), snapshot: empty, dismissedAt: new Date(now - 4 * DAY).toISOString(), now }).show).toBe(true);
    expect(evaluateQuickMatchTrigger({ user: renter(), snapshot: empty, answeredAt: new Date(now - 2 * 60 * 60 * 1000).toISOString(), now }).reason).toBe('answered_cooldown');
    expect(evaluateQuickMatchTrigger({ user: renter(), snapshot: empty, answeredAt: new Date(now - 2 * DAY).toISOString(), now }).show).toBe(true);
    expect(evaluateQuickMatchTrigger({ user: renter(), snapshot: empty, dismissedAt: 'garbage', now }).show).toBe(true);
  });
});

describe('quick match answer payloads', () => {
  it('maps answers to the profiles columns used by the questionnaire / lifestyle screens', () => {
    expect(quickMatchProfileUpdate('sleepSchedule', 'early_sleeper')).toEqual({ sleep_schedule: 'early_bird' });
    expect(quickMatchProfileUpdate('sleepSchedule', 'late_sleeper')).toEqual({ sleep_schedule: 'night_owl' });
    expect(quickMatchProfileUpdate('sleepSchedule', 'irregular')).toEqual({ sleep_schedule: 'flexible' });
    expect(quickMatchProfileUpdate('cleanliness', 'very_tidy')).toEqual({ cleanliness: 5 });
    expect(quickMatchProfileUpdate('noiseTolerance', 'prefer_quiet')).toEqual({ noise_tolerance: 1 });
    expect(quickMatchProfileUpdate('guestPolicy', 'frequently')).toEqual({ guest_policy: 'frequently', guests: 'often' });
    expect(quickMatchProfileUpdate('smoking', 'only_outside')).toEqual({ smoking: 'only_outside' });
    expect(quickMatchProfileUpdate('pets', 'no_pets')).toEqual({ pets: 'no_pets', has_pets: false, pets_okay: 'no' });
  });

  it('adds strict quiet hours / no overnight guests without dropping existing dealbreakers', () => {
    expect(quickMatchProfileUpdate('quietHours', 'strict', ['no_smokers'])).toEqual({ dealbreakers: ['no_smokers', 'quiet_hours'] });
    expect(quickMatchProfileUpdate('overnightStays', 'no_overnight', null)).toEqual({ dealbreakers: ['no_overnight_guests'] });
    expect(quickMatchProfileUpdate('quietHours', 'strict', ['quiet_hours'])).toBeNull();
    expect(quickMatchProfileUpdate('quietHours', 'none', ['no_smokers'])).toBeNull();
  });

  it('keeps chores on device (no profile column)', () => {
    expect(quickMatchProfileUpdate('chores', 'take_turns')).toBeNull();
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
  it('blocks swiping and saving for a bronze renter and lists what to complete', () => {
    const u = renter();
    const swipe = evaluateProfileGate(u, 'swipe');
    expect(swipe.blocked).toBe(true);
    expect(swipe.requiredTier).toBe('silver');
    expect(swipe.feature).toBe('Swiping');
    expect(swipe.nextItems.length).toBeGreaterThan(0);
    expect(evaluateProfileGate(u, 'save_listing').blocked).toBe(true);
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
  it('web Roommates has the daily question card, first-session prompt, quick pop-up and swipe gate', () => {
    const s = read('screens/web/WebRoommatesScreen.tsx');
    expect(s).toContain('<WebDailyQuestionCard />');
    expect(s).toContain('<WebProfileCompletionPrompt />');
    expect(s).toContain('<QuickMatchQuestionPrompt surface="roommates" />');
    expect(s).toContain("guardProfileGate('swipe')");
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
    expect(s).toContain('Saved — your matches are tuned');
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
