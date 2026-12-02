/**
 * Optional gender field (Legal's design rules, Dec 2 2026; AI research, not attorney-reviewed; NOT shipped until Elon says go).
 * Label "Gender (optional)", options Female / Male / Prefer not to say, no default, no inference, editable or clearable any time.
 * Stored values are the canonical ones the matching code already understands (woman / man / prefer_not_to_say); labels are display only.
 * Skipping (no value, or "Prefer not to say") never blocks sign-up, matching or any feature and never lowers a profile-completion score.
 * [FOR COUNSEL] Female/Male-only (no nonbinary or self-describe option) is Errol's business/legal-risk choice; the two lines below need Legal's final wording.
 */
export type GenderFieldValue = 'woman' | 'man' | 'prefer_not_to_say';

export const GENDER_FIELD = {
  label: 'Gender (optional)',
  help: 'Optional. You can skip it, change it or clear it any time. Skipping never changes your matches or what you can do in the app.',
  options: [
    { value: 'woman', label: 'Female' },
    { value: 'man', label: 'Male' },
    { value: 'prefer_not_to_say', label: 'Prefer not to say' },
  ] as ReadonlyArray<{ value: GenderFieldValue; label: string }>,
} as const;

/** Terms of Service line. */
export const GENDER_TERMS_LINE = 'Gender is optional and self-reported. Rhome does not verify it and does not endorse any roommate preference.';

/** Privacy Policy line. */
export const GENDER_PRIVACY_LINE = 'Gender is optional and self-reported, and we do not verify it. It is not shown on your profile, and we use it only for a matching setting you choose yourself. We do not send it to analytics, advertising partners or AI services.';

/** Tapping the selected option again clears it (a skip). Returns the next stored value for a tap. */
export function nextGenderValue(current: string | undefined | null, tapped: GenderFieldValue): GenderFieldValue | undefined {
  return current === tapped ? undefined : tapped;
}
