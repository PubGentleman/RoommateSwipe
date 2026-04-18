import React from 'react';
import { View, Text, ScrollView } from 'react-native';
import { C, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';

export default function WebBackgroundCheckScreen() {
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
      <H2>🔒 Background check</H2>
      <Sub>Faster lease approvals · Stand out to top hosts</Sub>

      <Card style={{ marginTop: 20, ...(({ backgroundImage: 'linear-gradient(135deg, #E6F9F0, #E6FAF8)' } as any)) }}>
        <Text style={{ fontSize: 13, fontWeight: '700', color: C.success, letterSpacing: 1 }}>WHY VERIFY</Text>
        <View style={{ marginTop: 8, gap: 6 }}>
          {['No more sending the same docs to every landlord', 'Get the ✓ Verified badge — 3x more replies', 'Powered by Checkr · SOC2 secure', 'Results in 24–72 hours'].map((t) => (
            <View key={t} style={{ flexDirection: 'row', gap: 8 }}><Text style={{ color: C.success }}>✓</Text><Text style={{ fontSize: 14, color: C.ink2 }}>{t}</Text></View>
          ))}
        </View>
      </Card>

      <Card style={{ marginTop: 16 }}>
        <H3>What we check</H3>
        <View style={{ marginTop: 10, gap: 8 }}>
          {[
            { label: 'Identity verification', icon: '🪪' },
            { label: 'Eviction history (7 years)', icon: '📋' },
            { label: 'Criminal background (national)', icon: '🛡️' },
            { label: 'Credit summary (soft pull, no impact)', icon: '💳' },
          ].map((it) => (
            <View key={it.label} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 8 }}>
              <Text style={{ fontSize: 18 }}>{it.icon}</Text>
              <Text style={{ fontSize: 14, color: C.ink, flex: 1 }}>{it.label}</Text>
            </View>
          ))}
        </View>
      </Card>

      <Card style={{ marginTop: 16, alignItems: 'center' }}>
        <Text style={{ fontSize: 32, fontWeight: '900', color: C.ink }}>$29</Text>
        <Text style={{ fontSize: 12, color: C.ink3 }}>One-time · valid for 12 months</Text>
        <Button label="Start background check" full onPress={() => notify('Background check started. You\'ll be notified when complete.')} style={{ marginTop: 16 }} />
        <Text style={{ fontSize: 11, color: C.ink3, marginTop: 10, textAlign: 'center' }}>By continuing you authorize a soft credit pull and consumer report under the FCRA.</Text>
      </Card>
    </ScrollView>
    </WebPage>
  );
}
