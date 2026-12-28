/**
 * Pi Matchmaker 24-Question Vetted Library & Smart Pop-Up Triggers (Dec 28 2026).
 *
 * Pure queue, eligibility, and Pi smart-selection rules shared across all 4 surfaces:
 * mobile web, desktop web, native iOS, and native Android.
 *
 * - Core 8 questions come first in Errol's locked order, followed by 16 vetted Fair Housing–safe
 *   NYC daily-habit questions (24 total), written in a warm, conversational, human NYC voice.
 * - Eligible viewers: roommate-seeking renters AND eligible live-in hosts (individual hosts sharing
 *   common spaces with a roommate). Non-exempt landlords, whole-unit hosts, agents, brokers, and
 *   management companies NEVER receive personal lifestyle matching questions.
 * - Zero SQL migrations: new answers ride as private `qm:<id>:<value>` tags in `profiles.dealbreakers`.
 */
import { resolveAppRole } from './roleAccess';
import { isWholeRenterProfile } from './wholeApartment';
import { smokingAnswered } from './smokingAnswered';
import { getPiSkipTraitHints, type PiSwipeSignal } from './piMatchmaker';

export type CoreQuickMatchQuestionId =
  | 'smoking'
  | 'pets'
  | 'sleepSchedule'
  | 'cleanliness'
  | 'quietHours'
  | 'overnightStays'
  | 'chores'
  | 'socialVibe';

export type ExtendedQuickMatchQuestionId =
  | 'wfhSchedule'
  | 'cookingHabits'
  | 'dishesRule'
  | 'sharedEssentials'
  | 'thermostatVibe'
  | 'bathroomRoutine'
  | 'shoesInside'
  | 'partnerStays'
  | 'hostingFriends'
  | 'commonAreaAudio'
  | 'alcohol420'
  | 'commonAreaStyle'
  | 'houseCommunication'
  | 'budgetFlex'
  | 'moveInFlex'
  | 'leaseLength';

export type QuickMatchQuestionId = CoreQuickMatchQuestionId | ExtendedQuickMatchQuestionId;

export interface QuickMatchOption {
  value: string;
  label: string;
  icon: string;
}

export interface QuickMatchQuestion {
  id: QuickMatchQuestionId;
  prompt: string;
  icon: string;
  tier: 'core' | 'refinement';
  /** Safe trait bucket used by Pi to match skip-pattern signals to the highest-value next question. */
  signalTrait?: 'budget' | 'moveIn' | 'smoking' | 'pets' | 'cleanliness' | 'sleepSchedule' | 'noiseTolerance' | 'neighborhood' | 'habits';
  options: QuickMatchOption[];
}

export const CORE_QUICK_MATCH_IDS: readonly CoreQuickMatchQuestionId[] = [
  'smoking',
  'pets',
  'sleepSchedule',
  'cleanliness',
  'quietHours',
  'overnightStays',
  'chores',
  'socialVibe',
] as const;

/**
 * Full 24-question vetted Fair Housing–safe NYC roommate library.
 * Core 8 in Errol's locked order (1–8), followed by 16 conversational daily-habit questions (9–24).
 */
