import React from 'react';
import { LegalDraftPage, LEGAL_LAST_UPDATED } from './_legalDraft';
import { deletionPolicyParagraph } from '../../constants/deletionCopy';

/**
 * /data-deletion — how to delete a Rhome account and its data (Dec 24 2026, for Errol's review).
 * A plain-HTML copy with the same instructions is in public/data-deletion.html so crawlers that do not run JavaScript
 * (for example Meta's) can read them. Keep the two in sync.
 * Deletion wording comes from constants/deletionCopy (no purge is live, so no promise of permanent deletion).
 */
const SECTIONS = [
  {
    title: 'Delete your account in Rhome',
    body: [
      'Sign in to Rhome, open Settings, and choose "Delete account." Confirm when asked.',
      deletionPolicyParagraph(),
    ],
  },
  {
    title: 'Ask us by email',
    body: [
      'If you cannot sign in, or you signed in with Facebook, Google or Apple and want your data deleted, email support@rhomeapp.io from the email address on your Rhome account. Use the subject "Delete my account" and tell us the email address or sign-in method on the account so we can find it.',
      'You can also email support@rhomeapp.io to ask for a copy of your data.',
    ],
  },
  {
    title: 'If you signed in with Facebook',
    body: 'Deleting your Rhome account removes the Rhome account linked to your Facebook login. You can also remove Rhome from the apps and websites connected to your Facebook account. Removing the app there stops Facebook from sharing information with Rhome, but it does not by itself delete the data already stored in your Rhome account. To delete that data, use one of the steps above.',
  },
  {
    title: 'Download a copy first',
    body: 'Before deleting, you can download a JSON copy of your data from Settings (Download your data).',
  },
  {
    title: 'Contact',
    body: 'Always Rhome Inc. — support@rhomeapp.io or hello@rhomeapp.io.',
  },
];

export default function WebDataDeletionScreen() {
  return (
    <LegalDraftPage
      title="Data Deletion"
      intro={LEGAL_LAST_UPDATED}
      sections={SECTIONS}
      otherLabel="Read the Privacy Policy"
      otherRoute="WebPrivacyPolicy"
      extraLinks={[{ label: 'Read the Terms of Service', route: 'WebTermsOfService' }]}
    />
  );
}
