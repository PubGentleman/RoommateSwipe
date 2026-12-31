import React from 'react';
import { LegalDraftPage, LEGAL_LAST_UPDATED } from './_legalDraft';
import { PiUpcomingPrivacySection } from '../../components/legal/PiUpcomingLegalSection';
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
      'Account details you give us: name, email, phone number (if you verify it), date of birth or age, account type (renter or host). If you sign in with Google, Apple or Facebook, we receive the basic account details that provider shares with us, such as your name and email.',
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
      'We use these providers to operate Rhome: Supabase (database, sign-in and file storage), Cloudflare (website hosting and bot protection on our forms), xAI (Grok, the AI models behind the Pi assistant and other AI features; Zero Data Retention is enabled with store: false, data is not used to train models, and gender, age, birthday, occupation, what you do, and zodiac sign are never sent to AI), Resend (email such as invites and contact-form messages), Sentry (crash and error reports), Google Maps (maps and places), Walk Score (walkability and transit information), Stripe (web payments and the optional ID check), and RevenueCat and Apple (in-app subscriptions on iOS).',
      'Depending on the feature you use, we may also use Expo push notifications (delivered through Apple or Google), Twilio (text messages, such as a download link you ask us to text you), Plaid (an optional ID check), Instagram (only if you choose to connect your Instagram account), and Google, Apple or Facebook (only if you choose to sign in with them).',
    ],
  },
  {
    title: 'No sale of data',
    body: [
      'We do not sell your personal information. We share information with other users only as the app shows (for example your profile with people you match or message).',
      "We don't sell or share your mobile number or text-message consent with third parties for their own marketing.",
    ],
  },
  {
    title: 'Your choices',
    body: 'You can edit your profile in Settings and download a JSON copy of your data from Settings (Download your data). To delete your account and data, see "Data deletion" below.',
  },
  {
    title: 'Data deletion',
    body: [
      'To delete your account in Rhome: sign in, open Settings, and choose "Delete account." Confirm when asked.',
      deletionPolicyParagraph().replace(/^You can delete your account in the app under Settings\.\s*/, ''),
      'If you cannot sign in, or you signed in with Facebook, Google or Apple and want your data deleted, email support@rhomeapp.io from the email address on your Rhome account. Use the subject "Delete my account" and tell us the email address or sign-in method on the account so we can find it.',
      'You can also email support@rhomeapp.io to ask for a copy of your data.',
      'If you signed in with Facebook: deleting your Rhome account removes the Rhome account linked to your Facebook login. You can also remove Rhome from the apps and websites connected to your Facebook account. Removing the app there stops Facebook from sharing information with Rhome, but it does not by itself delete the data already stored in your Rhome account. To delete that data, use one of the steps above.',
      'Before deleting, you can download a JSON copy of your data from Settings (Download your data).',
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
      afterSections={<PiUpcomingPrivacySection />}
    />
  );
}
