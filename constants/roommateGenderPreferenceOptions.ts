/**
 * Roommate gender preference choices (roommate matching only; Dec 24 2026 adds Non-binary).
 * The preference only applies when the person turns the opt-in toggle ON (profiles.gender_filter_opt_in), which is OFF by default.
 */
export type RoommateGenderPreference = 'any' | 'female_only' | 'male_only' | 'nonbinary_only' | 'same_gender' | 'women_and_nonbinary';

export const ROOMMATE_GENDER_PREFERENCE_OPTIONS: ReadonlyArray<{ value: RoommateGenderPreference; label: string }> = [
  { value: 'any', label: 'No preference' },
  { value: 'female_only', label: 'Female' },
  { value: 'male_only', label: 'Male' },
  { value: 'nonbinary_only', label: 'Non-binary' },
  { value: 'same_gender', label: 'Same gender as me' },
];

/** Preferences that count as an explicit choice (anything else is treated as 'any'). */
export const EXPLICIT_GENDER_PREFERENCES: readonly string[] = ['female_only', 'male_only', 'nonbinary_only', 'same_gender', 'women_and_nonbinary'];
