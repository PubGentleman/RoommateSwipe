import React from 'react';
import { LegalDraftPage } from './_legalDraft';
import { deletionPolicyParagraph } from '../../constants/deletionCopy';
import { GENDER_PRIVACY_LINE } from '../../constants/genderFieldCopy';

/**
 * /privacy — short, honest DRAFT privacy notice (Legal, Nov 30 2026). Pending attorney review.
 * Do not add claims (certifications, response times, encryption specifics) that have not been confirmed.
 */
const SECTIONS = [
  {
    title: 'What we collect',
    body: [
      'Account details you give us: name, email, phone number (if you verify it), date of birth or age, account type (renter, host, agent, company).',
      'We collect your birthday to confirm that you are 18 or older and, if you opt in to age-range matching, to improve your matches; it also counts toward your profile-completion progress.',
      'Profile details: photos, bio, budget, move-in dates, preferred areas, lifestyle answers and roommate preferences.',
      'What you post and send: listings, messages, group activity, likes and passes, reviews and reports.',
      'Optional ID check: if you choose to verify your identity, the identity check provider processes your ID and selfie and tells us the result. Which details we keep from that check: TBD.',
      'Payments: if you buy a plan or an extra, the payment provider handles your card details. We receive the payment status, not your full card number.',
      'Usage and device information: app activity, crash and error reports, and approximate location if you allow it (used for maps and nearby listings).',
    ],
  },
  ...(GENDER_PRIVACY_LINE ? [{ title: 'Gender (optional)', body: GENDER_PRIVACY_LINE }] : []),
  {
    title: 'How we use it',
    body: 'To run Rhome: create your account, show you matches and listings, deliver messages, process payments, keep the service working, prevent abuse, and meet legal obligations. Retention periods: TBD.',
  },
  {
    title: 'Service providers (processors)',
    body: [
      'We use these providers to operate Rhome: Supabase (database, sign-in, file storage), Stripe (web payments), RevenueCat (app store subscriptions), Sentry (crash and error reports), and Google Maps (maps and places).',
      'Also referenced in the app and still to be confirmed for this notice (TBD): the AI provider for the Pi assistant, the identity check provider, and our email, SMS and push notification providers.',
    ],
  },
  {
    title: 'No sale of data',
    body: 'We do not sell your personal information. We share information with other users only as the app shows (for example your profile with people you match or message).',
  },
  {
    title: 'Your choices',
    body: `You can edit your profile in Settings and download a JSON copy of your data from Settings (Download your data). ${deletionPolicyParagraph()} Region-specific rights (for example GDPR or CCPA): TBD.`,
  },
  {
    title: 'Contact',
    body: 'Support email to be added.',
  },
];

export default function WebPrivacyPolicyScreen() {
  return (
    <LegalDraftPage
      title="Privacy Policy"
      intro="Last updated: TBD"
      sections={SECTIONS}
      otherLabel="Read the Terms of Service"
      otherRoute="WebTermsOfService"
    />
  );
}
