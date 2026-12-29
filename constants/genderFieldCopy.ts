/**
 * Optional gender field & Legal copy (updated Dec 29, 2026 per Legal's shared-living gender preference spec).
 * Label "Gender (optional)", options Female / Male / Nonbinary (flag-gated, shipping ON) / Prefer not to say.
 * Kept strictly separate from "Open to anyone" (which is only a preference choice, never a self-gender option).
 */
import { RENTER_GENDER_PREF_HELPER } from './sharedLivingGenderPref';

export type GenderFieldValue = 'woman' | 'man' | 'nonbinary' | 'prefer_not_to_say';

/** True for a value the gender field can show as selected. */
export function isGenderFieldValue(v: unknown): v is GenderFieldValue {
  return v === 'woman' || v === 'man' || v === 'nonbinary' || v === 'prefer_not_to_say';
}

export const GENDER_FIELD = {
  label: 'Gender (optional)',
  help: "Optional. You can skip it, change it or clear it any time. If you add it, other renters and hosts renting a room in a home they live in can see it. If you skip it, people who chose a roommate gender preference won't see you.",
  options: [
    { value: 'woman', label: 'Female' },
    { value: 'man', label: 'Male' },
    { value: 'nonbinary', label: 'Nonbinary' },
    { value: 'prefer_not_to_say', label: 'Prefer not to say' },
  ] as ReadonlyArray<{ value: GenderFieldValue; label: string }>,
} as const;

/** Return self-gender options gated by gender_nonbinary_enabled. */
export function getGenderFieldOptions(nonbinaryEnabled: boolean): ReadonlyArray<{ value: GenderFieldValue; label: string }> {
  return nonbinaryEnabled
    ? GENDER_FIELD.options
    : GENDER_FIELD.options.filter((o) => o.value !== 'nonbinary');
}

/** Shown next to every roommate gender preference selector (Legal verbatim, Dec 29 2026). */
export const GENDER_PREFERENCE_HELP = RENTER_GENDER_PREF_HELPER;

/** One-time explainer shown the first time someone turns a shared-living gender preference on. The preference is not saved until they confirm. */
export const GENDER_PREFERENCE_CONFIRM = {
  title: 'Turn on a roommate gender preference?',
  message: RENTER_GENDER_PREF_HELPER,
  confirmText: 'Confirm',
  cancelText: 'Cancel',
} as const;

/** Terms of Service line (Legal verbatim, Dec 29 2026). */
export const GENDER_TERMS_LINE =
  "Gender preferences are allowed only for roommates and for rooms in a home the host lives in and shares. They're chosen by users, and Rhome does not endorse or encourage them. Hosts who don't live in the home can't use them.";

/** Terms of Service line on harassment (kept per Legal, Dec 29 2026). */
export const GENDER_TERMS_HARASSMENT_LINE =
  'Harassing or discriminating against someone because they are trans or Non-binary breaches these Terms.';

export type GenderPrivacyVariant = 'full_disclosure' | 'removed';

export const GENDER_PRIVACY_VARIANT: GenderPrivacyVariant = 'full_disclosure';

/** Privacy Policy gender text (HARD STOP — Legal verbatim replacement, Dec 29 2026). */
export const GENDER_PRIVACY_LINE: string | null =
  'Gender is optional and self-reported, and we do not verify it. If you add it, other people using the app may be able to see it. We use it for roommate matching, including roommate gender preferences, and for rooms in a home where the host lives and chooses a shared home preference. We do not use it for any other listings, and we do not send it to analytics, advertising partners or AI services.';

/** Tapping the selected option again clears it (a skip). Returns the next stored value for a tap. */
export function nextGenderValue(current: string | undefined | null, tapped: GenderFieldValue): GenderFieldValue | undefined {
  return current === tapped ? undefined : tapped;
}

/**
 * Label to SHOW another person's gender on their card/profile.
 * woman -> "Female", man -> "Male", nonbinary -> "Nonbinary". Blank / Prefer not to say -> null.
 * Only for display on roommate surfaces. Never pass into an AI payload.
 */
export function genderDisplayLabel(value: unknown): 'Female' | 'Male' | 'Nonbinary' | null {
  const v = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (v === 'woman' || v === 'female') return 'Female';
  if (v === 'man' || v === 'male') return 'Male';
  if (v === 'nonbinary' || v === 'non_binary' || v === 'non binary' || v === 'non-binary' || v === 'enby' || v === 'other') return 'Nonbinary';
  return null;
}
