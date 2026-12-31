export type SettingsSectionKey = 'account' | 'notifications' | 'privacy' | 'plan' | 'support';

export const VALID_SETTINGS_SECTIONS: SettingsSectionKey[] = ['account', 'notifications', 'privacy', 'plan', 'support'];

export function parseSettingsSection(searchOrParam?: string | null): SettingsSectionKey | null {
  if (!searchOrParam) return null;
  let val = searchOrParam.trim().toLowerCase();
  if (val.includes('?') || val.includes('section=')) {
    const q = val.startsWith('?') ? val.slice(1) : val;
    val = (new URLSearchParams(q).get('section') || '').trim().toLowerCase();
  }
  return (VALID_SETTINGS_SECTIONS as string[]).includes(val) ? (val as SettingsSectionKey) : null;
}

export const ALLOWED_ONBOARDING_STEPS = ['profile', 'plan', 'complete'] as const;
export type AllowedOnboardingStep = (typeof ALLOWED_ONBOARDING_STEPS)[number];

/** True when a profile row already carries enough renter preferences to browse Places directly. */
export function hasRenterQuickProfile(profile: any): boolean {
  if (!profile) return false;
  const hasBudget = (typeof profile.budget_max === 'number' && profile.budget_max > 0)
    || (typeof profile.budget_min === 'number' && profile.budget_min > 0);
  const hasAreas = Array.isArray(profile.preferred_neighborhoods) && profile.preferred_neighborhoods.length > 0;
  const hasMoveIn = typeof profile.move_in_date === 'string' && profile.move_in_date.trim().length > 0;
  return hasBudget && (hasAreas || hasMoveIn);
}
