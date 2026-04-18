import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, Card, Avatar, Badge, Button, H2, H3, Sub, WebPage } from './_shell';

const LISTINGS = [
  { id: '1', price: '$1,850/mo', neigh: 'Crown Heights', emoji: '🏙️', grad: ['#FF6B6B', '#FFA500'] },
  { id: '2', price: '$2,200/mo', neigh: 'Williamsburg', emoji: '🌆', grad: ['#4ECDC4', '#5B7FFF'] },
  { id: '3', price: '$1,650/mo', neigh: 'Bed-Stuy', emoji: '🌳', grad: ['#3ECF8E', '#4ECDC4'] },
];

export default function WebHostPublicProfileScreen() {
  const navigation = useNavigation<any>();
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 1080, width: '100%', alignSelf: 'center' }}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 20, padding: 24 }}>
        <Avatar initials="JD" size={88} gradient={['#FF6B6B', '#4ECDC4']} />
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink }}>James D.</Text>
            <Badge variant="success">✓ Verified</Badge>
            <Badge variant="primary">Rhome Select</Badge>
          </View>
          <Sub>Independent host · Brooklyn · Member since 2023</Sub>
          <View style={{ flexDirection: 'row', gap: 24, marginTop: 12 }}>
            <View><Text style={{ fontSize: 18, fontWeight: '800', color: C.ink }}>4.9★</Text><Text style={{ fontSize: 12, color: C.ink3 }}>Rating</Text></View>
            <View><Text style={{ fontSize: 18, fontWeight: '800', color: C.ink }}>3</Text><Text style={{ fontSize: 12, color: C.ink3 }}>Active listings</Text></View>
            <View><Text style={{ fontSize: 18, fontWeight: '800', color: C.ink }}>92%</Text><Text style={{ fontSize: 12, color: C.ink3 }}>Response</Text></View>
            <View><Text style={{ fontSize: 18, fontWeight: '800', color: C.ink }}>~2h</Text><Text style={{ fontSize: 12, color: C.ink3 }}>Avg reply</Text></View>
          </View>
        </View>
        <Button label="Message" onPress={() => navigation.navigate('WebMessages')} />
      </Card>

      <H3 style={{ marginTop: 24, marginBottom: 12 }}>About</H3>
      <Card><Text style={{ fontSize: 14, color: C.ink2, lineHeight: 22 }}>I manage a small portfolio of well-maintained Brooklyn brownstones. I value clear communication and quiet, considerate tenants. Background checks required, pets considered case by case.</Text></Card>

      <H3 style={{ marginTop: 24, marginBottom: 12 }}>Active listings</H3>
      <View style={{ flexDirection: 'row', gap: 14, flexWrap: 'wrap' }}>
        {LISTINGS.map((l) => (
          <View key={l.id} style={s.card}>
            <View style={[s.img, { backgroundColor: l.grad[0], ...(({ backgroundImage: `linear-gradient(135deg, ${l.grad[0]}, ${l.grad[1]})` } as any)) }]}>
              <Text style={{ fontSize: 32 }}>{l.emoji}</Text>
            </View>
            <View style={{ padding: 12 }}>
              <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink }}>{l.price}</Text>
              <Text style={{ fontSize: 12, color: C.ink3 }}>{l.neigh}</Text>
            </View>
          </View>
        ))}
      </View>
    </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  card: { width: 240, backgroundColor: C.bg, borderRadius: R.md, overflow: 'hidden', borderWidth: 1, borderColor: C.lineLight },
  img: { width: '100%', aspectRatio: 16 / 10, alignItems: 'center', justifyContent: 'center' },
});
