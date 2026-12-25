/**
 * Every writer of profiles.household_gender_preference goes through this so profiles.gender_filter_opt_in always matches the person's
 * explicit choice. Dec 24 2026: the opt-in is an explicit toggle (OFF by default). Screens that show the toggle pass
 * gender_filter_opt_in explicitly, and that explicit value always wins. For writers that do not send it, a preference other than
 * 'any' opts in and 'any' opts out (R6). Roommate matching only; nothing here touches listings.
 */
export function withGenderOptIn<T extends { household_gender_preference?: string | null; gender_filter_opt_in?: boolean }>(fields: T): T & { gender_filter_opt_in?: boolean } {
  if (fields.household_gender_preference === undefined || fields.household_gender_preference === null) return fields;
  if (typeof fields.gender_filter_opt_in === 'boolean') return fields;
  const chosen = ['female_only', 'male_only', 'same_gender', 'women_and_nonbinary', 'nonbinary_only'].includes(fields.household_gender_preference);
  return { ...fields, gender_filter_opt_in: chosen };
}
