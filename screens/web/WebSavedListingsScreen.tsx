import React from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { C, R, Badge, WebPage } from './_shell';

const ITEMS = [
  { id: '1', price: '$1,850/mo', neigh: 'Crown Heights', meta: '2BR · 1BA · 850 sqft', emoji: '🏙️', grad: ['#FF6B6B', '#FFA500'], saved: '2 days ago' },
  { id: '2', price: '$2,200/mo', neigh: 'Williamsburg', meta: '1BR · Loft · 720 sqft', emoji: '🌆', grad: ['#4ECDC4', '#5B7FFF'], saved: '4 days ago' },
  { id: '3', price: '$1,650/mo', neigh: 'Bed-Stuy', meta: '2BR · Garden', emoji: '🌳', grad: ['#3ECF8E', '#4ECDC4'], saved: '1 week ago' },
  { id: '4', price: '$2,100/mo', neigh: 'Park Slope', meta: '1BR · Pre-war', emoji: '🏢', grad: ['#5B7FFF', '#A855F7'], saved: '1 week ago' },
];

export default function WebSavedListingsScreen() {
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 1080, width: '100%', alignSelf: 'center' }}>
      <View style={{ marginBottom: 16 }}>
        <Text style={{ fontSize: 13, color: C.ink3 }}>⭐ Your collection</Text>
        <Text style={{ fontSize: 24, fontWeight: '800', color: C.ink, marginTop: 2 }}>Saved listings</Text>
        <Text style={{ fontSize: 14, color: C.ink3, marginTop: 4 }}>{ITEMS.length} listings · 2 with price drops</Text>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
        {ITEMS.map((l) => (
          <Pressable key={l.id} style={s.card}>
            <View style={[s.img, { backgroundColor: l.grad[0], ...(({ background: `linear-gradient(135deg, ${l.grad[0]}, ${l.grad[1]})` } as any)) }]}>
              <Text style={{ fontSize: 36 }}>{l.emoji}</Text>
              <View style={s.heart}><Text style={{ fontSize: 14 }}>💜</Text></View>
            </View>
            <View style={{ padding: 12 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ fontSize: 17, fontWeight: '800', color: C.ink }}>{l.price}</Text>
                <Badge variant="neutral">Saved {l.saved}</Badge>
              </View>
              <Text style={{ fontSize: 13, fontWeight: '600', color: C.ink2, marginTop: 4 }}>{l.neigh}</Text>
              <Text style={{ fontSize: 12, color: C.ink3, marginTop: 2 }}>{l.meta}</Text>
            </View>
          </Pressable>
        ))}
      </View>
    </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  card: { width: '48.5%', marginBottom: 14, backgroundColor: C.bg, borderRadius: R.md, overflow: 'hidden', borderWidth: 1, borderColor: C.lineLight },
  img: { width: '100%', aspectRatio: 16 / 10, alignItems: 'center', justifyContent: 'center', position: 'relative' as any },
  heart: { position: 'absolute' as any, top: 8, right: 8, width: 32, height: 32, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' },
});
