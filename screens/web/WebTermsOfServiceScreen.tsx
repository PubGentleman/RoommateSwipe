import React from 'react';
import { View, Text, ScrollView } from 'react-native';
import { C, H2, H3, Sub, WebPage } from './_shell';

const SECTIONS = [
  { title: '1. Acceptance', body: 'By using Rhome you agree to these terms. If you don\'t agree, please don\'t use the app.' },
  { title: '2. Eligibility', body: 'You must be 18+ and able to enter into legally binding contracts in your jurisdiction.' },
  { title: '3. Your account', body: 'You\'re responsible for keeping your credentials secure and for all activity on your account. Use your real identity — fake accounts will be removed.' },
  { title: '4. Conduct', body: 'No harassment, discrimination, scams, or off-platform contact attempts in messages. Hosts must comply with all fair-housing laws.' },
  { title: '5. Listings', body: 'Hosts represent that listings are accurate, available, and lawful. Misrepresentation may result in removal and refund obligations.' },
  { title: '6. Payments', body: 'Subscriptions billed via Stripe or app stores. Refunds at our discretion subject to applicable consumer law.' },
  { title: '7. Termination', body: 'You can delete your account anytime in Settings. We may suspend accounts that violate these terms.' },
  { title: '8. Disclaimers', body: 'Rhome facilitates introductions. We don\'t guarantee any match, lease, or outcome. Verify identities and inspect properties before signing leases.' },
  { title: '9. Contact', body: 'Questions? legal@rhomeapp.io' },
];

export default function WebTermsOfServiceScreen() {
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 32, maxWidth: 760, width: '100%', alignSelf: 'center' }}>
      <H2>Terms of Service</H2>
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
