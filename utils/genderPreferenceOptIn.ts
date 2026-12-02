/**
 * Picking a roommate gender preference in any settings screen IS the opt-in (R6). Every writer of profiles.household_gender_preference
 * goes through this so profiles.gender_filter_opt_in always matches the person's explicit choice: a preference other than 'any' opts in,
 * 'any' opts out. Roommate matching only; nothing here touches listings.
 */
export function withGenderOptIn<T extends { household_gender_preference?: string | null; gender_filter_opt_in?: boolean }>(fields: T): T & { gender_filter_opt_in?: boolean } {
  if (fields.household_gender_preference === undefined || fields.household_gender_preference === null) return fields;
  if (typeof fields.gender_filter_opt_in === 'boolean') return fields;
  const chosen = ['female_only', 'male_only', 'same_gender', 'women_and_nonbinary'].includes(fields.household_gender_preference);
  return { ...fields, gender_filter_opt_in: chosen };
}
