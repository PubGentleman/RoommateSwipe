import React from 'react';
import { View, Text, Pressable, StyleSheet, Platform, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, Card, Avatar, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';

const PHOTOS: Array<[string, string, string]> = [
  ['#4ECDC4', '#44A08D', '🏠'],
  ['#FFA500', '#FFB84D', '🛋️'],
  ['#5B7FFF', '#7FA1FF', '🛏️'],
];

const AMEN = [
  ['🧺', 'In-unit laundry'], ['🍽️', 'Dishwasher'], ['❄️', 'Central AC'], ['🪵', 'Hardwood floors'],
  ['🌅', 'Rooftop access'], ['🐕', 'Pet friendly'], ['💪', 'Gym'], ['🚪', 'Doorman'],
];

const NEAR = [
  { e: '🚇', n: 'Franklin Ave-Fulton St (A,C)', d: '0.2 miles away' },
  { e: '☕', n: 'Breads Bakery', d: '0.3 miles away' },
  { e: '🛒', n: 'Prospect Heights Market', d: '0.1 miles away' },
];

const COMPAT = [
  ['Location match', 95], ['Budget fit', 92], ['Size preference', 94], ['Amenities', 96],
];

export default function WebHostListingDetailScreen() {
  const navigation = useNavigation<any>();
  const go = (k: string, p?: any) => { try { navigation.navigate(k as any, p); } catch { /* no-op */ } };

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, maxWidth: 900, alignSelf: 'center', width: '100%' }}>
        <View style={[s.heroImg, Platform.OS === 'web' ? ({ backgroundImage: 'linear-gradient(135deg, #FF6B6B 0%, #FF8787 100%)' } as any) : { backgroundColor: '#FF6B6B' }]}>
          <Text style={{ fontSize: 80 }}>🏢</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 12 }}>
          {PHOTOS.map((p, i) => (
            <Pressable key={i} style={[s.thumb, Platform.OS === 'web' ? ({ backgroundImage: `linear-gradient(135deg, ${p[0]}, ${p[1]})` } as any) : { backgroundColor: p[0] }]} onPress={() => notify('Opening photo gallery')}>
              <Text style={{ fontSize: 32 }}>{p[2]}</Text>
            </Pressable>
          ))}
        </View>
        <Button label="View all 12 photos" variant="outline" full onPress={() => notify('Opening photo gallery')} style={{ marginTop: 12, marginBottom: 24 }} />

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
          <View>
            <H2>Sunny 2BR in Crown Heights</H2>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              <Badge variant="success">✓ Verified</Badge>
              <Badge variant="primary">94% match</Badge>
            </View>
          </View>
        </View>

        <View style={s.priceBox}>
          <View>
            <Text style={{ fontSize: 28, fontWeight: '800', color: C.primary }}>$1,850</Text>
            <Sub>per month</Sub>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ fontWeight: '700', color: C.ink, fontSize: 13 }}>Crown Heights, Brooklyn, NY</Text>
            <Sub>2BR · 1BA · 850 sqft</Sub>
          </View>
        </View>

        <Card style={{ marginBottom: 20 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', flex: 1 }}>
              <Avatar initials="DH" size={56} gradient={['#4ECDC4', '#44A08D']} />
              <View>
                <Text style={{ fontWeight: '700', color: C.ink, fontSize: 15 }}>David Harrison</Text>
                <View style={{ marginTop: 6, marginBottom: 6 }}><Badge variant="success">✓ Verified</Badge></View>
                <Sub>⭐ 4.8 rating · 24 reviews</Sub>
              </View>
            </View>
            <Button label="Message host" onPress={() => go('Main', { screen: 'Chat' })} />
          </View>
        </Card>

        <Card style={{ marginBottom: 20 }}>
          <H3 style={{ marginBottom: 12 }}>About this place</H3>
          <Text style={{ color: C.ink2, lineHeight: 22, fontSize: 14 }}>
            Beautiful, light-filled 2-bedroom apartment in the heart of Crown Heights. Large living room with original hardwood floors, fully renovated kitchen with stainless steel appliances, and in-unit laundry. The apartment faces the backyard garden, providing plenty of natural light and a quiet, peaceful living space.
          </Text>
        </Card>

        <Card style={{ marginBottom: 20 }}>
          <H3 style={{ marginBottom: 14 }}>Amenities</H3>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {AMEN.map(([e, n]) => (
              <View key={n} style={s.amen}>
                <Text style={{ fontSize: 18 }}>{e}</Text>
                <Text style={{ fontSize: 13, color: C.ink2 }}>{n}</Text>
              </View>
            ))}
          </View>
        </Card>

        <Card style={{ marginBottom: 20 }}>
          <H3 style={{ marginBottom: 14 }}>Compatibility with your group</H3>
          <View style={s.overall}>
            <Text style={{ fontWeight: '700', color: C.ink }}>Overall</Text>
            <Text style={{ fontSize: 22, fontWeight: '800', color: C.primary }}>94%</Text>
          </View>
          <View style={{ gap: 12 }}>
            {COMPAT.map(([l, p]) => (
              <View key={l as string}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink }}>{l}</Text>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink }}>{p}%</Text>
                </View>
                <View style={s.barTrack}><View style={[s.barFill, { width: `${p as number}%` }]} /></View>
              </View>
            ))}
          </View>
        </Card>

        <View style={{ flexDirection: 'row', gap: 12, marginBottom: 24 }}>
          <Button label="👥 Share with group" variant="outline" full onPress={() => notify('Shared with your group')} style={{ flex: 1 }} />
          <Button label="❤️ Add to shortlist" full onPress={() => notify('Added to shortlist')} style={{ flex: 1 }} />
        </View>

        <Card>
          <H3 style={{ marginBottom: 14 }}>Nearby</H3>
          <View style={{ gap: 10 }}>
            {NEAR.map((n) => (
              <View key={n.n} style={s.nearRow}>
                <Text style={{ fontSize: 18 }}>{n.e}</Text>
                <View>
                  <Text style={{ fontWeight: '700', color: C.ink, fontSize: 14 }}>{n.n}</Text>
                  <Sub>{n.d}</Sub>
                </View>
              </View>
            ))}
          </View>
        </Card>
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  heroImg: { aspectRatio: 4 / 3, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  thumb: { flex: 1, aspectRatio: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  priceBox: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', padding: 16, backgroundColor: C.bg2, borderRadius: 12, marginBottom: 20 },
  amen: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: C.bg2, borderRadius: 10, width: 'calc(25% - 8px)' as any },
  overall: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, backgroundColor: C.primaryLight, borderRadius: 10, marginBottom: 16 },
  barTrack: { height: 6, borderRadius: 3, backgroundColor: C.bg3, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: C.primary },
  nearRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, backgroundColor: C.bg2, borderRadius: 10 },
});
