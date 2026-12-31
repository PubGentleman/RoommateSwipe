import { TERMS_REFERRAL_BOOSTS } from '../../constants/boostDraftStrings';
import React from 'react';
import WebTermsOfServiceScreen from '../web/WebTermsOfServiceScreen';
import { View, StyleSheet, Text, Platform } from 'react-native';
import { Feather } from '../../components/VectorIcons';
import { GENDER_TERMS_LINE, GENDER_TERMS_HARASSMENT_LINE } from '../../constants/genderFieldCopy';
import { PiUpcomingTermsSection } from '../../components/legal/PiUpcomingLegalSection';
import {
  LEGAL_D3, LegalD3Page, LegalAnchor, LegalCard, LegalH2, LegalP, LegalBullet, LegalCallout, LegalSubLabel,
  LegalContactCard, LegalFooter, legalD3Styles,
} from '../../components/legal/LegalD3';

/** Native Terms of Service (iOS / Android), Legal Screens D3 template (Dec 27 2026). Copy unchanged. */


function BulletItem({ children }: { children: string }) {
  return <LegalBullet>{children}</LegalBullet>;
}

function HighlightBox({ children }: { children: string }) {
  return <LegalCallout>{children}</LegalCallout>;
}

function SubLabel({ children }: { children: string }) {
  return <LegalSubLabel>{children}</LegalSubLabel>;
}

function Section({ num, title, children }: { num: string; title: string; children: React.ReactNode }) {
  const last = num === '17';
  return (
    <LegalAnchor id={'t' + num} style={[legalD3Styles.section, last ? legalD3Styles.sectionLast : null]}>
      <LegalH2 num={num}>{title}</LegalH2>
      <View>{children}</View>
    </LegalAnchor>
  );
}

function P({ children }: { children: string }) {
  return <LegalP>{children}</LegalP>;
}

const TOC_ITEMS = [
  { num: '01', label: 'Eligibility' },
  { num: '10', label: 'Third-Party Services' },
  { num: '02', label: 'Account Registration' },
  { num: '11', label: 'Termination' },
  { num: '03', label: 'Use of Services' },
  { num: '12', label: 'Disclaimers' },
  { num: '04', label: 'Messaging & Interactions' },
  { num: '13', label: 'Limitation of Liability' },
  { num: '05', label: 'Location-Based Features' },
  { num: '14', label: 'Indemnification' },
  { num: '06', label: 'Paid Features & Subscriptions' },
  { num: '15', label: 'Governing Law' },
  { num: '07', label: 'Gifts and offer links' },
  { num: '16', label: 'Changes to Terms' },
  { num: '08', label: 'User Content' },
  { num: '17', label: 'Contact Us' },
  { num: '09', label: 'No Guarantees or Housing Liability' },
];

