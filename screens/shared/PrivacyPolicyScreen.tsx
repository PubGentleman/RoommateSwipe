import React from 'react';
import { Platform } from 'react-native';
import WebPrivacyPolicyScreen from '../web/WebPrivacyPolicyScreen';
import {
  LegalD3Page, LegalAnchor, LegalH2, LegalH3, LegalP, LegalBullet, LegalRichText, legalD3Styles,
} from '../../components/legal/LegalD3';
import { deletionPolicyParagraph } from '../../constants/deletionCopy';
import { GENDER_PRIVACY_LINE } from '../../constants/genderFieldCopy';
import { PiUpcomingPrivacySection } from '../../components/legal/PiUpcomingLegalSection';

const TOC = [
  { id: 'p1', num: '1.', label: 'Information We Collect' },
  { id: 'p2', num: '2.', label: 'How We Use Your Information' },
  { id: 'p3', num: '3.', label: 'How We Share Your Information' },
  { id: 'p4', num: '4.', label: 'Your Choices and Controls' },
  { id: 'p5', num: '5.', label: 'Data Retention' },
  { id: 'p6', num: '6.', label: 'Security' },
  { id: 'p7', num: '7.', label: "Children's Privacy" },
  { id: 'p8', num: '8.', label: 'International Users' },
  { id: 'p9', num: '9.', label: 'Changes to This Policy' },
  { id: 'p10', num: '10.', label: 'Contact Us' },
];

