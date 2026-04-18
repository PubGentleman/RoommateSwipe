import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, Card, Avatar, Badge, Button, H2, H3, Sub, WebPage } from './_shell';

const REVIEWS = [
  { id: '1', name: 'Sarah M.', rating: 5, when: '2 weeks ago', text: 'Beautiful place, great natural light, super responsive landlord. Would highly recommend.', initials: 'SM', grad: ['#FF6B6B', '#FFA500'] as [string, string] },
  { id: '2', name: 'Maya R.', rating: 4, when: '1 month ago', text: 'Loved the location and amenities. Heating was a bit weak in winter but otherwise great.', initials: 'MR', grad: ['#4ECDC4', '#5B7FFF'] as [string, string] },
  { id: '3', name: 'Ella L.', rating: 5, when: '3 months ago', text: 'James is hands down the best landlord I\'ve had. Quick repairs, fair pricing.', initials: 'EL', grad: ['#A855F7', '#FF6B6B'] as [string, string] },
];

export default function WebPropertyReviewsScreen() {
  const navigation = useNavigation<any>();
  const avg = REVIEWS.reduce((a, b) => a + b.rating, 0) / REVIEWS.length;
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 760, width: '100%', alignSelf: 'center' }}>
      <H2>Reviews</H2>
      <Sub>123 Macon St · Bed-Stuy</Sub>

      <Card style={{ marginTop: 16, alignItems: 'center', paddingVertical: 24 }}>
        <Text style={{ fontSize: 48, fontWeight: '900', color: C.ink }}>{avg.toFixed(1)}</Text>
        <Text style={{ fontSize: 18, color: C.warning }}>★★★★★</Text>
        <Text style={{ fontSize: 13, color: C.ink3, marginTop: 4 }}>Based on {REVIEWS.length} reviews</Text>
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
