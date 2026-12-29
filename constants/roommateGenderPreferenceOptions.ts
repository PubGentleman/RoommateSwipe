/**
 * Roommate gender preference choices (roommate matching + live-in shared homes only; updated Dec 29 2026).
 */
export type RoommateGenderPreference =
  | 'any'
  | 'female_only'
  | 'male_only'
  | 'nonbinary_only'
  | 'same_gender'
  | 'women_and_nonbinary'
  | 'men_and_nonbinary'
  | 'women_and_men';

export const ROOMMATE_GENDER_PREFERENCE_OPTIONS: ReadonlyArray<{ value: RoommateGenderPreference; label: string }> = [
  { value: 'any', label: 'Open to anyone' },
  { value: 'female_only', label: 'Women' },
  { value: 'male_only', label: 'Men' },
  { value: 'nonbinary_only', label: 'Nonbinary people' },
];

/** Preferences that count as an explicit choice (anything else is treated as 'any'). */
export const EXPLICIT_GENDER_PREFERENCES: readonly string[] = [
  'female_only',
  'male_only',
  'nonbinary_only',
  'same_gender',
  'women_and_nonbinary',
  'men_and_nonbinary',
  'women_and_men',
];
