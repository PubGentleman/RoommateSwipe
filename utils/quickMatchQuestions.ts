/**
 * Quick match question pop-ups (Dec 28 2026, Errol: "They are not suppose to answer all the question at sign up.
 * After signup, I was hoping for short pop ups with questions for them to answer.").
 *
 * Pure queue + trigger rules shared by mobile web, desktop web, native iOS and native Android.
 * One short matching / lifestyle question at a time, only unanswered ones, never during sign-up, never for hosts.
 */
import { resolveAppRole } from './roleAccess';
import { isWholeRenterProfile } from './wholeApartment';
import { smokingAnswered } from './smokingAnswered';

export type QuickMatchQuestionId =
  | 'sleepSchedule'
  | 'cleanliness'
  | 'noiseTolerance'
  | 'guestPolicy'
  | 'smoking'
  | 'pets'
  | 'quietHours'
  | 'chores'
  | 'overnightStays';

export interface QuickMatchOption {
  value: string;
  label: string;
  icon: string;
}

export interface QuickMatchQuestion {
  id: QuickMatchQuestionId;
  prompt: string;
  icon: string;
  options: QuickMatchOption[];
}

export const QUICK_MATCH_QUESTIONS: QuickMatchQuestion[] = [
  {
    id: 'sleepSchedule',
    prompt: "What's your sleep schedule?",
    icon: 'moon',
    options: [
      { value: 'early_sleeper', label: 'Early bird (bed by 10 PM)', icon: 'sunrise' },
      { value: 'late_sleeper', label: 'Night owl (after midnight)', icon: 'moon' },
      { value: 'flexible', label: 'Flexible', icon: 'clock' },
      { value: 'irregular', label: 'Shift worker / irregular', icon: 'shuffle' },
    ],
  },
  {
    id: 'cleanliness',
    prompt: 'How tidy do you keep shared spaces?',
    icon: 'droplet',
    options: [
      { value: 'very_tidy', label: 'Very clean, daily', icon: 'star' },
      { value: 'moderately_tidy', label: 'Pretty tidy, weekly', icon: 'thumbs-up' },
      { value: 'relaxed', label: 'Relaxed, when needed', icon: 'coffee' },
    ],
  },
  {
    id: 'noiseTolerance',
    prompt: 'How loud is your home usually?',
    icon: 'headphones',
    options: [
      { value: 'prefer_quiet', label: 'Library quiet', icon: 'moon' },
      { value: 'normal_noise', label: 'Some music / TV', icon: 'headphones' },
      { value: 'loud_environments', label: 'Lively', icon: 'headphones' },
    ],
  },
  {
    id: 'guestPolicy',
    prompt: 'How often do you have guests over?',
    icon: 'users',
    options: [
      { value: 'prefer_no_guests', label: 'Prefer no guests', icon: 'slash' },
      { value: 'rarely', label: 'Rarely', icon: 'moon' },
      { value: 'occasionally', label: 'Occasionally', icon: 'user' },
      { value: 'frequently', label: 'Guests welcome', icon: 'home' },
    ],
  },
  {
    id: 'smoking',
    prompt: 'Do you smoke?',
    icon: 'slash',
    options: [
      { value: 'no', label: 'Non-smoker', icon: 'slash' },
      { value: 'only_outside', label: 'Only outside', icon: 'wind' },
      { value: 'yes', label: 'Yes', icon: 'alert-circle' },
    ],
  },
  {
    id: 'pets',
    prompt: 'How do you feel about pets?',
    icon: 'heart',
    options: [
      { value: 'have_pets', label: 'I have pets', icon: 'heart' },
      { value: 'open_to_pets', label: 'Open to pets', icon: 'thumbs-up' },
      { value: 'no_pets', label: 'No pets', icon: 'x-circle' },
    ],
  },
  {
    id: 'quietHours',
    prompt: 'Do you need quiet hours at night?',
    icon: 'moon',
    options: [
      { value: 'strict', label: 'Yes, strict quiet hours', icon: 'moon' },
      { value: 'flexible', label: 'Some quiet is nice', icon: 'headphones' },
      { value: 'none', label: 'Not important to me', icon: 'headphones' },
    ],
  },
  {
    id: 'chores',
    prompt: 'How should roommates split chores?',
    icon: 'check-circle',
    options: [
      { value: 'take_turns', label: 'Take turns', icon: 'repeat' },
      { value: 'split_equally', label: 'Split tasks equally', icon: 'grid' },
      { value: 'hire_cleaner', label: 'Hire a cleaner together', icon: 'briefcase' },
      { value: 'relaxed', label: 'Keep it relaxed', icon: 'coffee' },
    ],
  },
  {
    id: 'overnightStays',
    prompt: 'How do you feel about overnight guests?',
    icon: 'moon',
    options: [
      { value: 'no_overnight', label: 'No overnight guests', icon: 'moon' },
      { value: 'occasionally', label: 'Occasionally is fine', icon: 'calendar' },
      { value: 'fine', label: 'Totally fine', icon: 'thumbs-up' },
    ],
  },
];

