import React from 'react';
import { LegalDraftPage, LEGAL_LAST_UPDATED } from './_legalDraft';
import { PiUpcomingTermsSection } from '../../components/legal/PiUpcomingLegalSection';
import { GENDER_TERMS_LINE, GENDER_TERMS_HARASSMENT_LINE } from '../../constants/genderFieldCopy';

/** /terms — terms for Always Rhome Inc. Copy updated for Errol's review (Dec 24 2026). */
import { SUPER_MESSAGE_COPY } from '../../constants/superMessageCopy';
import { TERMS_REFERRAL_BOOSTS } from '../../constants/boostDraftStrings';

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
    // Dec 24 2026 (Errol, 11:39 PM ET): standalone Fair Housing Disclaimer.
    title: 'Fair Housing Disclaimer',
    body: [
      'Rhome is committed to fair housing and complies with the federal Fair Housing Act, the New York State Human Rights Law, and the New York City Human Rights Law. Rhome does not discriminate—and prohibits discriminatory listings or conduct—based on race, color, religion, sex, national origin, familial status, disability, sexual orientation, gender identity, marital or partnership status, age, citizenship or immigration status, lawful occupation, or lawful source of income (including housing vouchers and assistance programs).',
      'Every host, agent, broker, and company using Rhome is responsible for ensuring their listings, criteria, and messages comply with all applicable federal, state, and local fair housing laws. Where applicable law permits narrow shared-living exceptions (such as optional roommate preferences for someone sharing a home), those exceptions apply only to the extent allowed by law—never to brokers, agents, companies, or whole-unit rentals. Rhome does not provide legal advice; report suspected violations to support@rhomeapp.io.',
    ],
  },
  {
    title: 'Plans and payments',
    body: [
      'Renters can use Rhome for free: browse, send "I\'m Interested," message hosts (with anti-spam limits only) and see a blurred preview of Roommates.',
      'Rhome Plus is $14.99 a month and includes 50 swipes a day, unlimited matches and 1:1 roommate chats, 1 group created (joining other groups is unlimited), 25 Pi questions a day, basic filters and 3 Super messages a week.',
      'Rhome Elite is $29.99 a month and includes unlimited swipes and undo, seeing who liked you, unlimited groups, 200 Pi questions a day with full insights, priority placement, 1 free boost a month, advanced filters, read receipts and 7 Super messages a week.',
      'Super messages are free during beta and do not use credits. Weekly Super messages included with a plan reset Monday at midnight ET and do not roll over. Packs cost $2.99 for 3 Super messages or $7.99 for 10 (Free during beta · Coming soon); purchased pack messages do not expire.',
      'Hosts can boost a listing for 24 hours for $2.99, 3 days for $4.99, or 7 days for $7.99.',
      TERMS_REFERRAL_BOOSTS,
      'During the free invite-only beta, paid plans and boosts are turned off. When they are turned on, purchases on the web are billed by Stripe and purchases in the iOS app are billed by Apple through In-App Purchase. Prices are shown before you buy.',
    ],
  },
  {
    title: 'Gifts and offer links',
    body: "Rhome may offer free plan time through gift or offer links. A gift gives you free use of the stated plan for the stated time. During beta, that time starts when paid plans launch. Gifts have no cash value, can't be sold, transferred or exchanged for money, and don't renew into a paid plan. When a gift ends, your account returns to the free plan. Offer links may have claim limits, expiry dates or eligibility rules shown on the link. Rhome may remove a gift claimed by mistake, through misuse, fraud or a violation of these Terms. A gift ends if your account is deleted or permanently banned.",
  },
  {
    title: 'Your data and deleting your account',
    body: 'You can edit your profile, download a copy of your data, and delete your account in Settings. You can also email support@rhomeapp.io. The Privacy Policy explains how to delete your account and data.',
  },
  {
    title: 'No guarantees',
    body: 'Rhome does not guarantee any match, listing, lease or outcome.',
  },
  {
    title: 'Contact',
    body: 'Always Rhome Inc. — hello@rhomeapp.io or support@rhomeapp.io.',
  },
  {
    title: SUPER_MESSAGE_COPY.termsCreditsHeading,
    body: [...SUPER_MESSAGE_COPY.termsCreditsParagraphs],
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
      afterSections={<PiUpcomingTermsSection />}
    />
  );
}
