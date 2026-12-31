/**
 * Web parity (Dec 28 2026) for the native renter matching-question prompts:
 *  - first-session profile completion popup (screens/renter/RoommatesScreen.tsx checkFirstSessionPrompt)
 *  - action-triggered profile gate (utils/profileGate.ts getProfileGateStatus / getItemsForTier)
 * Pure helpers so the rules can be unit tested without rendering.
 */
import { getCompletionPercentage } from './profileReminderUtils';
import { getProfileGateStatus, getItemsForTier, type ProfileTier } from './profileGate';
import { resolveAppRole } from './roleAccess';

// Same keys and cooldown as native RoommatesScreen.
export const PROFILE_PROMPT_KEY = 'hasSeenProfilePrompt';
export const PROFILE_PROMPT_DISMISS_KEY = 'profile_prompt_dismissed_date';
export const PROFILE_PROMPT_COOLDOWN_DAYS = 7;

export interface FirstSessionPromptInput {
  user: any;
  seen?: string | null;
  dismissedDate?: string | null;
  now?: number;
  /** True while the quick match question pop-up is showing, so two pop-ups never stack. */
  quickMatchActive?: boolean;
}

/** Mirrors native: onboarded, completion <= 50, dismiss cooldown passed, and not already started unless never dismissed. */
export function shouldShowFirstSessionPrompt(input: FirstSessionPromptInput): boolean {
  const { user } = input;
  if (!user?.id) return false;
  if (resolveAppRole(user) !== 'renter') return false;
  if (input.quickMatchActive) return false;
  const isOnboarded = user.onboardingStep === 'complete' || !user.onboardingStep;
  if (!isOnboarded) return false;
  const completion = getCompletionPercentage(user);
  if (completion > 50) return false;

  if (input.dismissedDate) {
    const dismissed = new Date(input.dismissedDate);
    if (!isNaN(dismissed.getTime())) {
      const now = input.now ?? Date.now();
      const daysSince = (now - dismissed.getTime()) / (1000 * 60 * 60 * 24);
      if (daysSince < PROFILE_PROMPT_COOLDOWN_DAYS) return false;
    }
  }
  if (input.seen !== 'true') return true;
  return !input.dismissedDate;
}

export type GatedAction = 'swipe' | 'super_interest' | 'save_listing';

export interface GateDecision {
  blocked: boolean;
  feature: string;
  requiredTier: ProfileTier;
  currentTier: ProfileTier;
  nextItems: string[];
}

const ACTION_RULES: Record<GatedAction, { feature: string; requiredTier: ProfileTier; allowed: (s: ReturnType<typeof getProfileGateStatus>) => boolean }> = {
  // Swiping is available to every signed-in user, regardless of profile completion.
  swipe: { feature: 'Swiping', requiredTier: 'bronze', allowed: (s) => s.canSwipe },
  super_interest: { feature: 'Super messages', requiredTier: 'gold', allowed: (s) => s.canSuperLike },
  save_listing: { feature: 'Saving Listings', requiredTier: 'silver', allowed: (s) => s.canSave },
};

/**
 * Same rules as native: only signed-in renters are gated, using getProfileGateStatus.
 * Chat is intentionally not gated: native removed the chat gold gate in Wave 1 chat Tier A (CTO-63).
 */
export function evaluateProfileGate(user: any, action: GatedAction): GateDecision {
  const status = getProfileGateStatus(user ?? null);
  const rule = ACTION_RULES[action];
  const isRenter = !!user?.id && resolveAppRole(user) === 'renter';
  const blocked = isRenter && !rule.allowed(status);
  return {
    blocked,
    feature: rule.feature,
    requiredTier: rule.requiredTier,
    currentTier: status.tier,
    nextItems: blocked ? getItemsForTier(user ?? null, rule.requiredTier) : [],
  };
}