/** Up to this many questions per pop-up ("Answer one more"). */
export const QUICK_MATCH_MAX_PER_POPUP = 2;
/** After "Skip for now" / close, wait this many days before offering again. */
export const QUICK_MATCH_DISMISS_COOLDOWN_DAYS = 3;
/** After answering in a pop-up, wait this long before the next pop-up (next session, next day). */
export const QUICK_MATCH_ANSWERED_COOLDOWN_HOURS = 20;

export const quickMatchDismissKey = (userId: string) => `@rhome/quick_match_dismissed_at:${userId}`;
export const quickMatchAnsweredAtKey = (userId: string) => `@rhome/quick_match_answered_at:${userId}`;
export const quickMatchLocalAnswersKey = (userId: string) => `@rhome/quick_match_local_answers:${userId}`;
export const quickMatchSessionKey = (userId: string) => `@rhome/quick_match_shown_session:${userId}`;

/** Snapshot of what the renter already answered (profiles row + locally recorded answers). */
export interface QuickMatchSnapshot {
  sleepSchedule?: unknown;
  cleanliness?: unknown;
  noiseTolerance?: unknown;
  guestPolicy?: unknown;
  guests?: unknown;
  smoking?: unknown;
  pets?: unknown;
  hasPets?: unknown;
  dealbreakers?: unknown;
  /** Answers recorded on this device (covers "no"-style answers and questions without a profile column). */
  localAnswers?: Partial<Record<QuickMatchQuestionId, string>>;
}

const filled = (v: unknown): boolean => {
  if (v === null || v === undefined) return false;
  if (typeof v === 'string') return v.trim().length > 0;
  if (typeof v === 'number') return Number.isFinite(v);
  return true;
};

const dealbreakerHas = (dealbreakers: unknown, re: RegExp): boolean =>
  Array.isArray(dealbreakers) && dealbreakers.some((d) => typeof d === 'string' && re.test(d));

export function isQuickMatchAnswered(id: QuickMatchQuestionId, s: QuickMatchSnapshot): boolean {
  if (s.localAnswers && filled(s.localAnswers[id])) return true;
  switch (id) {
    case 'sleepSchedule': return filled(s.sleepSchedule);
    case 'cleanliness': return filled(s.cleanliness);
    case 'noiseTolerance': return filled(s.noiseTolerance);
    case 'guestPolicy': return filled(s.guestPolicy) || filled(s.guests);
    // profiles.smoking defaults to false, so a bare "no" only counts with a no-smoking dealbreaker (Pass 22 rule).
    case 'smoking': return smokingAnswered(s.smoking, s.dealbreakers);
    case 'pets': return filled(s.pets) || s.hasPets === true || s.hasPets === false;
    case 'quietHours': return dealbreakerHas(s.dealbreakers, /^quiet[_ -]?hours$/i);
    case 'overnightStays': return dealbreakerHas(s.dealbreakers, /^no[_ -]?overnight[_ -]?guests$/i) || dealbreakerHas(s.dealbreakers, /^guests_3plus$/i);
    case 'chores': return false;
    default: return false;
  }
}

