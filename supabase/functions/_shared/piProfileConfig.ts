/**
 * Shared Pi profile configuration constants.
 * Locked by Errol on Dec 29, 2026:
 *   - Effective date: 2027-01-13 00:00 America/New_York (2027-01-13T05:00:00Z).
 *   - Privacy request contact: hello@rhomeapp.io.
 * No events are collected before PI_PROFILE_EFFECTIVE_DATE, and there is no backfill.
 */
export const PI_PROFILE_EFFECTIVE_DATE = '2027-01-13T05:00:00Z';
export const PI_PROFILE_EFFECTIVE_DATE_NY = '2027-01-13';
export const PI_PROFILE_EFFECTIVE_DATE_LABEL = 'January 13, 2027';
export const PI_PROFILE_PRIVACY_CONTACT = 'hello@rhomeapp.io';
export const PI_PROFILE_SCHEMA_VERSION = 1;
export const PI_PROFILE_SUMMARY_MAX_CHARS = 700;
export const PI_PROFILE_PRIVACY_SLA_DAYS = 45;

export function isPiProfileCollectionActive(now: Date | number = Date.now()): boolean {
  const ts = typeof now === 'number' ? now : now.getTime();
  return ts >= Date.parse(PI_PROFILE_EFFECTIVE_DATE);
}
