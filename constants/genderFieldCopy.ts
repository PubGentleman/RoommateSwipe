/**
 * Optional gender field (Legal's design rules, Dec 2 2026; AI research, not attorney-reviewed; NOT shipped until Elon says go).
 * Label "Gender (optional)", options Female / Male / Prefer not to say, no default, no inference, editable or clearable any time.
 * Stored values are the canonical ones the matching code already understands (woman / man / prefer_not_to_say); labels are display only.
 * Skipping (no value, or "Prefer not to say") never blocks sign-up or any feature and never lowers a profile-completion score. With the roommate preference ON it
 * means you do not appear to people who opted into a gender preference (and a preference you pick hides people who have not shared a gender); the help texts say so.
 * [FOR COUNSEL] Female/Male-only (no nonbinary or self-describe option) is Errol's business/legal-risk choice; the two lines below need Legal's final wording.
 */
export type GenderFieldValue = 'woman' | 'man' | 'prefer_not_to_say';

export const GENDER_FIELD = {
  label: 'Gender (optional)',
  help: "Optional. You can skip it, change it or clear it any time. If you skip it, people who chose a roommate gender preference won't see you.",
  options: [
    { value: 'woman', label: 'Female' },
    { value: 'man', label: 'Male' },
    { value: 'prefer_not_to_say', label: 'Prefer not to say' },
  ] as ReadonlyArray<{ value: GenderFieldValue; label: string }>,
} as const;

/** Shown next to every roommate gender preference selector (roommate matching only; there is no gender preference for listings). */
export const GENDER_PREFERENCE_HELP =
  "Optional. If you choose a preference, you won't see people who haven't shared a gender, and they won't see you. Your gender also decides whether people with their own preference can see you. Skipping means no preference.";

/** One-time explainer shown the first time someone turns a roommate gender preference on. The preference is not saved until they confirm. */
export const GENDER_PREFERENCE_CONFIRM = {
  title: 'Turn on a roommate gender preference?',
  message: GENDER_PREFERENCE_HELP,
  confirmText: 'Confirm',
  cancelText: 'Cancel',
} as const;

/** Terms of Service line. */
export const GENDER_TERMS_LINE = 'Gender is optional and self-reported. Rhome does not verify it. Roommate gender preferences are chosen by users for sharing a home, and Rhome does not endorse or encourage them. We may change or remove this setting at any time.';

/** Terms of Service line on harassment (plain, matches the existing Terms bullets). */
export const GENDER_TERMS_HARASSMENT_LINE = 'Harassing or discriminating against someone because they are trans or nonbinary breaches these Terms.';

/**
 * Privacy Policy gender text comes in three buildable variants; the build ships exactly one (GENDER_PRIVACY_VARIANT):
 *  - 'full'    : Legal's sentence including the AI clause. Ship only once no AI payload carries gender or the preference (see fixes/note-privacy-gender-claims-evidence.md).
 *  - 'interim' : the same sentence without the AI clause. Ship only if every claim in it is true on deploy day.
 *  - 'removed' : the section is dropped. LAST RESORT only: Legal says not to ship the Privacy page without it while the field/preference is live.
 * The earlier sentence that said gender plays no part in matching is false with the preference on and exists in no variant.
 * [FOR COUNSEL] wording; open questions in fixes/note-privacy-gender-line-flag-on.md.
 */
export type GenderPrivacyVariant = 'full' | 'interim' | 'removed';

const GENDER_PRIVACY_LEAD = 'Gender is optional and self-reported, and we do not verify it. It is not shown on your profile. We use it only for roommate matching, to apply a roommate gender preference that you or another person chooses. We do not use it for listings, and we do not send it to ';

export const GENDER_PRIVACY_LINE_FULL = `${GENDER_PRIVACY_LEAD}analytics, advertising partners or AI services.`;
export const GENDER_PRIVACY_LINE_INTERIM = `${GENDER_PRIVACY_LEAD}analytics or advertising partners.`;

/** The variant this build ships. Change this one value (one-line diff per variant branch). */
export const GENDER_PRIVACY_VARIANT: GenderPrivacyVariant = 'full';

/** The text for a variant, or null when the section is removed. */
export function genderPrivacyLineFor(variant: GenderPrivacyVariant): string | null {
  if (variant === 'removed') return null;
  return variant === 'interim' ? GENDER_PRIVACY_LINE_INTERIM : GENDER_PRIVACY_LINE_FULL;
}

/** The text the Privacy screens render (null = section removed). */
export const GENDER_PRIVACY_LINE: string | null = genderPrivacyLineFor(GENDER_PRIVACY_VARIANT);

/** Tapping the selected option again clears it (a skip). Returns the next stored value for a tap. */
export function nextGenderValue(current: string | undefined | null, tapped: GenderFieldValue): GenderFieldValue | undefined {
  return current === tapped ? undefined : tapped;
}
