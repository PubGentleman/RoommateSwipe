import React from 'react';
import { View, Text, ScrollView } from 'react-native';
import { C, H2, H3, Sub, WebPage } from './_shell';

const SECTIONS = [
  { title: 'Information we collect', body: 'We collect information you provide directly (profile, messages, photos), data from your use of the app (matches, swipes, listings viewed), and limited device information for security and analytics.' },
  { title: 'How we use it', body: 'To match you with compatible roommates and listings, deliver messages, prevent fraud, improve our matching algorithms, and meet legal obligations.' },
  { title: 'Sharing', body: 'We never sell your data. We share information with hosts/renters you choose to contact, and with vendors that help us operate (Stripe, Supabase, etc.) under strict agreements.' },
  { title: 'Your rights', body: 'You can request data export, account deletion, or limit certain uses at any time from Settings. EU and California residents have additional rights under GDPR/CCPA.' },
  { title: 'Security', body: 'All data in transit is encrypted with TLS. Sensitive fields are encrypted at rest. We undergo regular security reviews and limit employee access to user data.' },
  { title: 'Contact', body: 'Questions? Email privacy@rhomeapp.io and we\'ll respond within 48 hours.' },
];

export default function WebPrivacyPolicyScreen() {
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 32, maxWidth: 760, width: '100%', alignSelf: 'center' }}>
      <H2>Privacy Policy</H2>
      <Sub>Last updated April 2026</Sub>
      {SECTIONS.map((sec) => (
        <View key={sec.title} style={{ marginTop: 24 }}>
          <H3>{sec.title}</H3>
          <Text style={{ fontSize: 14, color: C.ink2, lineHeight: 22, marginTop: 8 }}>{sec.body}</Text>
        </View>
      ))}
    </ScrollView>
    </WebPage>
  );
}