/** Unanswered questions, in the fixed order above. */
export function getUnansweredQuickMatchQuestions(s: QuickMatchSnapshot): QuickMatchQuestion[] {
  return QUICK_MATCH_QUESTIONS.filter((q) => !isQuickMatchAnswered(q.id, s));
}

/** Next unanswered question, optionally skipping ids already handled in this pop-up. */
export function getNextQuickMatchQuestion(s: QuickMatchSnapshot, skipIds: QuickMatchQuestionId[] = []): QuickMatchQuestion | null {
  return getUnansweredQuickMatchQuestions(s).find((q) => !skipIds.includes(q.id)) ?? null;
}

export function isQuickMatchRenter(user: any): boolean {
  if (!user?.id) return false;
  if (resolveAppRole(user) !== 'renter') return false;
  // Solo whole-apartment seekers are not matched with roommates, so roommate lifestyle pop-ups do not apply.
  if (isWholeRenterProfile(user)) return false;
  return true;
}

export function isOnboardedForPrompts(user: any): boolean {
  if (!user) return false;
  const step = user.onboardingStep ?? user.onboarding_step;
  return step === 'complete' || !step;
}

export interface QuickMatchTriggerInput {
  user: any;
  snapshot: QuickMatchSnapshot;
  dismissedAt?: string | null;
  answeredAt?: string | null;
  shownThisSession?: boolean;
  now?: number;
}

export type QuickMatchTriggerReason =
  | 'show'
  | 'signed_out'
  | 'not_renter'
  | 'onboarding'
  | 'all_answered'
  | 'session'
  | 'dismiss_cooldown'
  | 'answered_cooldown';

const parseTime = (v?: string | null): number | null => {
  if (!v) return null;
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? t : null;
};

export function evaluateQuickMatchTrigger(input: QuickMatchTriggerInput): { show: boolean; reason: QuickMatchTriggerReason; question: QuickMatchQuestion | null } {
  const { user, snapshot } = input;
  const now = input.now ?? Date.now();
  const no = (reason: QuickMatchTriggerReason) => ({ show: false, reason, question: null });
  if (!user?.id) return no('signed_out');
  if (!isQuickMatchRenter(user)) return no('not_renter');
  if (!isOnboardedForPrompts(user)) return no('onboarding');
  const question = getNextQuickMatchQuestion(snapshot);
  if (!question) return no('all_answered');
  if (input.shownThisSession) return no('session');
  const dismissed = parseTime(input.dismissedAt);
  if (dismissed !== null && now - dismissed < QUICK_MATCH_DISMISS_COOLDOWN_DAYS * 24 * 60 * 60 * 1000) return no('dismiss_cooldown');
  const answered = parseTime(input.answeredAt);
  if (answered !== null && now - answered < QUICK_MATCH_ANSWERED_COOLDOWN_HOURS * 60 * 60 * 1000) return no('answered_cooldown');
  return { show: true, reason: 'show', question };
}

/**
 * Database payload for one answer, written through profileService.updateProfile (the same profiles row the
 * questionnaire and lifestyle screens write). Returns null when the answer has no profile column (kept on device).
 */
