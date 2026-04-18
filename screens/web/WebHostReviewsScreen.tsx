import React from 'react';
import { View, Text, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, Card, Avatar, Button, H2, Sub, WebPage } from './_shell';

const REVIEWS = [
  { id: '1', name: 'Sarah M.', rating: 5, when: '2 weeks ago', text: 'James is the most communicative landlord I\'ve ever had. Fixed a leaky faucet within hours.', initials: 'SM', grad: ['#FF6B6B', '#FFA500'] as [string, string] },
  { id: '2', name: 'Maya R.', rating: 5, when: '2 months ago', text: 'Professional, kind, and respects our space. Made the entire move-in process smooth.', initials: 'MR', grad: ['#4ECDC4', '#5B7FFF'] as [string, string] },
  { id: '3', name: 'Ella L.', rating: 4, when: '4 months ago', text: 'Solid experience overall. Lease was clear and rent has been stable.', initials: 'EL', grad: ['#A855F7', '#FF6B6B'] as [string, string] },
];

export default function WebHostReviewsScreen() {
  const navigation = useNavigation<any>();
  const avg = REVIEWS.reduce((a, b) => a + b.rating, 0) / REVIEWS.length;
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 760, width: '100%', alignSelf: 'center' }}>
      <H2>Host reviews</H2>
      <Sub>James D. · Independent host</Sub>

      <Card style={{ marginTop: 16, alignItems: 'center', paddingVertical: 24 }}>
        <Text style={{ fontSize: 48, fontWeight: '900', color: C.ink }}>{avg.toFixed(1)}</Text>
        <Text style={{ fontSize: 18, color: C.warning }}>★★★★★</Text>
        <Text style={{ fontSize: 13, color: C.ink3, marginTop: 4 }}>Based on {REVIEWS.length} renter reviews</Text>
        <Button label="Write a review" onPress={() => navigation.navigate('WebWriteTestimonial')} style={{ marginTop: 14 }} />
      </Card>

      <View style={{ marginTop: 16, gap: 12 }}>
        {REVIEWS.map((r) => (
          <Card key={r.id}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar initials={r.initials} size={40} gradient={r.grad} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink }}>{r.name}</Text>
                <Text style={{ fontSize: 11, color: C.ink3 }}>{r.when}</Text>
              </View>
              <Text style={{ fontSize: 14, color: C.warning }}>{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</Text>
            </View>
            <Text style={{ fontSize: 14, color: C.ink2, lineHeight: 22, marginTop: 12 }}>{r.text}</Text>
          </Card>
        ))}
      </View>
    </ScrollView>
    </WebPage>
  );
}
