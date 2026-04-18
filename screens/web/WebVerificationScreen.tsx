import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { C, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';

const ITEMS = [
  { id: 'email', label: 'Email', desc: 'jane@example.com', status: 'done' as const, emoji: '✉️' },
  { id: 'phone', label: 'Phone', desc: 'Verify via SMS code', status: 'done' as const, emoji: '📱' },
  { id: 'photo', label: 'Photo verification', desc: 'Take a selfie matching your profile photo', status: 'pending' as const, emoji: '📷' },
  { id: 'id', label: 'Government ID', desc: 'Driver\'s license, passport, or state ID', status: 'todo' as const, emoji: '🪪' },
  { id: 'bg', label: 'Background check', desc: 'Optional · paid · faster lease approval', status: 'todo' as const, emoji: '🔒' },
  { id: 'ig', label: 'Instagram', desc: 'Connect for added trust', status: 'todo' as const, emoji: '📸' },
];

export default function WebVerificationScreen() {
  const score = ITEMS.filter((i) => i.status === 'done').length;
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 760, width: '100%', alignSelf: 'center' }}>
      <H2>Verification</H2>
      <Sub>Build trust with hosts and roommates</Sub>

      <Card style={{ marginTop: 16, ...(({ background: 'linear-gradient(135deg, #FFE5E8, #E6FAF8)' } as any)) }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View>
            <Text style={{ fontSize: 13, color: C.ink3 }}>Trust score</Text>
            <Text style={{ fontSize: 28, fontWeight: '900', color: C.ink }}>{score}/{ITEMS.length}</Text>
          </View>
          <Badge variant={score >= 4 ? 'success' : 'warning'}>{score >= 4 ? 'Trusted' : 'Build trust'}</Badge>
        </View>
        <View style={{ height: 8, backgroundColor: 'rgba(255,255,255,0.6)', borderRadius: 4, marginTop: 12, overflow: 'hidden' }}>
          <View style={{ width: `${(score / ITEMS.length) * 100}%`, height: '100%', backgroundColor: C.success }} />
        </View>
      </Card>

      <View style={{ marginTop: 16, gap: 10 }}>
        {ITEMS.map((i) => (
          <Card key={i.id}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <View style={{ width: 44, height: 44, borderRadius: 10, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 20 }}>{i.emoji}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>{i.label}</Text>
                <Text style={{ fontSize: 12, color: C.ink3 }}>{i.desc}</Text>
              </View>
              {i.status === 'done' ? <Badge variant="success">✓ Verified</Badge> :
                i.status === 'pending' ? <Badge variant="warning">In review</Badge> :
                <Button label="Verify" variant="outline" onPress={() => notify(`${i.label} verification started`)} />}
            </View>
          </Card>
        ))}
      </View>
    </ScrollView>
    </WebPage>
  );
}