export const QUICK_MATCH_QUESTIONS: QuickMatchQuestion[] = [
  // ---- Core 8 (Errol's locked order) ----
  {
    id: 'smoking',
    prompt: 'Smoke-free home, or is lighting up okay?',
    icon: 'slash',
    tier: 'core',
    signalTrait: 'smoking',
    options: [
      { value: 'no', label: 'Keep it smoke-free', icon: 'slash' },
      { value: 'only_outside', label: 'Outside / stoop only', icon: 'wind' },
      { value: 'yes', label: 'Smoking is fine', icon: 'alert-circle' },
    ],
  },
  {
    id: 'pets',
    prompt: 'Roommate with a dog or cat — yay or nay?',
    icon: 'heart',
    tier: 'core',
    signalTrait: 'pets',
    options: [
      { value: 'have_pets', label: 'I bring a pet!', icon: 'heart' },
      { value: 'open_to_pets', label: 'Love ' + 'em, bring ' + 'em', icon: 'thumbs-up' },
      { value: 'no_pets', label: 'No pets for me', icon: 'x-circle' },
    ],
  },
  {
    id: 'sleepSchedule',
    prompt: 'When does your apartment go into sleep mode?',
    icon: 'moon',
    tier: 'core',
    signalTrait: 'sleepSchedule',
    options: [
      { value: 'early_sleeper', label: 'Early bird (lights out by 10)', icon: 'sunrise' },
      { value: 'late_sleeper', label: 'Night owl (past midnight)', icon: 'moon' },
      { value: 'flexible', label: 'Somewhere in between', icon: 'clock' },
      { value: 'irregular', label: 'Shift work / wild hours', icon: 'shuffle' },
    ],
  },
  {
    id: 'cleanliness',
    prompt: 'How spotless do you like the shared spaces?',
    icon: 'droplet',
    tier: 'core',
    signalTrait: 'cleanliness',
    options: [
      { value: 'very_tidy', label: 'Sparkling every day', icon: 'star' },
      { value: 'moderately_tidy', label: 'Tidy, weekly reset', icon: 'thumbs-up' },
      { value: 'relaxed', label: 'Lived-in & chill', icon: 'coffee' },
    ],
  },
  {
    id: 'quietHours',
    prompt: 'Ideal apartment soundtrack on a weeknight?',
    icon: 'volume-2',
    tier: 'core',
    signalTrait: 'noiseTolerance',
    options: [
      { value: 'strict', label: 'Library quiet at night', icon: 'moon' },
      { value: 'flexible', label: 'Low music or TV is cool', icon: 'headphones' },
      { value: 'none', label: 'Lively NYC energy is fine', icon: 'volume-2' },
    ],
  },
  {
    id: 'overnightStays',
    prompt: 'Overnight guests crashing in the apartment?',
    icon: 'users',
    tier: 'core',
    signalTrait: 'habits',
    options: [
      { value: 'no_overnight', label: 'Rather keep it just us', icon: 'slash' },
      { value: 'occasionally', label: 'Every now and then', icon: 'calendar' },
      { value: 'fine', label: 'Totally cool with it', icon: 'thumbs-up' },
    ],
  },
  {
    id: 'chores',
    prompt: 'How should we tackle trash, floors, and bathroom duty?',
    icon: 'check-circle',
    tier: 'core',
    signalTrait: 'cleanliness',
    options: [
      { value: 'take_turns', label: 'Rotate week by week', icon: 'repeat' },
      { value: 'split_equally', label: 'Own specific chores', icon: 'grid' },
      { value: 'hire_cleaner', label: 'Split a cleaner!', icon: 'briefcase' },
      { value: 'relaxed', label: 'Pitch in as we go', icon: 'coffee' },
    ],
  },
  {
    id: 'socialVibe',
    prompt: 'Dream roommate dynamic?',
    icon: 'smile',
    tier: 'core',
    signalTrait: 'habits',
    options: [
      { value: 'private', label: 'Polite ships in the night', icon: 'user' },
      { value: 'friendly', label: 'Friendly chats, own lives', icon: 'smile' },
      { value: 'social', label: 'Dinners & hangout buddies', icon: 'users' },
    ],
  },

  // ---- 16 New Vetted NYC Daily-Habit Questions (9–24) ----
  {
    id: 'wfhSchedule',
    prompt: 'How often is the living room your daytime office?',
    icon: 'laptop',
    tier: 'refinement',
    signalTrait: 'sleepSchedule',
    options: [
      { value: 'in_person', label: 'Out on the subway daily', icon: 'navigation' },
      { value: 'hybrid', label: 'Hybrid (2–3 days WFH)', icon: 'calendar' },
      { value: 'mostly_wfh', label: 'Mostly WFH at home', icon: 'home' },
      { value: 'varies', label: 'Changes every week', icon: 'shuffle' },
    ],
  },
  {
    id: 'cookingHabits',
    prompt: 'Be real — how much action does the stove get?',
    icon: 'coffee',
    tier: 'refinement',
    signalTrait: 'habits',
    options: [
      { value: 'rarely', label: 'Takeout & bodega loyal', icon: 'shopping-bag' },
      { value: 'quick_meals', label: 'Quick 15-min meals', icon: 'clock' },
      { value: 'daily_cook', label: 'Cooking most nights', icon: 'sun' },
      { value: 'shared_dinners', label: 'Love cooking together', icon: 'heart' },
    ],
  },
  {
    id: 'dishesRule',
    prompt: 'Be honest: how long can a mug chill in the sink?',
    icon: 'droplet',
    tier: 'refinement',
    signalTrait: 'cleanliness',
    options: [
      { value: 'right_away', label: 'Wash it right away', icon: 'check' },
      { value: 'same_day', label: 'Cleared before bed', icon: 'moon' },
      { value: 'next_morning', label: 'Next morning is fine', icon: 'sunrise' },
    ],
  },
  {
    id: 'sharedEssentials',
    prompt: 'Paper towels, dish soap, TP — how do we split it?',
    icon: 'shopping-cart',
    tier: 'refinement',
    signalTrait: 'budget',
    options: [
      { value: 'split_all', label: 'Split all house staples', icon: 'users' },
      { value: 'split_basics', label: 'Just the basics (TP/soap)', icon: 'check-circle' },
      { value: 'buy_own', label: 'Everyone buys their own', icon: 'user' },
    ],
  },
  {
    id: 'thermostatVibe',
    prompt: 'Ideal apartment thermostat vibe?',
    icon: 'thermometer',
    tier: 'refinement',
    signalTrait: 'habits',
    options: [
      { value: 'cool', label: 'Cozy sweater cold', icon: 'wind' },
      { value: 'balanced', label: 'Right in the middle (68–72°)', icon: 'sliders' },
      { value: 'warm', label: 'Tropical & toasty', icon: 'sun' },
    ],
  },
  {
    id: 'bathroomRoutine',
    prompt: 'Morning bathroom rush — what is your style?',
    icon: 'clock',
    tier: 'refinement',
    signalTrait: 'sleepSchedule',
    options: [
      { value: 'quick', label: 'In and out in 10 mins', icon: 'zap' },
      { value: 'average', label: 'Normal routine, easy to sync', icon: 'clock' },
      { value: 'private_bath', label: 'Really want my own bath', icon: 'lock' },
    ],
  },
  {
    id: 'shoesInside',
    prompt: 'NYC street shoes inside the apartment?',
    icon: 'home',
    tier: 'refinement',
    signalTrait: 'cleanliness',
    options: [
      { value: 'shoes_off', label: 'Hard no — off at the door', icon: 'slash' },
      { value: 'prefer_off', label: 'Prefer shoes off', icon: 'thumbs-up' },
      { value: 'shoes_on', label: 'Shoes on is no big deal', icon: 'check' },
    ],
  },
  {
    id: 'partnerStays',
    prompt: 'Significant other staying over — what feels fair?',
    icon: 'heart',
    tier: 'refinement',
    signalTrait: 'habits',
    options: [
      { value: 'rarely', label: 'Keep it rare', icon: 'slash' },
      { value: 'one_two', label: '1–2 nights a week', icon: 'calendar' },
      { value: 'three_plus', label: '3+ nights is totally cool', icon: 'heart' },
    ],
  },
  {
    id: 'hostingFriends',
    prompt: 'Friends coming over for dinner or pre-games?',
    icon: 'users',
    tier: 'refinement',
    signalTrait: 'noiseTolerance',
    options: [
      { value: 'quiet', label: 'Home is my quiet sanctuary', icon: 'moon' },
      { value: 'dinners', label: 'Chill dinners now and then', icon: 'coffee' },
      { value: 'love_hosting', label: 'Love hosting small hangs', icon: 'music' },
    ],
  },
  {
    id: 'commonAreaAudio',
    prompt: 'Music, TV, and Zoom calls in the living room?',
    icon: 'headphones',
    tier: 'refinement',
    signalTrait: 'noiseTolerance',
    options: [
      { value: 'headphones', label: 'Headphones most of the time', icon: 'headphones' },
      { value: 'low_volume', label: 'Low volume is totally fine', icon: 'volume-1' },
      { value: 'open_lively', label: 'Play it out loud!', icon: 'volume-2' },
    ],
  },
  {
    id: 'alcohol420',
    prompt: 'Wine night or 420 at home — where do you land?',
    icon: 'coffee',
    tier: 'refinement',
    signalTrait: 'smoking',
    options: [
      { value: 'neither', label: 'Prefer neither at home', icon: 'slash' },
      { value: 'social_drinks', label: 'Social drinks only', icon: 'coffee' },
      { value: '420_friendly', label: '420 friendly', icon: 'wind' },
      { value: 'both_fine', label: 'Both are totally fine', icon: 'thumbs-up' },
    ],
  },
  {
    id: 'commonAreaStyle',
    prompt: 'Living room aesthetic — what feels like home?',
    icon: 'layout',
    tier: 'refinement',
    signalTrait: 'cleanliness',
    options: [
      { value: 'minimal', label: 'Minimal & clutter-free', icon: 'minimize-2' },
      { value: 'cozy', label: 'Cozy, plants & lived-in', icon: 'home' },
      { value: 'flexible', label: 'Happy to blend styles', icon: 'smile' },
    ],
  },
  {
    id: 'houseCommunication',
    prompt: 'If a tiny house annoyance pops up, how should we handle it?',
    icon: 'message-circle',
    tier: 'refinement',
    signalTrait: 'habits',
    options: [
      { value: 'direct', label: 'Tell me straight right away', icon: 'zap' },
      { value: 'quick_text', label: 'Friendly quick text', icon: 'message-circle' },
      { value: 'casual', label: 'Easygoing check-in later', icon: 'coffee' },
    ],
  },
  {
    id: 'budgetFlex',
    prompt: 'For the dream roommate & spot, any wiggle room on rent?',
    icon: 'dollar-sign',
    tier: 'refinement',
    signalTrait: 'budget',
    options: [
      { value: 'strict', label: 'Strict max — no stretch', icon: 'lock' },
      { value: 'plus_150', label: 'Could stretch +$150/mo', icon: 'trending-up' },
      { value: 'plus_300', label: 'Up to +$300 for the right fit', icon: 'star' },
    ],
  },
  {
    id: 'moveInFlex',
    prompt: 'How locked-in is your move-in date?',
    icon: 'calendar',
    tier: 'refinement',
    signalTrait: 'moveIn',
    options: [
      { value: 'exact', label: 'Locked to my exact date', icon: 'lock' },
      { value: 'two_weeks', label: 'Wiggle room of ±2 weeks', icon: 'calendar' },
      { value: 'one_month', label: '±1 month works for me', icon: 'clock' },
      { value: 'flexible', label: 'Super flexible on timing', icon: 'shuffle' },
    ],
  },
  {
    id: 'leaseLength',
    prompt: 'How long are you hoping to settle in?',
    icon: 'key',
    tier: 'refinement',
    signalTrait: 'moveIn',
    options: [
      { value: 'short', label: 'Short-term (3–6 months)', icon: 'clock' },
      { value: 'standard', label: 'Classic 12-month lease', icon: 'calendar' },
      { value: 'long', label: 'Long-term (12+ months)', icon: 'home' },
      { value: 'flexible', label: 'Open to whatever fits', icon: 'shuffle' },
    ],
  },
];