export default function TermsOfServiceScreen() {
  if (Platform.OS === 'web') return <WebTermsOfServiceScreen />;
  return (
    <LegalD3Page
      doc="terms"
      title="Terms of Service"
      date="Last Updated: December 24, 2026"
      toc={TOC_ITEMS.map((item) => ({ id: 't' + item.num, num: item.num, label: item.label }))}
      tocLabel="CONTENTS"
      hideHeader
    >
      <View style={{ paddingTop: 18, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: LEGAL_D3.hairline }}>
        <View style={{ flexDirection: 'row', gap: 14 }}>
        <View style={{ width: 6, borderRadius: 3, backgroundColor: LEGAL_D3.coral }} />
        <View style={{ flex: 1 }}>
        <View>
          <Text style={nativeS.eyebrow}>LEGAL</Text>
        </View>
        <Text accessibilityRole="header" style={nativeS.h1}>Terms of Service</Text>
        <View style={nativeS.dateBadge}>
            <Feather name="calendar" size={15} color={LEGAL_D3.secondary} />
            <Text style={nativeS.dateText}>Last Updated: December 24, 2026</Text>
          </View>
        <Text style={nativeS.subtitle}>Please read these terms carefully. By using Rhome, you agree to be bound by these Terms of Service.</Text>
        </View>
        </View>
      </View>

      <View style={{ marginTop: 12 }}>
        <LegalCard innerStyle={{ padding: 18, backgroundColor: LEGAL_D3.inset }}>
          <Text style={nativeS.tocTitle}>CONTENTS</Text>
          <View style={nativeS.tocGrid}>
            {TOC_ITEMS.map((item) => (
              <View key={item.num} style={nativeS.tocItem}>
                <Text style={nativeS.tocNum}>{item.num}</Text>
                <Text style={nativeS.tocLabel}>{item.label}</Text>
              </View>
            ))}
          </View>
        </LegalCard>
      </View>

      <View>
        <HighlightBox>Welcome to Rhome ("Rhome," "we," "us," or "our"). These Terms of Service ("Terms") govern your access to and use of the Rhome mobile application, website, and related services (collectively, the "Services"). By creating an account or using the Services, you agree to be bound by these Terms. If you do not agree, do not use Rhome.</HighlightBox>

        <Section num="01" title="Eligibility">
          <P>To use Rhome, you must:</P>
          <BulletItem>Be at least 18 years old</BulletItem>
          <BulletItem>Have the legal capacity to enter into a binding agreement</BulletItem>
          <BulletItem>Use the Services in compliance with these Terms and all applicable laws</BulletItem>
          <P>Rhome is not intended for minors under any circumstances.</P>
        </Section>

        <Section num="02" title="Account Registration">
          <P>When creating a Rhome account, you must provide accurate and current information. You are responsible for:</P>
          <BulletItem>Maintaining the confidentiality of your login credentials</BulletItem>
          <BulletItem>All activity that occurs under your account</BulletItem>
          <BulletItem>Updating your profile information as needed</BulletItem>
          <P>We may suspend or terminate accounts that contain false, misleading, or inappropriate information.</P>
          <P>{GENDER_TERMS_LINE}</P>
        </Section>

        <Section num="03" title="Use of the Services">
          <P>You agree to use Rhome only for lawful purposes, including:</P>
          <BulletItem>Creating a housing profile</BulletItem>
          <BulletItem>Matching with potential roommates</BulletItem>
          <BulletItem>Searching for rooms, sublets, or leases</BulletItem>
          <BulletItem>Messaging with users you match with</BulletItem>
          <BulletItem>Interacting in a respectful and non-abusive manner</BulletItem>
          <SubLabel>You may not use Rhome to:</SubLabel>
          <BulletItem>Harass, intimidate, or harm other users</BulletItem>
          <BulletItem>Post discriminatory, hateful, or explicit content</BulletItem>
          <BulletItem>Spam, solicit, or advertise unauthorized products</BulletItem>
          <BulletItem>Create fake profiles or misrepresent yourself</BulletItem>
          <BulletItem>Collect data or scrape content</BulletItem>
          <BulletItem>Engage in fraud, scams, or illegal activity</BulletItem>
          <P>{GENDER_TERMS_HARASSMENT_LINE}</P>
          <P>We reserve the right to remove content or suspend accounts that violate these rules.</P>
        </Section>

        <Section num="04" title="Messaging and Interactions">
          <P>Rhome allows messaging between users who have matched. By sending or receiving messages, you agree to:</P>
          <BulletItem>Communicate respectfully</BulletItem>
          <BulletItem>Not share harmful, explicit, or abusive content</BulletItem>
          <BulletItem>Understand that we do not screen messages</BulletItem>
          <BulletItem>Use caution when interacting with others, both online and offline</BulletItem>
          <P>Rhome is not responsible for user conduct or offline interactions.</P>
        </Section>

        <Section num="05" title="Location-Based Features">
          <P>Rhome uses location data to match users by neighborhood and city. By using Rhome, you consent to:</P>
          <BulletItem>Sharing your chosen neighborhood</BulletItem>
          <BulletItem>Allowing the app to infer your city</BulletItem>
          <BulletItem>Optional GPS-based location if you enable it</BulletItem>
          <BulletItem>Showing your profile to users searching within your location</BulletItem>
          <BulletItem>Seeing profiles based on your set or searched location</BulletItem>
          <P>You may disable GPS access at any time.</P>
        </Section>

        <Section num="06" title="Paid Features & Subscriptions">
          <P>Rhome may offer premium features such as:</P>
          <BulletItem>Unlimited rewinds</BulletItem>
          <BulletItem>Viewing who liked your profile</BulletItem>
          <BulletItem>Boosted visibility</BulletItem>
          <BulletItem>Increased messaging or chat limits</BulletItem>
          <SubLabel>By purchasing any feature, you agree to:</SubLabel>
          <BulletItem>Pay the posted price</BulletItem>
          <BulletItem>Authorize the payment method on file</BulletItem>
          <BulletItem>Understand that all purchases are final and non-refundable, except where required by law</BulletItem>
          <BulletItem>Manage your subscription through your Apple, Google, or relevant platform account</BulletItem>
          <P>Rhome reserves the right to modify prices or features at any time.</P>
        <SubLabel>Plans and beta pricing</SubLabel>
        <P>Renters can use Rhome for free: browse, send "I'm Interested," message hosts (with anti-spam limits only) and see a blurred preview of Roommates.</P>
        <P>Rhome Plus is $14.99 a month and includes 50 swipes a day, unlimited matches and 1:1 roommate chats, 1 group created (joining other groups is unlimited), 25 Pi questions a day, basic filters and 3 Super messages a week.</P>
        <P>Rhome Elite is $29.99 a month and includes unlimited swipes and undo, seeing who liked you, unlimited groups, 200 Pi questions a day with full insights, priority placement, 1 free boost a month, advanced filters, read receipts and 7 Super messages a week.</P>
        <SubLabel>Super message credits</SubLabel>
        <P>Super message credits let you send a Super message before matching, with or without an optional note. Credits come from your weekly plan allowance (Renter: Free 0, Plus 3, Elite 7; Host: Host Free 0, Starter 3, Pro 7, Business 15) or one-time credit packs (3 for $2.99 or 10 for $7.99).</P>
        <P>One credit is used only when a Super message is delivered. If the message is not delivered, your credit is returned to the same balance it came from.</P>
        <P>Weekly credits reset Monday at midnight ET and do not roll over. Pack credits do not expire.</P>
        <P>Credits can't be refunded or transferred except as required by law or the app store's refund policy. Unused credits end when an account is deleted or permanently banned.</P>
        <P>A Super message doesn't guarantee a reply.</P>
        <P>Hosts can boost a listing for 24 hours for $2.99, 3 days for $4.99, or 7 days for $7.99.</P>
        <P>During the free invite-only beta, paid plans and boosts are turned off. When they are turned on, purchases on the web are billed by Stripe and purchases in the iOS app are billed by Apple through In-App Purchase. Prices are shown before you buy.</P>
                  <P>{TERMS_REFERRAL_BOOSTS}</P>
        </Section>

        <Section num="07" title="Gifts and offer links">
          <P>Rhome may offer free plan time through gift or offer links. A gift gives you free use of the stated plan for the stated time. During beta, that time starts when paid plans launch. Gifts have no cash value, can't be sold, transferred or exchanged for money, and don't renew into a paid plan. When a gift ends, your account returns to the free plan. Offer links may have claim limits, expiry dates or eligibility rules shown on the link. Rhome may remove a gift claimed by mistake, through misuse, fraud or a violation of these Terms. A gift ends if your account is deleted or permanently banned.</P>
        </Section>

        <Section num="08" title="User Content">
          <P>You retain ownership of content you upload, such as:</P>
          <BulletItem>Photos</BulletItem>
          <BulletItem>Profile descriptions</BulletItem>
          <BulletItem>Messages</BulletItem>
          <BulletItem>Matching answers</BulletItem>
          <P>However, by posting content, you grant Rhome a non-exclusive, worldwide, royalty-free license to host, display, modify, and distribute your content solely to operate the Services.</P>
          <SubLabel>Rhome may remove any content that:</SubLabel>
          <BulletItem>Violates these Terms</BulletItem>
          <BulletItem>Is harmful or misleading</BulletItem>
          <BulletItem>Is reported by another user</BulletItem>
          <BulletItem>We deem inappropriate</BulletItem>
        </Section>

        <Section num="09" title="No Guarantees or Housing Liability">
          <P>Rhome is not a real estate broker, housing agency, or property manager. We do not verify:</P>
          <BulletItem>The accuracy of user profiles</BulletItem>
          <BulletItem>The safety of potential roommates</BulletItem>
          <BulletItem>The condition of housing listings</BulletItem>
          <BulletItem>The background, intentions, or reliability of any user</BulletItem>
          <HighlightBox>Rhome is a platform only. All housing decisions and interactions are made at your own risk.</HighlightBox>
          <SubLabel>We strongly recommend:</SubLabel>
          <BulletItem>Doing your own reference or background checks (Rhome does not run background checks)</BulletItem>
          <BulletItem>Meeting in public places</BulletItem>
          <BulletItem>Conducting due diligence before signing any agreement</BulletItem>
          <P>Rhome is not responsible for disputes between users.</P>
        <SubLabel>Fair Housing Disclaimer</SubLabel>
        <P>Rhome is committed to fair housing and complies with the federal Fair Housing Act, the New York State Human Rights Law, and the New York City Human Rights Law. Rhome does not discriminate—and prohibits discriminatory listings or conduct—based on race, color, religion, sex, national origin, familial status, disability, sexual orientation, gender identity, marital or partnership status, age, citizenship or immigration status, lawful occupation, or lawful source of income (including housing vouchers and assistance programs).</P>
        <P>Every host, agent, broker, and company using Rhome is responsible for ensuring their listings, criteria, and messages comply with all applicable federal, state, and local fair housing laws. Where applicable law permits narrow shared-living exceptions (such as optional roommate preferences for someone sharing a home), those exceptions apply only to the extent allowed by law—never to brokers, agents, companies, or whole-unit rentals. Rhome does not provide legal advice; report suspected violations to support@rhomeapp.io.</P>
        </Section>

        <Section num="10" title="Third-Party Services">
          <P>Rhome may integrate with third-party tools (e.g., analytics, payment processors, location services). Your use of such services is subject to their terms and privacy policies.</P>
          <P>Rhome is not responsible for third-party actions or data handling.</P>
        </Section>

        <Section num="11" title="Termination">
          <P>We may suspend or terminate your account at any time if:</P>
          <BulletItem>You violate these Terms</BulletItem>
          <BulletItem>Your behavior is harmful or unsafe</BulletItem>
          <BulletItem>You misuse the platform</BulletItem>
          <BulletItem>We believe your actions put others at risk</BulletItem>
          <P>You may delete your account at any time through the app.</P>
          <P>Termination does not relieve you of any owed payments.</P>
        </Section>

        <Section num="12" title="Disclaimers">
          <P>The Services are provided "as is" and "as available," without warranties of any kind.</P>
          <P>Rhome does not guarantee:</P>
          <BulletItem>Matches</BulletItem>
          <BulletItem>Housing outcomes</BulletItem>
          <BulletItem>Message delivery</BulletItem>
          <BulletItem>App availability or uptime</BulletItem>
          <BulletItem>Accuracy of content or information</BulletItem>
          <BulletItem>Safety or compatibility of users</BulletItem>
          <P>Use Rhome at your own risk.</P>
        </Section>

        <Section num="13" title="Limitation of Liability">
          <P>To the maximum extent permitted by law, Rhome and its owners, employees, and affiliates are not liable for:</P>
          <BulletItem>Damages resulting from user interactions</BulletItem>
          <BulletItem>Housing disputes</BulletItem>
          <BulletItem>Lost data or unauthorized access</BulletItem>
          <BulletItem>Personal injury or property loss</BulletItem>
          <BulletItem>Financial losses related to rentals or agreements</BulletItem>
          <BulletItem>Any indirect, incidental, or consequential damages</BulletItem>
          <HighlightBox>Our total liability to you will not exceed $100 or the amount you paid to Rhome in the past 12 months, whichever is lower.</HighlightBox>
        </Section>

        <Section num="14" title="Indemnification">
          <P>You agree to indemnify and hold Rhome harmless from any claims, losses, damages, liabilities, or expenses arising from:</P>
          <BulletItem>Your use of the Services</BulletItem>
          <BulletItem>Your interactions with other users</BulletItem>
          <BulletItem>Your violation of these Terms</BulletItem>
        </Section>

        <Section num="15" title="Governing Law">
          <P>These Terms are governed by the laws of the State of New York, without regard to conflicts of law principles.</P>
          <P>Any dispute must be resolved in New York courts.</P>
        </Section>

        <Section num="16" title="Changes to These Terms">
          <P>We may update these Terms occasionally. If material changes occur, we will notify you via the app or email.</P>
          <P>Continued use of Rhome means you accept the updated Terms.</P>
        </Section>

        <PiUpcomingTermsSection />
        <Section num="17" title="Contact Us">
          <P>For questions about these Terms, contact:</P>
          <LegalContactCard name="Rhome Support" email="hello@rhomeapp.io" />
        </Section>

        <View style={{ height: 24 }} />
      </View>

      <View>
        <LegalFooter>
          © 2026 Rhome. All rights reserved.
        </LegalFooter>
      </View>
    </LegalD3Page>
  );
}

const nativeS = StyleSheet.create({
  eyebrow: { fontSize: 14, fontWeight: '700', letterSpacing: 1.2, color: LEGAL_D3.link, marginBottom: 6 },
  h1: { fontSize: 26, lineHeight: 32, fontWeight: '800', letterSpacing: -0.6, color: LEGAL_D3.ink },
  dateBadge: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', minHeight: 36, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, backgroundColor: LEGAL_D3.canvas, borderWidth: 1, borderColor: LEGAL_D3.hairline, marginTop: 10 },
  dateText: { fontSize: 14, fontWeight: '600', color: LEGAL_D3.secondary },
  subtitle: { marginTop: 10, fontSize: 16, lineHeight: 26, color: LEGAL_D3.body },
  tocTitle: { fontSize: 14, fontWeight: '800', letterSpacing: 1, color: LEGAL_D3.muted, marginBottom: 10 },
  tocGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  tocItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, width: '50%', paddingVertical: 6, paddingRight: 8 },
  tocNum: { fontSize: 14, color: LEGAL_D3.link, fontWeight: '700', width: 22 },
  tocLabel: { flex: 1, fontSize: 14, lineHeight: 20, color: LEGAL_D3.secondary, fontWeight: '600' },
});
