/**
 * Switches for the phone check and the ID + selfie check. BOTH DEFAULT OFF.
 * A feature is active only when (1) its switch is on AND (2) Legal has approved its consent wording (constants/verificationConsent.ts).
 * Env: EXPO_PUBLIC_PHONE_VERIFICATION_ENABLED / EXPO_PUBLIC_SELFIE_CHECK_ENABLED ('true' / 'false' only; anything else = default).
 * The matching server switches are Edge Function secrets of the same meaning (PHONE_VERIFICATION_ENABLED, SELFIE_CHECK_ENABLED).
 * Checks never change ranking: see tests/verificationBadges.test.ts (static guard over the matching code).
 */
import { PHONE_CONSENT_STATUS, SELFIE_CONSENT_STATUS, consentIsApproved, type ConsentCopyStatus } from './verificationConsent';
import { noLicenseFlagValue } from './noLicenseFlags';

export const PHONE_VERIFICATION_SWITCH: boolean = noLicenseFlagValue(process.env.EXPO_PUBLIC_PHONE_VERIFICATION_ENABLED, false);
export const SELFIE_CHECK_SWITCH: boolean = noLicenseFlagValue(process.env.EXPO_PUBLIC_SELFIE_CHECK_ENABLED, false);

export function featureActive(sw: boolean, status: ConsentCopyStatus): boolean {
  return sw === true && consentIsApproved(status);
}
export const PHONE_VERIFICATION_ACTIVE: boolean = featureActive(PHONE_VERIFICATION_SWITCH, PHONE_CONSENT_STATUS);
export const SELFIE_CHECK_ACTIVE: boolean = featureActive(SELFIE_CHECK_SWITCH, SELFIE_CONSENT_STATUS);
