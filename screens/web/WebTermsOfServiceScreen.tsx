import React from 'react';
import { LegalDraftPage } from './_legalDraft';
import { GENDER_TERMS_LINE, GENDER_TERMS_HARASSMENT_LINE } from '../../constants/genderFieldCopy';

/** /terms — short DRAFT terms (Legal, Nov 30 2026). Not final; pending attorney review. */
const SECTIONS = [
  {
    title: 'What Rhome is',
    body: [
      'Rhome is a technology platform that helps renters find roommates and places to live, and helps hosts, agents and companies list places.',
      'Rhome is not a licensed real estate broker and does not act as one. Rhome does not negotiate, sign or manage leases, and is not a party to any agreement between users.',
    ],
  },
  {
    title: 'Checks and badges',
    body: 'ID checks are optional and confirm identity only. Rhome does not run background checks. Badges show what was checked, not that a person is safe. Do your own due diligence before meeting anyone or signing anything.',
  },
  {
    title: 'Your account',
    body: ['You must give accurate information and keep your sign-in details secure. Minimum age and eligibility: TBD.', GENDER_TERMS_LINE],
  },
  {
    title: 'Conduct and listings',
    body: [
      'No harassment, discrimination, scams or illegal content. Hosts, agents and companies must post accurate, lawful listings and follow fair housing laws.',
      GENDER_TERMS_HARASSMENT_LINE,
    ],
  },
  {
    title: 'Plans and payments',
    body: 'Rhome is free to use for renters and hosts. Optional paid upgrades are available. Host, agent and company plans are flat subscriptions with optional fixed-price extras; nothing is priced per match, per lease or per placement. Renters can buy optional upgrades such as Super Interests, boosts, a 24-hour pass and message credits. Every renter also gets 1 free Super Interest each week. Prices are shown before you buy. Billing is handled by Stripe (web) or the app stores. Cancellation and refund terms: TBD.',
  },
  {
    title: 'No guarantees',
    body: 'Rhome does not guarantee any match, listing, lease or outcome. Limitation of liability, dispute resolution and governing law: TBD.',
  },
  {
    title: 'Contact',
    body: 'Support email to be added.',
  },
];

export default function WebTermsOfServiceScreen() {
  return (
    <LegalDraftPage
      title="Terms of Service"
      intro="Last updated: TBD"
      sections={SECTIONS}
      otherLabel="Read the Privacy Policy"
      otherRoute="WebPrivacyPolicy"
    />
  );
}