export const QUICK_MATCH_TOTAL = QUICK_MATCH_QUESTIONS.length;

const EXTENDED_VALID_VALUES: Record<ExtendedQuickMatchQuestionId, readonly string[]> = {
  wfhSchedule: ['in_person', 'hybrid', 'mostly_wfh', 'varies'],
  cookingHabits: ['rarely', 'quick_meals', 'daily_cook', 'shared_dinners'],
  dishesRule: ['right_away', 'same_day', 'next_morning'],
  sharedEssentials: ['split_all', 'split_basics', 'buy_own'],
  thermostatVibe: ['cool', 'balanced', 'warm'],
  bathroomRoutine: ['quick', 'average', 'private_bath'],
  shoesInside: ['shoes_off', 'prefer_off', 'shoes_on'],
  partnerStays: ['rarely', 'one_two', 'three_plus'],
  hostingFriends: ['quiet', 'dinners', 'love_hosting'],
  commonAreaAudio: ['headphones', 'low_volume', 'open_lively'],
  alcohol420: ['neither', 'social_drinks', '420_friendly', 'both_fine'],
  commonAreaStyle: ['minimal', 'cozy', 'flexible'],
  houseCommunication: ['direct', 'quick_text', 'casual'],
  budgetFlex: ['strict', 'plus_150', 'plus_300'],
  moveInFlex: ['exact', 'two_weeks', 'one_month', 'flexible'],
  leaseLength: ['short', 'standard', 'long', 'flexible'],
};