export function quickMatchProfileUpdate(id: QuickMatchQuestionId, value: string, currentDealbreakers?: unknown): Record<string, any> | null {
  switch (id) {
    case 'sleepSchedule': {
      const map: Record<string, string> = { early_sleeper: 'early_bird', late_sleeper: 'night_owl', flexible: 'flexible', irregular: 'flexible' };
      return { sleep_schedule: map[value] ?? value };
    }
    case 'cleanliness': {
      const map: Record<string, number> = { very_tidy: 5, moderately_tidy: 4, relaxed: 2 };
      return map[value] ? { cleanliness: map[value] } : null;
    }
    case 'noiseTolerance': {
      const map: Record<string, number> = { prefer_quiet: 1, normal_noise: 3, loud_environments: 5 };
      return map[value] ? { noise_tolerance: map[value] } : null;
    }
    case 'guestPolicy': {
      const legacy: Record<string, string> = { prefer_no_guests: 'rarely', rarely: 'rarely', occasionally: 'occasionally', frequently: 'often' };
      return { guest_policy: value, ...(legacy[value] ? { guests: legacy[value] } : {}) };
    }
    case 'smoking':
      return { smoking: value };
    case 'pets':
      if (value === 'have_pets') return { pets: 'have_pets', has_pets: true };
      if (value === 'open_to_pets') return { pets: 'open_to_pets', has_pets: false, pets_okay: 'yes' };
      if (value === 'no_pets') return { pets: 'no_pets', has_pets: false, pets_okay: 'no' };
      return null;
    case 'quietHours':
    case 'overnightStays': {
      const key = id === 'quietHours' ? 'quiet_hours' : 'no_overnight_guests';
      const strict = id === 'quietHours' ? value === 'strict' : value === 'no_overnight';
      if (!strict) return null; // a "no" is recorded on device only, so existing dealbreakers are never rewritten
      const cur = Array.isArray(currentDealbreakers) ? currentDealbreakers.filter((d) => typeof d === 'string') : [];
      if (cur.includes(key)) return null;
      return { dealbreakers: [...cur, key] };
    }
    case 'chores':
      return null;
    default:
      return null;
  }
}

/** Local profileData patch so the in-memory user reflects the answer right away. */
export function quickMatchLocalPreferencePatch(id: QuickMatchQuestionId, value: string): Record<string, any> {
  switch (id) {
    case 'sleepSchedule': return { sleepSchedule: value };
    case 'cleanliness': return { cleanliness: value };
    case 'noiseTolerance': return { noiseTolerance: value };
    case 'guestPolicy': return { guestPolicy: value };
    case 'smoking': return { smoking: value };
    case 'pets': return { pets: value };
    default: return {};
  }
}

/** Build the snapshot from the auth user, the profiles row (optional) and device-recorded answers. */
export function buildQuickMatchSnapshot(user: any, row: Record<string, any> | null | undefined, localAnswers?: Partial<Record<QuickMatchQuestionId, string>>): QuickMatchSnapshot {
  const prefs = user?.profileData?.preferences ?? {};
  const p = row ?? {};
  return {
    sleepSchedule: p.sleep_schedule ?? prefs.sleepSchedule,
    cleanliness: p.cleanliness ?? prefs.cleanliness,
    noiseTolerance: p.noise_tolerance ?? prefs.noiseTolerance,
    guestPolicy: p.guest_policy ?? prefs.guestPolicy,
    guests: p.guests ?? prefs.guests,
    smoking: p.smoking ?? prefs.smoking,
    pets: p.pets ?? prefs.pets,
    hasPets: p.has_pets ?? prefs.hasPets,
    dealbreakers: p.dealbreakers ?? user?.profileData?.dealbreakers,
    localAnswers,
  };
}

// ---- Cross-component coordination -------------------------------------------------------------
// Only one pop-up instance may own the quick question at a time (tabs stay mounted), and the native
// first-session profile prompt yields while the quick question pop-up is showing or about to show.
let quickMatchOwner: string | null = null;
let quickMatchPendingOrVisible = false;
const listeners = new Set<() => void>();

export function claimQuickMatchPrompt(owner: string): boolean {
  if (quickMatchOwner && quickMatchOwner !== owner) return false;
  quickMatchOwner = owner;
  return true;
}
export function releaseQuickMatchPrompt(owner: string): void {
  if (quickMatchOwner === owner) quickMatchOwner = null;
}
export function setQuickMatchPromptActive(active: boolean): void {
  quickMatchPendingOrVisible = active;
  listeners.forEach((l) => { try { l(); } catch { /* ignore */ } });
}
export function isQuickMatchPromptActive(): boolean {
  return quickMatchPendingOrVisible;
}
export function subscribeQuickMatchPrompt(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
