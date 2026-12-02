/**
 * Optional gender field (Legal's design rules, Dec 2 2026; AI research, not attorney-reviewed; NOT shipped until Elon says go).
 * Label "Gender (optional)", options Female / Male / Prefer not to say, no default, no inference, editable or clearable any time.
 * Stored values are the canonical ones the matching code already understands (woman / man / prefer_not_to_say); labels are display only.
 * Skipping (no value, or "Prefer not to say") never blocks sign-up or any feature and never lowers a profile-completion score. With the roommate preference ON it can
 * mean you do not appear to people who opted into a gender preference (and a preference you pick can hide people who have not shared a gender); the help texts say so.
 * [FOR COUNSEL] Female/Male-only (no nonbinary or self-describe option) is Errol's business/legal-risk choice; the two lines below need Legal's final wording.
 */
export type GenderFieldValue = 'woman' | 'man' | 'prefer_not_to_say';

export const GENDER_FIELD = {
  label: 'Gender (optional)',
  help: 'Optional. You can skip it, change it or clear it any time. If you skip it, you may not appear to people who chose a roommate gender preference.',
  options: [
    { value: 'woman', label: 'Female' },
    { value: 'man', label: 'Male' },
    { value: 'prefer_not_to_say', label: 'Prefer not to say' },
  ] as ReadonlyArray<{ value: GenderFieldValue; label: string }>,
} as const;

/** Shown next to every roommate gender preference selector (roommate matching only; there is no gender preference for listings). */
export const GENDER_PREFERENCE_HELP =
  "Optional. If you choose a preference, people who haven't shared a gender may not appear. Your gender can also decide whether people with their own preference see you. Skipping means no preference.";

/** Terms of Service line. */
export const GENDER_TERMS_LINE = 'Gender is optional and self-reported. Rhome does not verify it and does not endorse any roommate preference.';

/**
 * Privacy Policy line. Replaces the Legal-approved "...is not used to match you or filter your results" sentence, which is FALSE with the roommate preference ON.
 * Proposal for Legal: fixes/note-privacy-gender-line-flag-on.md. Every claim is backed by a test (tests/genderGuardrails.test.ts, tests/genderPrivate.test.ts).
 */
export const GENDER_PRIVACY_LINE = 'Gender is optional and self-reported, and we do not verify it. It is not shown on your profile. We use it only for roommate matching, to apply a roommate gender preference that you or another person chooses. We do not use it for listings, and we do not send it to analytics, advertising partners or AI services.';

/** Tapping the selected option again clears it (a skip). Returns the next stored value for a tap. */
export function nextGenderValue(current: string | undefined | null, tapped: GenderFieldValue): GenderFieldValue | undefined {
  return current === tapped ? undefined : tapped;
}
