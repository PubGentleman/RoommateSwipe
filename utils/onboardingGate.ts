/**
 * Who must finish onboarding before using the app. Pure functions (unit tested in tests/onboardingGate.test.ts).
 *
 * Questionnaire rule: a RENTER is sent to the profile questionnaire only while users.onboarding_step is 'profile'.
 * Anyone already at 'complete' is never sent back (live data Dec 2 2026: 281 renters are 'complete', 67 are 'profile' and have
 * no profile row; hosts are handled by their own onboarding branch). The old client code marked every renter 'complete' on first
 * load, which is why nobody saw the questionnaire.
 *
 * Birthday rule: a user who signed in with Google / Apple / Facebook and has no birthday must enter one (18+) before using the app.
 * E-mail sign-ups already give a birthday (web form) or enter it in the questionnaire.
 */
export interface GateUser {
  role?: string | null;
  hostType?: string | null;
  onboardingStep?: string | null;
  birthday?: string | null;
  authProvider?: string | null;
}

export const SOCIAL_PROVIDERS = ['google', 'apple', 'facebook'] as const;
export const isSocialProvider = (provider?: string | null): boolean =>
  !!provider && (SOCIAL_PROVIDERS as readonly string[]).includes(provider.toLowerCase());

export function needsProfileQuestionnaire(user: GateUser | null | undefined): boolean {
  return !!user && user.role === 'renter' && user.onboardingStep === 'profile';
}

/** Step to store when the questionnaire is saved during onboarding. Renters are free (no plan screen). */
export function nextStepAfterProfile(user: GateUser | null | undefined): 'plan' | 'hostType' | 'complete' {
  if (user?.role === 'host') return user.hostType ? 'plan' : 'hostType';
  return 'complete';
}

export function needsBirthday(user: GateUser | null | undefined): boolean {
  if (!user || user.role === 'admin' || user.role === 'support') return false;
  return !String(user.birthday || '').trim() && isSocialProvider(user.authProvider);
}

/** Minimum the web questionnaire needs before it may finish onboarding (native has its own step validation). */
export function webOnboardingProblem(f: { fullName: string; birthday: string; gender: string; bio: string }): string | null {
  if (!f.fullName.trim()) return 'Enter your name';
  if (!f.birthday.trim()) return 'Enter your date of birth';
  if (!f.gender.trim()) return 'Choose how you describe yourself';
  if (f.bio.trim().length < 20) return 'Write at least 20 characters about yourself';
  return null;
}
