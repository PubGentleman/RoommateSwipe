export const ONBOARDING_STEPS = ['profile', 'plan', 'complete'] as const;
export type PersistedOnboardingStep = typeof ONBOARDING_STEPS[number];

export function isPersistedOnboardingStep(value: unknown): value is PersistedOnboardingStep {
  return typeof value === 'string' && (ONBOARDING_STEPS as readonly string[]).includes(value);
}

/** Host-type selection is a client screen; production stores that stage as 'plan'. */
export function toPersistedOnboardingStep(value: unknown): PersistedOnboardingStep | null {
  if (value === 'hostType') return 'plan';
  return isPersistedOnboardingStep(value) ? value : null;
}

export function requirePersistedOnboardingStep(value: unknown): PersistedOnboardingStep {
  const step = toPersistedOnboardingStep(value);
  if (step === null) throw new Error('Invalid onboarding step.');
  return step;
}
