/**
 * Optional gender field (Legal's design rules, Dec 2 2026; AI research, not attorney-reviewed; NOT shipped until Elon says go).
 * Label "Gender (optional)", options Female / Male / Prefer not to say, no default, no inference, editable or clearable any time.
 * Stored values are the canonical ones the matching code already understands (woman / man / prefer_not_to_say); labels are display only.
 * Skipping (no value, or "Prefer not to say") never blocks sign-up or any feature and never lowers a profile-completion score. With the roommate preference ON it
 * means you do not appear to people who opted into a gender preference (and a preference you pick hides people who have not shared a gender); the help texts say so.
 * Dec 24 2026 (Errol, voice call): Non-binary is added as a self-gender option and as a roommate preference. The roommate gender
 * preference is an explicit opt-in toggle, OFF by default. [FOR COUNSEL] the two lines below need Legal's final wording.
 */
export type GenderFieldValue = 'woman' | 'man' | 'nonbinary' | 'prefer_not_to_say';

/** True for a value the gender field can show as selected (includes Non-binary since Dec 24 2026). */
export function isGenderFieldValue(v: unknown): v is GenderFieldValue {
  return v === 'woman' || v === 'man' || v === 'nonbinary' || v === 'prefer_not_to_say';
}

export const GENDER_FIELD = {
  label: 'Gender (optional)',
  help: "Optional. You can skip it, change it or clear it any time. If you skip it, people who chose a roommate gender preference won't see you.",
  options: [
    { value: 'woman', label: 'Female' },
    { value: 'man', label: 'Male' },
    { value: 'nonbinary', label: 'Non-binary' },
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
export const GENDER_TERMS_HARASSMENT_LINE = 'Harassing or discriminating against someone because they are trans or Non-binary breaches these Terms.';

/**
 * Privacy Policy gender text (FULL-DISCLOSURE build, Errol via Elon, Dec 2 2026, 4:22 PM ET). It discloses that other people using the app may be able to see gender, and what gender is used for.
 * Every claim in it is checked against the deployed state in fixes/note-privacy-gender-claims-evidence.md (addendum for this variant).
 * 'removed' (GENDER_PRIVACY_LINE = null) is a last resort used only by another branch; Legal says not to ship the Privacy page without the section while the field is live.
 * [FOR COUNSEL] wording; open questions in fixes/note-privacy-gender-line-flag-on.md.
 */
export type GenderPrivacyVariant = 'full_disclosure' | 'removed';

export const GENDER_PRIVACY_VARIANT: GenderPrivacyVariant = 'full_disclosure';

/** The text the Privacy screens render (null = section removed). */
export const GENDER_PRIVACY_LINE: string | null = 'Gender is optional and self-reported, and we do not verify it. If you add it, other people using the app may be able to see it. We use it for roommate matching, including a roommate gender preference that you or someone else chooses. A roommate gender preference is off unless you turn it on. An individual host who lives in the unit, is renting a room or shared room there, and has confirmed the unit is not public housing and does not receive a government housing subsidy can turn on a setting in Settings to see and filter renters by gender, including Non-binary; this setting is off unless the host turns it on. Gender is hidden from, and cannot be used to filter renters by, hosts who do not live in the unit, brokers, agents, companies, or hosts renting out a whole unit. We do not use it for listings, and we do not send it to analytics, advertising partners or AI services.';

/** Tapping the selected option again clears it (a skip). Returns the next stored value for a tap. */
export function nextGenderValue(current: string | undefined | null, tapped: GenderFieldValue): GenderFieldValue | undefined {
  return current === tapped ? undefined : tapped;
}

/**
 * Label to SHOW another person's gender on their card/profile (Errol, Dec 7 2026, 8:16 PM ET: "They need to see the person gender").
 * Legal's labels: woman -> "Female", man -> "Male"; nonbinary -> "Non-binary" (Dec 24 2026). Blank, "Prefer not to say" and anything else -> null (show nothing).
 * Only for display. Never pass the result (or the raw value) into an AI payload.
 */
export function genderDisplayLabel(value: unknown): 'Female' | 'Male' | 'Non-binary' | null {
  const v = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (v === 'woman' || v === 'female') return 'Female';
  if (v === 'man' || v === 'male') return 'Male';
  if (v === 'nonbinary' || v === 'non_binary' || v === 'non binary' || v === 'non-binary' || v === 'enby' || v === 'other') return 'Non-binary';
  return null;
}
