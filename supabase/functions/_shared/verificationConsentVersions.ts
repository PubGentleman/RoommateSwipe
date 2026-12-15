/**
 * Wording versions for the two consent screens. The server records WHICH version a user accepted
 * (private.verification_consents) and refuses to start a check unless the current version was accepted.
 * Shared by the app (constants/verificationConsent.ts) and the Edge Functions so they can never disagree.
 * Bump the version whenever the wording changes (users are asked again). Wording status: PENDING LEGAL REVIEW.
 */
export const PHONE_CONSENT_VERSION = 'phone-sms-2026-12-draft1';
export const SELFIE_CONSENT_VERSION = 'selfie-biometric-2026-12-draft1';
export type VerificationConsentKind = 'phone_sms' | 'selfie_biometric';
export const CONSENT_VERSION_FOR: Record<VerificationConsentKind, string> = {
  phone_sms: PHONE_CONSENT_VERSION,
  selfie_biometric: SELFIE_CONSENT_VERSION,
};