/** 1-based position of a question in the 24-question library. */
export function quickMatchQuestionNumber(id: QuickMatchQuestionId): number {
  return QUICK_MATCH_QUESTIONS.findIndex((q) => q.id === id) + 1;
}

/** Up to this many questions per pop-up ("Answer one more"). */
export const QUICK_MATCH_MAX_PER_POPUP = 2;
/** After "Skip for now" / close, wait 24 hours before offering again. */
export const QUICK_MATCH_DISMISS_COOLDOWN_HOURS = 24;
/** After answering in a pop-up, wait this long before the next pop-up (next session, next day). */
export const QUICK_MATCH_ANSWERED_COOLDOWN_HOURS = 20;
/** Earned triggers: never on first load. */
export const QUICK_MATCH_SWIPES_TO_TRIGGER = 3;
export const QUICK_MATCH_LISTINGS_TO_TRIGGER = 2;

export const quickMatchDismissKey = (userId: string) => `@rhome/quick_match_dismissed_at:${userId}`;
export const quickMatchAnsweredAtKey = (userId: string) => `@rhome/quick_match_answered_at:${userId}`;
export const quickMatchLocalAnswersKey = (userId: string) => `@rhome/quick_match_local_answers:${userId}`;
export const quickMatchSessionKey = (userId: string) => `@rhome/quick_match_shown_session:${userId}`;

/**
 * Private `qm:` tags inside `profiles.dealbreakers` (zero SQL migrations).
 * Unknown tags are ignored by canonicalDealbreakers so they never act as hard dealbreakers.
 */
export const QM_TAG_PREFIX = 'qm:';
export const qmSmokingTag = (v: 'no' | 'outside' | 'yes') => `qm:smoking:${v}`;
export const qmChoresTag = (v: string) => `qm:chores:${v}`;
export const qmSocialTag = (v: string) => `qm:social:${v}`;
export const qmHabitTag = (id: ExtendedQuickMatchQuestionId, value: string) => `qm:${id}:${value}`;

export const isQuickMatchTag = (d: unknown): boolean => typeof d === 'string' && d.startsWith(QM_TAG_PREFIX);

/** Keep the private qm: tags when another screen rewrites the dealbreakers list. */
export function preserveQuickMatchTags(existing: unknown, next: unknown): string[] {
  const keep = Array.isArray(existing) ? (existing.filter(isQuickMatchTag) as string[]) : [];
  const base = Array.isArray(next) ? (next.filter((d) => typeof d === 'string' && !isQuickMatchTag(d)) as string[]) : [];
  return [...base, ...keep.filter((k) => !base.includes(k))];
}

