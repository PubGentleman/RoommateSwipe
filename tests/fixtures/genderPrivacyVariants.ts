/**
 * The three Privacy gender variants, kept OUT of the app code so a build contains only the sentence it ships.
 * A variant branch changes exactly two lines in constants/genderFieldCopy.ts (GENDER_PRIVACY_VARIANT and GENDER_PRIVACY_LINE);
 * tests/genderLegalEdits.test.ts checks that those two lines match this table.
 */
const LEAD = 'Gender is optional and self-reported, and we do not verify it. It is not shown on your profile. We use it only for roommate matching, to apply a roommate gender preference that you or another person chooses. We do not use it for listings, and we do not send it to ';

export const PRIVACY_FULL = `${LEAD}analytics, advertising partners or AI services.`;
export const PRIVACY_INTERIM = `${LEAD}analytics or advertising partners.`;
export const PRIVACY_BY_VARIANT: Record<'full' | 'interim' | 'removed', string | null> = { full: PRIVACY_FULL, interim: PRIVACY_INTERIM, removed: null };
