import React from 'react';
import { LegalDraftPage, LEGAL_LAST_UPDATED } from './_legalDraft';
import { deletionPolicyParagraph } from '../../constants/deletionCopy';
import { GENDER_PRIVACY_LINE } from '../../constants/genderFieldCopy';

/**
 * /privacy — privacy notice for Always Rhome Inc. Copy updated for Errol's review (Dec 24 2026).
 * Do not add claims (certifications, response times, encryption specifics, retention periods) that have not been confirmed.
 */
const SECTIONS = [
  {
    title: 'Who we are',
    body: 'Rhome is operated by Always Rhome Inc., a New York corporation. You can reach us at hello@rhomeapp.io or support@rhomeapp.io.',
  },
  {
    title: 'Who can use Rhome',
    body: 'Rhome is for adults 18 or older. The current beta is invite-only and limited to New York City.',
  },
  {
    title: 'What we collect',
    body: [
      'Account details you give us: name, email, phone number (if you verify it), date of birth or age, account type (renter, host, agent, company). If you sign in with Google, Apple or Facebook, we receive the basic account details that provider shares with us, such as your name and email.',
      'We collect your birthday to confirm that you are 18 or older and, if you opt in to age-range matching, to improve your matches; it also counts toward your profile-completion progress.',
      'Profile details: photos, bio, budget, move-in dates, preferred areas, lifestyle answers and roommate preferences.',
      'What you post and send: listings, messages, group activity, likes and passes, reviews and reports.',
      'Optional ID check: if you choose to verify your identity, the identity check provider processes your ID and, if you choose the selfie check, your selfie, and tells us the result. We store the verification status.',
      'Payments: if you buy a plan or an extra, the payment provider handles your card details. We receive the payment status, not your full card number. Paid plans and boosts are turned off during the free beta.',
      'Usage and device information: app activity, crash and error reports, and approximate location if you allow it (used for maps and nearby listings).',
    ],
  },
  ...(GENDER_PRIVACY_LINE ? [{ title: 'Gender (optional)', body: GENDER_PRIVACY_LINE }] : []),
  {
    title: 'How we use it',
    body: 'To run Rhome: create your account, show you matches and listings, deliver messages, process payments when paid features are on, keep the service working, prevent abuse, and meet legal obligations.',
  },
  {
    title: 'Service providers',
    body: [
      'We use these providers to operate Rhome: Supabase (database, sign-in and file storage), Cloudflare (website hosting and bot protection on our forms), Anthropic (the AI models behind the Pi assistant and other AI features), Resend (email such as invites and contact-form messages), Sentry (crash and error reports), Google Maps (maps and places), Walk Score (walkability and transit information), Stripe (web payments and the optional ID check), and RevenueCat and Apple (in-app subscriptions on iOS).',
      'Depending on the feature you use, we may also use Expo push notifications (delivered through Apple or Google), Twilio (text messages, such as a download link you ask us to text you), Plaid (an optional ID check), Instagram (only if you choose to connect your Instagram account), and Google, Apple or Facebook (only if you choose to sign in with them).',
    ],
  },
  {
    title: 'No sale of data',
    body: 'We do not sell your personal information. We share information with other users only as the app shows (for example your profile with people you match or message).',
  },
  {
    title: 'Your choices',
    body: [
      `You can edit your profile in Settings and download a JSON copy of your data from Settings (Download your data). ${deletionPolicyParagraph()}`,
      'You can also ask us to delete your account or send you a copy of your data by emailing support@rhomeapp.io. Our data deletion instructions are at rhomeapp.io/data-deletion.',
    ],
  },
  {
    title: 'Contact',
    body: 'Always Rhome Inc. — hello@rhomeapp.io or support@rhomeapp.io.',
  },
];

export default function WebPrivacyPolicyScreen() {
  return (
    <LegalDraftPage
      title="Privacy Policy"
      intro={LEGAL_LAST_UPDATED}
      sections={SECTIONS}
      otherLabel="Read the Terms of Service"
      otherRoute="WebTermsOfService"
      extraLinks={[{ label: 'Data deletion instructions', route: 'WebDataDeletion' }]}
    />
  );
}
