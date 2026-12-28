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
  | 'smoking'
  | 'pets'
  | 'sleepSchedule'
  | 'cleanliness'
  | 'quietHours'
  | 'overnightStays'
  | 'chores'
  | 'socialVibe';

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

/**
 * Errol's locked order (Dec 28 2026), highest matching impact first:
 * Round 1 dealbreakers (smoking, pets), Round 2 daily rhythm (sleep, cleanliness),
 * Round 3 home vibe (quiet hours / noise, overnight guests), Round 4 shared living (chores, social vibe).
 */
export const QUICK_MATCH_QUESTIONS: QuickMatchQuestion[] = [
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
    id: 'quietHours',
    prompt: 'How quiet should your home be?',
    icon: 'moon',
    options: [
      { value: 'strict', label: 'Library quiet, quiet hours at night', icon: 'moon' },
      { value: 'flexible', label: 'Some music / TV is fine', icon: 'headphones' },
      { value: 'none', label: 'Lively is fine', icon: 'volume-2' },
    ],
  },
  {
    id: 'overnightStays',
    prompt: 'How do you feel about overnight guests or partner stays?',
    icon: 'users',
    options: [
      { value: 'no_overnight', label: 'Prefer no overnight guests', icon: 'slash' },
      { value: 'occasionally', label: 'Occasionally is fine', icon: 'calendar' },
      { value: 'fine', label: 'Totally fine', icon: 'thumbs-up' },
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
    id: 'socialVibe',
    prompt: 'What kind of roommate vibe do you want?',
    icon: 'users',
    options: [
      { value: 'private', label: 'Private, keep to ourselves', icon: 'user' },
      { value: 'friendly', label: 'Friendly but independent', icon: 'smile' },
      { value: 'social', label: 'Social, hang out together', icon: 'users' },
    ],
  },
];

export const QUICK_MATCH_TOTAL = QUICK_MATCH_QUESTIONS.length;

/** 1-based position of a question in the locked order (for "Tune your matches · X of 8"). */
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
 * Live `profiles` (checked read-only Dec 28 2026): smoking is BOOLEAN, there is no lifestyle JSONB, and the old
 * personality_answers / roommate_relationship columns were dropped. Answers that have no column of their own
 * (smoking "only outside" vs "no", chore style, social vibe) are kept as private `qm:` tags inside the existing
 * profiles.dealbreakers text[] column, which smart-v2 selects and reads (see _shared/matching/profile.ts).
 * Unknown tags are ignored by canonicalDealbreakers, so they never act as hard dealbreakers.
 */
export const QM_TAG_PREFIX = 'qm:';
export const qmSmokingTag = (v: 'no' | 'outside' | 'yes') => `qm:smoking:${v}`;
export const qmChoresTag = (v: string) => `qm:chores:${v}`;
export const qmSocialTag = (v: string) => `qm:social:${v}`;

export const isQuickMatchTag = (d: unknown): boolean => typeof d === 'string' && d.startsWith(QM_TAG_PREFIX);

/** Keep the private qm: tags when another screen rewrites the dealbreakers list. */
export function preserveQuickMatchTags(existing: unknown, next: unknown): string[] {
  const keep = Array.isArray(existing) ? existing.filter(isQuickMatchTag) as string[] : [];
  const base = Array.isArray(next) ? next.filter((d) => typeof d === 'string' && !isQuickMatchTag(d)) as string[] : [];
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

function withTag(current: unknown, prefix: string, tag: string | null): string[] {
  const cur = Array.isArray(current) ? current.filter((d): d is string => typeof d === 'string') : [];
  const rest = cur.filter((d) => !d.startsWith(prefix));
  return tag ? [...rest, tag] : rest;
}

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
    default: return false;
  }
}

/** Unanswered questions, in the locked order above. */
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
  /** Earned search activity this session. */
  swipes?: number;
  listings?: number;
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

export function evaluateQuickMatchTrigger(input: QuickMatchTriggerInput): { show: boolean; reason: QuickMatchTriggerReason; question: QuickMatchQuestion | null } {
  const { user, snapshot } = input;
  const now = input.now ?? Date.now();
  const no = (reason: QuickMatchTriggerReason) => ({ show: false, reason, question: null });
  if (!user?.id) return no('signed_out');
  if (!isQuickMatchRenter(user)) return no('not_renter');
  if (!isOnboardedForPrompts(user)) return no('onboarding');
  const question = getNextQuickMatchQuestion(snapshot);
  if (!question) return no('all_answered');
  if (!quickMatchEarned(input.swipes ?? 0, input.listings ?? 0)) return no('not_earned');
  if (input.shownThisSession) return no('session');
  const dismissed = parseTime(input.dismissedAt);
  if (dismissed !== null && now - dismissed < QUICK_MATCH_DISMISS_COOLDOWN_HOURS * 60 * 60 * 1000) return no('dismiss_cooldown');
  const answered = parseTime(input.answeredAt);
  if (answered !== null && now - answered < QUICK_MATCH_ANSWERED_COOLDOWN_HOURS * 60 * 60 * 1000) return no('answered_cooldown');
  return { show: true, reason: 'show', question };
}

/**
 * Database payload for one answer, written through profileService.updateProfile (the same profiles row smart-v2 scores).
 * Every value matches the live column type: smoking is BOOLEAN, cleanliness / noise_tolerance are INTEGER 1..5.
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
    default:
      return null;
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
// Counted in memory per app session: swipes on Roommates, distinct listings viewed or saved on Places.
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
