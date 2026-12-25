import React from 'react';
import { LegalDraftPage, LEGAL_LAST_UPDATED } from './_legalDraft';
import { GENDER_TERMS_LINE, GENDER_TERMS_HARASSMENT_LINE } from '../../constants/genderFieldCopy';

/** /terms — terms for Always Rhome Inc. Copy updated for Errol's review (Dec 24 2026). */
const SECTIONS = [
  {
    title: 'Who we are',
    body: 'These Terms are between you and Always Rhome Inc., a New York corporation ("Rhome," "we," "us").',
  },
  {
    title: 'What Rhome is',
    body: [
      'Rhome is a technology platform that helps renters find roommates and places to live, and helps hosts, agents and companies list places.',
      'Rhome is not a real estate broker and does not act as one. Rhome does not rent apartments, does not collect rent, placement fees or broker fees, and does not negotiate, sign or manage leases. Rhome is not a party to any agreement between users.',
    ],
  },
  {
    title: 'Checks and badges',
    body: 'ID checks are optional and confirm identity only. Rhome does not run background checks. Badges show what was checked, not that a person is safe. Do your own due diligence before meeting anyone or signing anything.',
  },
  {
    title: 'Your account',
    body: [
      'You must be 18 or older to use Rhome. The current beta is invite-only and limited to New York City.',
      'You must give accurate information and keep your sign-in details secure.',
      GENDER_TERMS_LINE,
    ],
  },
  {
    title: 'Conduct and listings',
    body: [
      'No harassment, discrimination, scams or illegal content. Hosts, agents and companies must post accurate, lawful listings and follow fair housing laws. Listings may not limit who can apply based on a protected characteristic or on lawful source of income.',
      "Under New York law, a security deposit cannot be more than one month's rent. Hosts are responsible for setting deposits and other listing terms that comply with the law.",
      GENDER_TERMS_HARASSMENT_LINE,
    ],
  },
  {
    title: 'Plans and payments',
    body: [
      'Renters can use Rhome for free: browse, send "I\'m Interested," message hosts (with anti-spam limits only) and see a blurred preview of Roommates.',
      'Rhome Plus is $14.99 a month and includes 50 swipes a day, unlimited matches and 1:1 roommate chats, 1 group created (joining other groups is unlimited), 25 Pi questions a day, basic filters and 2 Super Interests a month.',
      'Rhome Elite is $29.99 a month and includes unlimited swipes and undo, seeing who liked you, unlimited groups, 200 Pi questions a day with full insights, priority placement, 1 free boost a month, advanced filters, read receipts and 5 Super Interests a month.',
      'Super Interests included with a plan reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99.',
      'Hosts can boost a listing for 24 hours for $2.99, 3 days for $4.99, or 7 days for $7.99.',
      'During the free invite-only beta, paid plans and boosts are turned off. When they are turned on, purchases on the web are billed by Stripe and purchases in the iOS app are billed by Apple through In-App Purchase. Prices are shown before you buy.',
    ],
  },
  {
    title: 'Your data and deleting your account',
    body: 'You can edit your profile, download a copy of your data, and delete your account in Settings. You can also email support@rhomeapp.io. See rhomeapp.io/data-deletion for instructions.',
  },
  {
    title: 'No guarantees',
    body: 'Rhome does not guarantee any match, listing, lease or outcome.',
  },
  {
    title: 'Contact',
    body: 'Always Rhome Inc. — hello@rhomeapp.io or support@rhomeapp.io.',
  },
];

export default function WebTermsOfServiceScreen() {
  return (
    <LegalDraftPage
      title="Terms of Service"
      intro={LEGAL_LAST_UPDATED}
      sections={SECTIONS}
      otherLabel="Read the Privacy Policy"
      otherRoute="WebPrivacyPolicy"
      extraLinks={[{ label: 'Data deletion instructions', route: 'WebDataDeletion' }]}
    />
  );
}