const tagValue = (dealbreakers: unknown, prefix: string): string | undefined => {
  if (!Array.isArray(dealbreakers)) return undefined;
  for (const d of dealbreakers) if (typeof d === 'string' && d.startsWith(prefix)) return d.slice(prefix.length);
  return undefined;
};
export const qmSmokingFromTags = (d: unknown) => tagValue(d, 'qm:smoking:');
export const qmChoresFromTags = (d: unknown) => tagValue(d, 'qm:chores:');
export const qmSocialFromTags = (d: unknown) => tagValue(d, 'qm:social:');
export const qmHabitFromTags = (d: unknown, id: ExtendedQuickMatchQuestionId) => tagValue(d, `qm:${id}:`);

function withTag(current: unknown, prefix: string, tag: string | null): string[] {
  const cur = Array.isArray(current) ? current.filter((d): d is string => typeof d === 'string') : [];
  const rest = cur.filter((d) => !d.startsWith(prefix));
  return tag ? [...rest, tag] : rest;
}

/** Snapshot of what the renter or live-in host already answered (profiles row + locally recorded answers). */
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
  /** Answers recorded on this device (covers answers given before this version shipped). */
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
    // profiles.smoking defaults to false, so a bare "no" only counts with a no-smoking dealbreaker or our qm:smoking tag.
    case 'smoking': return !!qmSmokingFromTags(s.dealbreakers) || smokingAnswered(s.smoking, s.dealbreakers);
    case 'pets': return filled(s.pets) || s.hasPets === true || s.hasPets === false;
    case 'sleepSchedule': return filled(s.sleepSchedule) && s.sleepSchedule !== 'flexible';
    case 'cleanliness': return filled(s.cleanliness);
    case 'quietHours': return filled(s.noiseTolerance) || dealbreakerHas(s.dealbreakers, /^quiet[_ -]?hours$/i);
    case 'overnightStays':
      return filled(s.guestPolicy)
        || dealbreakerHas(s.dealbreakers, /^no[_ -]?overnight[_ -]?guests$/i)
        || dealbreakerHas(s.dealbreakers, /^guests_3plus$/i);
    case 'chores': return !!qmChoresFromTags(s.dealbreakers);
    case 'socialVibe': return !!qmSocialFromTags(s.dealbreakers);
    default:
      return !!qmHabitFromTags(s.dealbreakers, id);
  }
}

/** Unanswered questions, in library order (Core 8 first, then 16 refinement questions). */
export function getUnansweredQuickMatchQuestions(s: QuickMatchSnapshot): QuickMatchQuestion[] {
  return QUICK_MATCH_QUESTIONS.filter((q) => !isQuickMatchAnswered(q.id, s));
}

/** Next unanswered question in default order, optionally skipping ids already handled in this pop-up. */
export function getNextQuickMatchQuestion(s: QuickMatchSnapshot, skipIds: QuickMatchQuestionId[] = []): QuickMatchQuestion | null {
  return getUnansweredQuickMatchQuestions(s).find((q) => !skipIds.includes(q.id)) ?? null;
}

/**
 * Fair Housing–compliant eligibility for live-in hosts:
 * - Only an individual host account (NOT landlord, agent, broker, or company)
 * - AND confirmed live-in status (either caller passes `isLiveInHost: true` from their active room listing,
 *   or user has `hostType === 'live_in_host'` / `hasLiveInListing === true` / `hostLivesIn === true`).
 * Non-exempt landlords, whole-unit hosts, agents, brokers, and management companies ALWAYS return false.
 */
export function isEligibleLiveInHostForQuickMatch(user: any, opts?: { isLiveInHost?: boolean }): boolean {
  if (!user?.id) return false;
  if (resolveAppRole(user) !== 'host') return false;
  const ht = String(user.hostType ?? user.host_type ?? 'individual').toLowerCase();
  if (ht === 'landlord' || ht === 'agent' || ht === 'broker' || ht === 'company') return false;
  if (opts?.isLiveInHost === false) return false;
  return (
    opts?.isLiveInHost === true ||
    ht === 'live_in_host' ||
    user.hasLiveInListing === true ||
    user.hostLivesIn === true ||
    user.host_lives_in === true
  );
}

export function isQuickMatchRenter(user: any): boolean {
  if (!user?.id) return false;
  if (resolveAppRole(user) !== 'renter') return false;
  // Solo whole-apartment seekers are not matched with roommates, so roommate lifestyle pop-ups do not apply.
  if (isWholeRenterProfile(user)) return false;
  return true;
}

/** Eligible for the 24-question Pi Matchmaker library: roommate-seeking renters OR eligible live-in hosts. */
export function isQuickMatchEligible(user: any, opts?: { isLiveInHost?: boolean }): boolean {
  return isQuickMatchRenter(user) || isEligibleLiveInHostForQuickMatch(user, opts);
}

