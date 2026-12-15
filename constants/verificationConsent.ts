/**
 * Consent wording for the phone check and the ID + selfie check.
 * STATUS: PENDING LEGAL REVIEW (AI research draft, not attorney-reviewed). Nothing here may reach users until Legal approves it
 * and CONSENT_COPY_STATUS is changed to 'approved' in the same commit (constants/verificationFlags.ts refuses to turn the features on otherwise).
 * Versions live in supabase/functions/_shared/verificationConsentVersions.ts: change the wording => bump the version => users are asked again.
 */
export { PHONE_CONSENT_VERSION, SELFIE_CONSENT_VERSION, CONSENT_VERSION_FOR } from '../supabase/functions/_shared/verificationConsentVersions.ts';
export type { VerificationConsentKind } from '../supabase/functions/_shared/verificationConsentVersions.ts';

export type ConsentCopyStatus = 'pending_legal_review' | 'approved';
export const PHONE_CONSENT_STATUS: ConsentCopyStatus = 'pending_legal_review';
export const SELFIE_CONSENT_STATUS: ConsentCopyStatus = 'pending_legal_review';

export type ConsentCopy = { title: string; bullets: readonly string[]; checkbox: string; agree: string; decline: string };

export const PHONE_CONSENT_COPY: ConsentCopy = {
  title: 'Verify your phone number',
  bullets: [
    'We will text a one-time code to the number you enter. Message and data rates may apply.',
    'We keep only a scrambled (hashed) version of your number and its last 4 digits, so we can show that it is verified. Other people never see your number. They only see a "Phone verified" badge.',
    'One account can use a phone number at a time. You can remove this check at any time.',
    'This check does not change who is shown to you or how you are ranked.',
  ],
  checkbox: 'I agree to receive a one-time text message to verify my number.',
  agree: 'Agree and send code',
  decline: 'Not now',
};

export const SELFIE_CONSENT_COPY: ConsentCopy = {
  title: 'ID and selfie check',
  bullets: [
    'To check that you are the person on your ID, our verification partner, Stripe, will ask you to photograph your ID and take a selfie. Stripe compares your face with the photo on your ID. This uses the shape of your face, which is biometric information.',
    'Rhome does not receive or keep your ID photos, your selfie or any face data. We receive only the result (verified or not) and keep it on your account.',
    'As soon as the check finishes, we ask Stripe to delete the photos and the details read from your ID. How Stripe handles data is described in Stripe\'s own privacy policy.',
    'This check is optional. You can use Rhome without it. It does not change who is shown to you or how you are ranked, and we never sell or share this information.',
    'The badge stays on your account until you remove it or delete your account.',
    'This is an identity check only. It is not a background check.',
  ],
  checkbox: 'I agree to the ID and selfie check described above.',
  agree: 'Agree and continue',
  decline: 'No thanks',
};

/** Shown on the consent block whenever the wording is not yet approved, so a draft can never be mistaken for final text. */
export const PENDING_LEGAL_BANNER = 'Draft wording: pending Legal review. Not for release.';
export const consentIsApproved = (s: ConsentCopyStatus): boolean => s === 'approved';