/** Native Privacy Policy (iOS / Android), Legal Screens D3 template (Dec 27 2026). Copy unchanged. */
export default function PrivacyPolicyScreen() {
  if (Platform.OS === 'web') return <WebPrivacyPolicyScreen />;

  return (
    <LegalD3Page doc="privacy" title="Privacy Policy" date="Last Updated: December 31, 2026" toc={TOC}>
      <LegalP style={{ marginTop: 18 }}>
        Rhome provides a roommate-matching, housing-connection, and profile-based discovery platform. This Privacy Policy explains how we collect, use, disclose, and protect your information when you use our website, mobile app, and services.
      </LegalP>

      <LegalP>
        By creating an account or using Rhome, you agree to the practices described here.
      </LegalP>

      <Section id="p1" title="1. Information We Collect">
        <LegalP>
          We collect information in the following categories:
        </LegalP>

        <SubSection title="A. Information You Provide to Us">
          <BulletPoint>Name</BulletPoint>
          <BulletPoint>Email address</BulletPoint>
          <BulletPoint>Phone number (optional)</BulletPoint>
          <BulletPoint>Neighborhood or location preference</BulletPoint>
          <BulletPoint>Profile details (bio, occupation, lifestyle, rent budget, habits)</BulletPoint>
          <BulletPoint>Survey and matching-question answers</BulletPoint>
          <BulletPoint>Photos uploaded to your profile</BulletPoint>
          <BulletPoint>Messages and interactions with other users</BulletPoint>
          <BulletPoint>Account settings and preferences</BulletPoint>
        </SubSection>

        <SubSection title="B. Automatically Collected Information">
          <LegalP>
            When you use Rhome, we automatically collect:
          </LegalP>
          <BulletPoint>IP address</BulletPoint>
          <BulletPoint>Device information</BulletPoint>
          <BulletPoint>Browser type</BulletPoint>
          <BulletPoint>App usage data</BulletPoint>
          <BulletPoint>Search activity</BulletPoint>
          <BulletPoint>In-app clicks and interactions</BulletPoint>
          <BulletPoint>Approximate location (if granted permission)</BulletPoint>
        </SubSection>

        <SubSection title="C. Location Information">
          <LegalP>
            We collect location data to power matching:
          </LegalP>
          <BulletPoint>GPS location (only if you allow it)</BulletPoint>
          <BulletPoint>Neighborhood you select</BulletPoint>
          <BulletPoint>City inferred from your neighborhood</BulletPoint>
          <BulletPoint>Location changes you enter manually</BulletPoint>
          <LegalP>
            You may disable location access at any time in your device settings.
          </LegalP>
        </SubSection>
        {GENDER_PRIVACY_LINE ? <LegalP>{GENDER_PRIVACY_LINE}</LegalP> : null}
      </Section>

      <Section id="p2" title="2. How We Use Your Information">
        <LegalP>
          We use the information we collect to:
        </LegalP>
        <BulletPoint>Create and manage your Rhome account</BulletPoint>
        <BulletPoint>Match you with compatible roommates, hosts, groups, and properties</BulletPoint>
        <BulletPoint>Determine which profiles to show you based on city and neighborhood</BulletPoint>
        <BulletPoint>Improve our matching algorithm over time</BulletPoint>
        <BulletPoint>Enable messaging and interactions</BulletPoint>
        <BulletPoint>Provide customer support</BulletPoint>
        <BulletPoint>Process payments for premium features</BulletPoint>
        <BulletPoint>Prevent fraud or misuse</BulletPoint>
        <BulletPoint>Improve app performance and user experience</BulletPoint>
        <BulletPoint>Send updates, recommendations, or important notifications</BulletPoint>
        <LegalP bold>
          We never use name or email in the matching algorithm.
        </LegalP>
      </Section>

      <Section id="p3" title="3. How We Share Your Information">
        <LegalP>
          We may share your info in the following ways:
        </LegalP>

        <SubSection title="A. With Other Users">
          <LegalP>
            When you interact on Rhome, certain profile details become visible:
          </LegalP>
          <BulletPoint>Name (or username)</BulletPoint>
          <BulletPoint>Photos</BulletPoint>
          <BulletPoint>Neighborhood</BulletPoint>
          <BulletPoint>Lifestyle details</BulletPoint>
          <BulletPoint>Matching answers</BulletPoint>
          <BulletPoint>Occupation (optional)</BulletPoint>
          <LegalP>
            Your email and phone number are not shared unless you choose to.
          </LegalP>
        </SubSection>

        <SubSection title="B. Service Providers">
          <LegalP>
            We share data with trusted vendors who help us provide Rhome, such as:
          </LegalP>
          <BulletPoint>Hosting and cloud storage providers</BulletPoint>
          <BulletPoint>Payment processors</BulletPoint>
          <BulletPoint>Analytics tools</BulletPoint>
          <BulletPoint>Fraud prevention partners</BulletPoint>
          <BulletPoint>Email or SMS verification services</BulletPoint>
          <BulletPoint>xAI (Grok) for AI features (Zero Data Retention is enabled with store: false; data is not used to train models; gender, age, birthday, occupation, what you do, and zodiac sign are never sent to AI)</BulletPoint>
        </SubSection>

        <SubSection title="C. Legal Compliance">
          <LegalP>
            We may disclose information if required by law, legal process, or to protect Rhome and its users.
          </LegalP>
        </SubSection>

        <SubSection title="D. Business Transfers">
          <LegalP>
            If Rhome is involved in a merger, acquisition, or sale of assets, your information may be transferred to the new entity.
          </LegalP>
        </SubSection>

        <LegalP bold>
          We do not sell your personal data to third parties.
        </LegalP>
        <LegalP>
          We don't sell or share your mobile number or text-message consent with third parties for their own marketing.
        </LegalP>
      </Section>

      <Section id="p4" title="4. Your Choices and Controls">
        <LegalP>
          You have the right to:
        </LegalP>
        <BulletPoint>Access and update your profile information</BulletPoint>
        <BulletPoint>Change your neighborhood or city</BulletPoint>
        <BulletPoint>Disable location access</BulletPoint>
        <BulletPoint>Delete your photos</BulletPoint>
        <BulletPoint>Delete your account in the app under Settings</BulletPoint>
        <BulletPoint>Opt out of marketing emails or notifications</BulletPoint>
        <LegalP>
          {deletionPolicyParagraph()}
        </LegalP>
      </Section>

      <Section id="p5" title="5. Data Retention">
        <LegalP>
          We keep your information only as long as needed to:
        </LegalP>
        <BulletPoint>Maintain your account</BulletPoint>
        <BulletPoint>Provide the Services</BulletPoint>
        <BulletPoint>Meet legal obligations</BulletPoint>
        <BulletPoint>Resolve disputes</BulletPoint>
        <LegalP>
          What happens when you delete your account is described under Your Choices and Controls above.
        </LegalP>
      </Section>

      <Section id="p6" title="6. Security">
        <LegalP>
          We employ administrative, technical, and physical safeguards to protect your data. However, no system is 100% secure, and we cannot guarantee absolute protection.
        </LegalP>
        <LegalP>
          You are responsible for keeping your password confidential.
        </LegalP>
      </Section>

      <Section id="p7" title="7. Children's Privacy">
        <LegalP>
          Rhome is not intended for individuals under the age of 18. We do not knowingly collect or store data from minors.
        </LegalP>
      </Section>

      <Section id="p8" title="8. International Users">
        <LegalP>
          If you access Rhome outside the United States, you consent to your data being transferred and processed in the U.S.
        </LegalP>
      </Section>

      <Section id="p9" title="9. Changes to This Policy">
        <LegalP>
          We may update this Privacy Policy from time to time. When we do, we will update the "Last Updated" date.
        </LegalP>
        <LegalP>
          Continued use of the Service means you accept the updated policy.
        </LegalP>
      </Section>

      <PiUpcomingPrivacySection />
      <Section id="p10" title="10. Contact Us" last>
        <LegalP>
          If you have questions or concerns about this Privacy Policy, contact:
        </LegalP>
        <LegalP bold>
          Rhome Support
        </LegalP>
        <LegalRichText text="Email: hello@rhomeapp.io" />
      </Section>
    </LegalD3Page>
  );
}

function Section({ id, title, children, last }: { id: string; title: string; children: React.ReactNode; last?: boolean }) {
  return (
    <LegalAnchor id={id} style={[legalD3Styles.section, last ? legalD3Styles.sectionLast : null]}>
      <LegalH2>{title}</LegalH2>
      {children}
    </LegalAnchor>
  );
}

function SubSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <LegalH3>{title}</LegalH3>
      {children}
    </>
  );
}

function BulletPoint({ children }: { children: string }) {
  return <LegalBullet>{children}</LegalBullet>;
}