export function isOnboardedForPrompts(user: any): boolean {
  if (!user) return false;
  const step = user.onboardingStep ?? user.onboarding_step;
  return step === 'complete' || !step;
}

export interface PiQuestionSelection {
  question: QuickMatchQuestion | null;
  piIntro: string;
}

/**
 * Pi Smart Question Selection:
 * 1. Prioritizes unanswered Core 8 questions first (in Errol's locked order) so major dealbreakers
 *    and daily rhythm are settled early.
 * 2. Once Core 8 are answered, picks from the remaining 16 questions by:
 *    - Opt-in Pi skip-pattern hints (ONLY when `piChatLearningOptIn === true`) — surfaces the
 *      question matching the trait driving passes (e.g. budgetFlex, moveInFlex, dishesRule, commonAreaAudio).
 *    - Deck trait variance (when `deckCards` are supplied) — picks the unanswered question whose
 *      trait has the widest spread in the current deck so one tap narrows matches fastest.
 *    - Falls back cleanly to library order.
 * Always returns a short, warm, conversational Pi intro line.
 */
export function selectNextPiQuestion(input: {
  snapshot: QuickMatchSnapshot;
  skipIds?: QuickMatchQuestionId[];
  skipSignals?: readonly PiSwipeSignal[];
  piChatLearningOptIn?: boolean;
  deckCards?: readonly Record<string, any>[];
  isLiveInHost?: boolean;
}): PiQuestionSelection {
  const skip = input.skipIds ?? [];
  const unanswered = getUnansweredQuickMatchQuestions(input.snapshot).filter((q) => !skip.includes(q.id));
  if (!unanswered.length) {
    return { question: null, piIntro: '' };
  }

  // Phase 1: Core 8 first (locked order)
  const coreNext = unanswered.find((q) => q.tier === 'core');
  if (coreNext) {
    const piIntro = input.isLiveInHost
      ? 'Pi wants to match your home vibe head-to-head with renters — quick 1-tap:'
      : 'Pi is dialing in your deck — one quick tap to sharpen your matches:';
    return { question: coreNext, piIntro };
  }

  // Phase 2: Refinement 16 — use opt-in Pi skip-pattern hints first (strictly gated on piChatLearningOptIn === true)
  const hints = getPiSkipTraitHints(input.skipSignals ?? [], input.piChatLearningOptIn);
  if (hints.topPassTraits.length > 0) {
    for (const trait of hints.topPassTraits) {
      const matchQ = unanswered.find((q) => q.signalTrait === trait);
      if (matchQ) {
        const introByTrait: Partial<Record<typeof trait, string>> = {
          budget: 'Pi noticed you are picky on rent — quick check to widen or tighten your matches:',
          moveIn: 'Pi wants to nail your move-in timing — one quick tap:',
          cleanliness: 'Pi noticed home-tidiness matters to you — quick house-vibe check:',
          noiseTolerance: 'Pi is tuning your apartment soundtrack — quick 1-tap:',
          sleepSchedule: 'Pi is lining up your daily rhythm with the deck:',
          smoking: 'Pi wants to keep your home air & vibe right on target:',
          pets: 'Pi is fine-tuning your home-vibe matches:',
        };
        return {
          question: matchQ,
          piIntro: introByTrait[trait] ?? 'Pi picked this quick question from your swipes to sharpen your deck:',
        };
      }
    }
  }

  // Phase 2b: Deck trait variance — pick the refinement question that differentiates the current deck most
  const cards = input.deckCards ?? [];
  if (cards.length >= 3) {
    const distinct = (vals: Array<unknown>) => new Set(vals.filter((v) => v !== undefined && v !== null && String(v).trim() !== '').map((v) => String(v).toLowerCase())).size;
    const spread: Record<string, number> = {
      budget: distinct(cards.map((c) => c.budgetMax ?? c.budget)),
      moveIn: distinct(cards.map((c) => c.moveInDate ?? c.move_in_date)),
      cleanliness: distinct(cards.map((c) => c.cleanliness ?? c.profileData?.preferences?.cleanliness)),
      noiseTolerance: distinct(cards.map((c) => c.noiseTolerance ?? c.profileData?.preferences?.noiseTolerance)),
      sleepSchedule: distinct(cards.map((c) => c.sleepSchedule ?? c.profileData?.preferences?.sleepSchedule)),
    };
    let bestQ: QuickMatchQuestion | null = null;
    let bestSpread = 1;
    for (const q of unanswered) {
      const s = q.signalTrait ? (spread[q.signalTrait] ?? 0) : 0;
      if (s > bestSpread) {
        bestSpread = s;
        bestQ = q;
      }
    }
    if (bestQ) {
      return {
        question: bestQ,
        piIntro: input.isLiveInHost
          ? 'Pi picked the fastest question to narrow your renter picks:'
          : 'Pi picked the one question that will narrow your deck fastest:',
      };
    }
  }

  // Fallback: next refinement question in library order
  return {
    question: unanswered[0],
    piIntro: input.isLiveInHost
      ? 'Quick house-vibe question from Pi to sharpen your roommate matches:'
      : 'Quick daily-vibe check from Pi to level up your next swipes:',
  };
}

