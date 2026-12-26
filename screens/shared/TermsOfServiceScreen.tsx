import React from 'react';
import WebTermsOfServiceScreen from '../web/WebTermsOfServiceScreen';
import { View, StyleSheet, Text, Pressable, Linking, Platform } from 'react-native';
import { Feather } from '../../components/VectorIcons';
import { LinearGradient } from 'expo-linear-gradient';
import { ScreenScrollView } from '../../components/ScreenScrollView';
import { Spacing } from '../../constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { tokens } from '../../constants/tokens';
import { GENDER_TERMS_LINE, GENDER_TERMS_HARASSMENT_LINE } from '../../constants/genderFieldCopy';
// Brand coral, used only for fills/decoration (section badges, bullet dots, highlight border).
import { palette } from '../../constants/tokens';
const ACCENT = palette.coral;

const ACCENT_DARK = '#e83a2a';

/**
 * Small accent text (LEGAL label, contents numbers, contact email) must meet WCAG AA (>= 4.5:1).
 * palette.coral / palette.coral are only ~2.5-2.8:1 on the light backgrounds, so light mode uses a dark coral;
 * dark mode keeps the bright brand coral, which is strong on dark backgrounds.
 */
const ACCENT_TEXT_LIGHT = '#BD2B24'; // palette.coralText: 5.39:1 on #F4F4F2, 5.94:1 on #FFFFFF
function isDarkBackground(bg: unknown): boolean {
  if (typeof bg !== 'string') return false;
  const m = bg.trim().match(/^#([0-9a-f]{6})$/i);
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const lum = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  return lum < 0.4;
}

const TOC_ITEMS = [
  { num: '01', label: 'Eligibility' },
  { num: '09', label: 'Third-Party Services' },
  { num: '02', label: 'Account Registration' },
  { num: '10', label: 'Termination' },
  { num: '03', label: 'Use of Services' },
  { num: '11', label: 'Disclaimers' },
  { num: '04', label: 'Messaging & Interactions' },
  { num: '12', label: 'Limitation of Liability' },
  { num: '05', label: 'Location-Based Features' },
  { num: '13', label: 'Indemnification' },
  { num: '06', label: 'Paid Features & Subscriptions' },
  { num: '14', label: 'Governing Law' },
  { num: '07', label: 'User Content' },
  { num: '15', label: 'Changes to Terms' },
  { num: '08', label: 'No Guarantees or Housing Liability' },
  { num: '16', label: 'Contact Us' },
];

function BulletItem({ children }: { children: string }) {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  return (
    <View style={styles.bulletItem}>
      <View style={styles.bulletDot} />
      <Text style={styles.bulletText}>{children}</Text>
    </View>
  );
}

function HighlightBox({ children }: { children: string }) {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  return (
    <View style={styles.highlightBox}>
      <Text style={styles.highlightText}>{children}</Text>
    </View>
  );
}

function SubLabel({ children }: { children: string }) {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  return <Text style={styles.subLabel}>{children}</Text>;
}

function Section({ num, title, children }: { num: string; title: string; children: React.ReactNode }) {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <LinearGradient colors={[ACCENT, ACCENT_DARK]} style={styles.sectionNum}>
          <Text style={styles.sectionNumText}>{num}</Text>
        </LinearGradient>
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function P({ children }: { children: string }) {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  return <Text style={styles.paragraph}>{children}</Text>;
}

export default function TermsOfServiceScreen() {
  if (Platform.OS === 'web') return <WebTermsOfServiceScreen />;
  const { theme, isDark } = useTheme();
  const styles = createStyles(theme, isDark);
  return (
    <ScreenScrollView style={{ flex: 1, backgroundColor: theme.background }} contentContainerStyle={{ paddingTop: 0 }}>
      <View style={styles.hero}>
        <View style={styles.heroLabel}>
          <Text style={styles.heroLabelText}>LEGAL</Text>
        </View>
        <Text style={styles.heroTitle}>Terms of Service</Text>
        <Text style={styles.heroUpdated}>Last Updated: December 24, 2026</Text>
        <Text style={styles.heroSub}>Please read these terms carefully. By using Rhome, you agree to be bound by these Terms of Service.</Text>
      </View>

      <View style={styles.tocWrapper}>
        <View style={styles.toc}>
          <Text style={styles.tocTitle}>CONTENTS</Text>
          <View style={styles.tocGrid}>
            {TOC_ITEMS.map((item) => (
              <View key={item.num} style={styles.tocItem}>
                <Text style={styles.tocNum}>{item.num}</Text>
                <Text style={styles.tocLabel}>{item.label}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>

      <View style={styles.main}>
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
        <P>Rhome Plus is $14.99 a month and includes 50 swipes a day, unlimited matches and 1:1 roommate chats, 1 group created (joining other groups is unlimited), 25 Pi questions a day, basic filters and 2 Super Interests a month.</P>
        <P>Rhome Elite is $29.99 a month and includes unlimited swipes and undo, seeing who liked you, unlimited groups, 200 Pi questions a day with full insights, priority placement, 1 free boost a month, advanced filters, read receipts and 5 Super Interests a month.</P>
        <P>Super Interests included with a plan reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99.</P>
        <P>Hosts can boost a listing for 24 hours for $2.99, 3 days for $4.99, or 7 days for $7.99.</P>
        <P>During the free invite-only beta, paid plans and boosts are turned off. When they are turned on, purchases on the web are billed by Stripe and purchases in the iOS app are billed by Apple through In-App Purchase. Prices are shown before you buy.</P>
        </Section>

        <Section num="07" title="User Content">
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

        <Section num="08" title="No Guarantees or Housing Liability">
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

        <Section num="09" title="Third-Party Services">
          <P>Rhome may integrate with third-party tools (e.g., analytics, payment processors, location services). Your use of such services is subject to their terms and privacy policies.</P>
          <P>Rhome is not responsible for third-party actions or data handling.</P>
        </Section>

        <Section num="10" title="Termination">
          <P>We may suspend or terminate your account at any time if:</P>
          <BulletItem>You violate these Terms</BulletItem>
          <BulletItem>Your behavior is harmful or unsafe</BulletItem>
          <BulletItem>You misuse the platform</BulletItem>
          <BulletItem>We believe your actions put others at risk</BulletItem>
          <P>You may delete your account at any time through the app.</P>
          <P>Termination does not relieve you of any owed payments.</P>
        </Section>

        <Section num="11" title="Disclaimers">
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

        <Section num="12" title="Limitation of Liability">
          <P>To the maximum extent permitted by law, Rhome and its owners, employees, and affiliates are not liable for:</P>
          <BulletItem>Damages resulting from user interactions</BulletItem>
          <BulletItem>Housing disputes</BulletItem>
          <BulletItem>Lost data or unauthorized access</BulletItem>
          <BulletItem>Personal injury or property loss</BulletItem>
          <BulletItem>Financial losses related to rentals or agreements</BulletItem>
          <BulletItem>Any indirect, incidental, or consequential damages</BulletItem>
          <HighlightBox>Our total liability to you will not exceed $100 or the amount you paid to Rhome in the past 12 months, whichever is lower.</HighlightBox>
        </Section>

        <Section num="13" title="Indemnification">
          <P>You agree to indemnify and hold Rhome harmless from any claims, losses, damages, liabilities, or expenses arising from:</P>
          <BulletItem>Your use of the Services</BulletItem>
          <BulletItem>Your interactions with other users</BulletItem>
          <BulletItem>Your violation of these Terms</BulletItem>
        </Section>

        <Section num="14" title="Governing Law">
          <P>These Terms are governed by the laws of the State of New York, without regard to conflicts of law principles.</P>
          <P>Any dispute must be resolved in New York courts.</P>
        </Section>

        <Section num="15" title="Changes to These Terms">
          <P>We may update these Terms occasionally. If material changes occur, we will notify you via the app or email.</P>
          <P>Continued use of Rhome means you accept the updated Terms.</P>
        </Section>

        <Section num="16" title="Contact Us">
          <P>For questions about these Terms, contact:</P>
          <Pressable style={styles.contactCard} onPress={() => Linking.openURL('mailto:hello@rhomeapp.io')}>
            <LinearGradient colors={[ACCENT, ACCENT_DARK]} style={styles.contactIcon}>
              <Feather name="mail" size={22} color={tokens.onPrimary} />
            </LinearGradient>
            <View style={styles.contactInfo}>
              <Text style={styles.contactName}>Rhome Support</Text>
              <Text style={styles.contactEmail}>hello@rhomeapp.io</Text>
            </View>
          </Pressable>
        </Section>

        <View style={{ height: Spacing.xxl }} />
      </View>

      <View style={styles.footer}>
        <Text style={styles.footerText}>
          © 2026 Rhome. All rights reserved.
        </Text>
      </View>
    </ScreenScrollView>
  );
}

const createStyles = (theme: any, isDark = isDarkBackground(theme.background)) => {
  const accentText = isDark ? ACCENT : ACCENT_TEXT_LIGHT;
  return StyleSheet.create({
  hero: {
    paddingHorizontal: 24,
    paddingTop: 48,
    paddingBottom: 36,
    borderBottomWidth: 1,
    borderBottomColor: theme.surface2,
  },
  heroLabel: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,107,91,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.2)',
    borderRadius: 100,
    paddingHorizontal: 14,
    paddingVertical: 5,
    marginBottom: 16,
  },
  heroLabelText: {
    color: accentText,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  heroTitle: {
    fontSize: 32,
    fontWeight: '800',
    color: theme.text,
    letterSpacing: -1,
    marginBottom: 12,
  },
  heroUpdated: {
    color: theme.textSecondary,
    fontSize: 13,
    marginTop: 8,
  },
  heroSub: {
    fontSize: 15,
    color: theme.textFaint,
    lineHeight: 22,
  },
  tocWrapper: {
    paddingHorizontal: 24,
    paddingTop: 28,
  },
  toc: {
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.surface2,
    borderRadius: 16,
    padding: 20,
  },
  tocTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    color: theme.textFaint,
    marginBottom: 14,
  },
  tocGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  tocItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    width: '50%',
    paddingVertical: 4,
  },
  tocNum: {
    fontSize: 11,
    color: accentText,
    fontWeight: '700',
    width: 20,
  },
  tocLabel: {
    fontSize: 13,
    color: theme.textMuted,
    flex: 1,
  },
  main: {
    paddingHorizontal: 24,
    paddingTop: 36,
    paddingBottom: 40,
  },
  section: {
    marginBottom: 44,
    paddingBottom: 44,
    borderBottomWidth: 1,
    borderBottomColor: theme.borderFaint,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 20,
  },
  sectionNum: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  sectionNumText: {
    color: tokens.onPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: theme.text,
    letterSpacing: -0.3,
    flex: 1,
    lineHeight: 28,
  },
  sectionBody: {
    paddingLeft: 44,
  },
  paragraph: {
    color: theme.text,
    fontSize: 14,
    lineHeight: 24,
    marginBottom: 12,
  },
  bulletItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: theme.borderFaint,
  },
  bulletDot: {
    width: 6,
    height: 6,
    backgroundColor: ACCENT,
    borderRadius: 3,
    marginTop: 8,
  },
  bulletText: {
    flex: 1,
    color: theme.text,
    fontSize: 14,
    lineHeight: 22,
  },
  highlightBox: {
    backgroundColor: 'rgba(255,107,91,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.15)',
    borderLeftWidth: 3,
    borderLeftColor: ACCENT,
    borderRadius: 12,
    padding: 16,
    marginVertical: 16,
  },
  highlightText: {
    color: theme.text,
    fontSize: 14,
    lineHeight: 22,
  },
  subLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: theme.textFaint,
    marginTop: 20,
    marginBottom: 8,
  },
  contactCard: {
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.surface2,
    borderRadius: 16,
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginTop: 8,
  },
  contactIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contactInfo: {
    flex: 1,
  },
  contactName: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.text,
    marginBottom: 3,
  },
  contactEmail: {
    fontSize: 14,
    color: accentText,
  },
  footer: {
    backgroundColor: theme.background,
    borderTopWidth: 1,
    borderTopColor: theme.borderFaint,
    paddingVertical: 28,
    alignItems: 'center',
  },
  footerText: {
    fontSize: 13,
    color: theme.textSecondary,
  },
});
};
