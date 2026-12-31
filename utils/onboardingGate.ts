/**
 * Who must finish onboarding before using the app. Pure functions (unit tested in tests/onboardingGate.test.ts).
 *
 * Questionnaire rule: a RENTER is sent to the profile questionnaire only while users.onboarding_step is 'profile'.
 * Anyone already at 'complete' is never sent back (live data Dec 2 2026: 281 renters are 'complete', 67 are 'profile' and have
 * no profile row; hosts are handled by their own onboarding branch). The old client code marked every renter 'complete' on first
 * load, which is why nobody saw the questionnaire.
 *
 * Birthday rule: EVERY signed-in account with no birthday (e-mail or social, renter or host) gets a one-time, non-destructive
 * confirmation step before using the app. Admin and support are exempt. Under 18 only ever ends in the restricted state
 * (account_restricted, reason under_18); nothing is deleted or wiped.
 */
export interface GateUser {
  role?: string | null;
  hostType?: string | null;
  onboardingStep?: string | null;
  birthday?: string | null;
  restrictedReason?: string | null;
  accountRestricted?: boolean | null;
}

export function needsProfileQuestionnaire(user: GateUser | null | undefined): boolean {
  return !!user && user.role === 'renter' && user.onboardingStep === 'profile';
}

/** Step to store when the questionnaire is saved during onboarding. Renters are free (no plan screen). */
export function nextStepAfterProfile(user: GateUser | null | undefined): 'plan' | 'hostType' | 'complete' {
  if (user?.role === 'host') return user.hostType ? 'plan' : 'hostType';
  return 'complete';
}

/** True when the user must confirm a birthday. A user already flagged under_18 stays gated (the gate then shows the paused screen). */
export function needsBirthday(user: GateUser | null | undefined): boolean {
  if (!user || user.role === 'admin' || user.role === 'support') return false;
  return !String(user.birthday || '').trim();
}

export const isUnderAgeRestricted = (user: GateUser | null | undefined): boolean => user?.restrictedReason === 'under_18';

/**
 * True when the SERVER says this account is paused: users.account_restricted (any reason) or restricted_reason 'under_18'.
 * Read from the caller's OWN row (get_my_user, SECURITY DEFINER, unaffected by draft 17's row hiding) on every load/reload, so it
 * does not depend on any in-session state and uses no probe-able helper (is_restricted(other_id) is never called from the client).
 * Staff (admin/support) are never paused, same as draft 17.
 */
export function isAccountPaused(user: GateUser | null | undefined): boolean {
  if (!user || user.role === 'admin' || user.role === 'support') return false;
  return user.accountRestricted === true || isUnderAgeRestricted(user);
}

/** Minimum the web questionnaire needs before it may finish onboarding (native has its own step validation). */
export function webOnboardingProblem(f: { fullName: string; birthday: string; gender?: string; bio: string }): string | null {
  if (!f.fullName.trim()) return 'Enter your name';
  if (!f.birthday.trim()) return 'Enter your date of birth';
  // Gender is optional (constants/genderFieldCopy.ts): skipping never blocks onboarding.
  // Bio is optional everywhere (Designer ruling, Dec 31 2026). A bio of 20+ characters still counts toward profile completion.
  return null;
}