export interface QuickMatchTriggerInput {
  user: any;
  snapshot: QuickMatchSnapshot;
  dismissedAt?: string | null;
  answeredAt?: string | null;
  shownThisSession?: boolean;
  /** Earned search activity this session. */
  swipes?: number;
  listings?: number;
  /** True when the signed-in individual host has a qualifying live-in room listing. */
  isLiveInHost?: boolean;
  /** Opt-in Pi skip-pattern signals (used ONLY when user.piChatLearningOptIn === true). */
  skipSignals?: readonly PiSwipeSignal[];
  /** Optional current deck cards for Pi trait-variance selection. */
  deckCards?: readonly Record<string, any>[];
  now?: number;
}

export type QuickMatchTriggerReason =
  | 'show'
  | 'signed_out'
  | 'not_renter'
  | 'onboarding'
  | 'all_answered'
  | 'not_earned'
  | 'session'
  | 'dismiss_cooldown'
  | 'answered_cooldown';

const parseTime = (v?: string | null): number | null => {
  if (!v) return null;
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? t : null;
};

export function quickMatchEarned(swipes = 0, listings = 0): boolean {
  return swipes >= QUICK_MATCH_SWIPES_TO_TRIGGER || listings >= QUICK_MATCH_LISTINGS_TO_TRIGGER;
}

export function evaluateQuickMatchTrigger(input: QuickMatchTriggerInput): {
  show: boolean;
  reason: QuickMatchTriggerReason;
  question: QuickMatchQuestion | null;
  piIntro?: string;
} {
  const { user, snapshot } = input;
  const now = input.now ?? Date.now();
  const no = (reason: QuickMatchTriggerReason) => ({ show: false, reason, question: null });
  if (!user?.id) return no('signed_out');
  const liveInHost = isEligibleLiveInHostForQuickMatch(user, { isLiveInHost: input.isLiveInHost });
  if (!isQuickMatchRenter(user) && !liveInHost) return no('not_renter');
  if (!isOnboardedForPrompts(user)) return no('onboarding');
  const picked = selectNextPiQuestion({
    snapshot,
    skipSignals: input.skipSignals,
    piChatLearningOptIn: user?.piChatLearningOptIn === true || user?.pi_chat_learning_opt_in === true,
    deckCards: input.deckCards,
    isLiveInHost: liveInHost,
  });
  if (!picked.question) return no('all_answered');
  if (!quickMatchEarned(input.swipes ?? 0, input.listings ?? 0)) return no('not_earned');
  if (input.shownThisSession) return no('session');
  const dismissed = parseTime(input.dismissedAt);
  if (dismissed !== null && now - dismissed < QUICK_MATCH_DISMISS_COOLDOWN_HOURS * 60 * 60 * 1000) return no('dismiss_cooldown');
  const answered = parseTime(input.answeredAt);
  if (answered !== null && now - answered < QUICK_MATCH_ANSWERED_COOLDOWN_HOURS * 60 * 60 * 1000) return no('answered_cooldown');
  return { show: true, reason: 'show', question: picked.question, piIntro: picked.piIntro };
}

/**
 * Database payload for one answer, written through profileService.updateProfile (the same profiles row smart-v2 scores).
 * Every value matches the live column type: smoking is BOOLEAN, cleanliness / noise_tolerance are INTEGER 1..5,
 * and all 16 new daily-habit questions store cleanly as hidden `qm:<id>:<value>` tags in profiles.dealbreakers.
 */
export function quickMatchProfileUpdate(id: QuickMatchQuestionId, value: string, currentDealbreakers?: unknown): Record<string, any> | null {
  switch (id) {
    case 'smoking': {
      if (value === 'yes') return { smoking: true, dealbreakers: withTag(currentDealbreakers, 'qm:smoking:', qmSmokingTag('yes')) };
      if (value === 'only_outside') return { smoking: false, dealbreakers: withTag(currentDealbreakers, 'qm:smoking:', qmSmokingTag('outside')) };
      if (value === 'no') return { smoking: false, dealbreakers: withTag(currentDealbreakers, 'qm:smoking:', qmSmokingTag('no')) };
      return null;
    }
    case 'pets':
      if (value === 'have_pets') return { pets: 'have_pets', has_pets: true };
      if (value === 'open_to_pets') return { pets: 'open_to_pets', has_pets: false, pets_okay: 'yes' };
      if (value === 'no_pets') return { pets: 'no_pets', has_pets: false, pets_okay: 'no' };
      return null;
    case 'sleepSchedule': {
      const map: Record<string, string> = { early_sleeper: 'early_bird', late_sleeper: 'night_owl', flexible: 'flexible', irregular: 'irregular' };
      return map[value] ? { sleep_schedule: map[value] } : null;
    }
    case 'cleanliness': {
      const map: Record<string, number> = { very_tidy: 5, moderately_tidy: 4, relaxed: 2 };
      return map[value] ? { cleanliness: map[value] } : null;
    }
    case 'quietHours': {
      const map: Record<string, number> = { strict: 1, flexible: 3, none: 5 };
      return map[value] ? { noise_tolerance: map[value] } : null;
    }
    case 'overnightStays': {
      const map: Record<string, [string, string]> = {
        no_overnight: ['prefer_no_guests', 'rarely'],
        occasionally: ['occasionally', 'occasionally'],
        fine: ['frequently', 'often'],
      };
      const m = map[value];
      return m ? { guest_policy: m[0], guests: m[1] } : null;
    }
    case 'chores':
      return ['take_turns', 'split_equally', 'hire_cleaner', 'relaxed'].includes(value)
        ? { dealbreakers: withTag(currentDealbreakers, 'qm:chores:', qmChoresTag(value)) }
        : null;
    case 'socialVibe':
      return ['private', 'friendly', 'social'].includes(value)
        ? { dealbreakers: withTag(currentDealbreakers, 'qm:social:', qmSocialTag(value)) }
        : null;
    default: {
      const allowed = EXTENDED_VALID_VALUES[id];
      if (!allowed || !allowed.includes(value)) return null;
      return { dealbreakers: withTag(currentDealbreakers, `qm:${id}:`, qmHabitTag(id, value)) };
    }
  }
}

/** Local profileData patch so the in-memory user reflects the answer right away. */
export function quickMatchLocalPreferencePatch(id: QuickMatchQuestionId, value: string): Record<string, any> {
  switch (id) {
    case 'sleepSchedule': return { sleepSchedule: value };
    case 'cleanliness': return { cleanliness: value };
    case 'quietHours': return { noiseTolerance: ({ strict: 1, flexible: 3, none: 5 } as Record<string, number>)[value] };
    case 'overnightStays': return { guestPolicy: ({ no_overnight: 'prefer_no_guests', occasionally: 'occasionally', fine: 'frequently' } as Record<string, string>)[value] };
    case 'smoking': return { smoking: value };
    case 'pets': return { pets: value };
    default: return {};
  }
}

/** Build the snapshot from the auth user, the profiles row (optional) and device-recorded answers. */
export function buildQuickMatchSnapshot(user: any, row: Record<string, any> | null | undefined, localAnswers?: Partial<Record<QuickMatchQuestionId, string>>): QuickMatchSnapshot {
  const prefs = user?.profileData?.preferences ?? {};
  const p = row ?? {};
  const rowDb = Array.isArray(p.dealbreakers) ? p.dealbreakers : null;
  const userDb = Array.isArray(user?.profileData?.dealbreakers) ? user.profileData.dealbreakers : null;
  return {
    sleepSchedule: p.sleep_schedule ?? prefs.sleepSchedule,
    cleanliness: p.cleanliness ?? prefs.cleanliness,
    noiseTolerance: p.noise_tolerance ?? prefs.noiseTolerance,
    guestPolicy: p.guest_policy ?? prefs.guestPolicy,
    guests: p.guests ?? prefs.guests,
    smoking: p.smoking ?? prefs.smoking,
    pets: p.pets ?? prefs.pets,
    hasPets: p.has_pets ?? prefs.hasPets,
    dealbreakers: rowDb ?? userDb,
    localAnswers,
  };
}

// ---- Search activity (earned triggers) ---------------------------------------------------------
const activity = { swipes: 0, listings: new Set<string>() };
const activityListeners = new Set<() => void>();
const notifyActivity = () => activityListeners.forEach((l) => { try { l(); } catch { /* ignore */ } });

export function recordQuickMatchSwipe(): void {
  activity.swipes += 1;
  notifyActivity();
}
export function recordQuickMatchListing(listingId: string | null | undefined): void {
  if (!listingId) return;
  const before = activity.listings.size;
  activity.listings.add(String(listingId));
  if (activity.listings.size !== before) notifyActivity();
}
export function getQuickMatchActivity(): { swipes: number; listings: number } {
  return { swipes: activity.swipes, listings: activity.listings.size };
}
export function subscribeQuickMatchActivity(listener: () => void): () => void {
  activityListeners.add(listener);
  return () => { activityListeners.delete(listener); };
}
export function resetQuickMatchActivityForTests(): void {
  activity.swipes = 0;
  activity.listings.clear();
}

// ---- Answer saved: screens re-rank / refetch ------------------------------------------------------
const answerListeners = new Set<() => void>();
export function notifyQuickMatchAnswerSaved(): void {
  answerListeners.forEach((l) => { try { l(); } catch { /* ignore */ } });
}
export function subscribeQuickMatchAnswerSaved(listener: () => void): () => void {
  answerListeners.add(listener);
  return () => { answerListeners.delete(listener); };
}

// ---- Cross-component coordination -------------------------------------------------------------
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
