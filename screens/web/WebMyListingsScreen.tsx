import React from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, Badge, Button, H2, Sub, WebPage } from './_shell';
import { notify } from './_actions';

const LISTINGS = [
  { id: '1', addr: '123 Macon St', neigh: 'Bed-Stuy', price: '$1,850/mo', views: 248, inquiries: 12, status: 'active', emoji: '🏙️', grad: ['#FF6B6B', '#FFA500'] },
  { id: '2', addr: '88 Berry St', neigh: 'Williamsburg', price: '$2,200/mo', views: 412, inquiries: 19, status: 'boosted', emoji: '🌆', grad: ['#4ECDC4', '#5B7FFF'] },
  { id: '3', addr: '215 Court St', neigh: 'Cobble Hill', price: '$3,000/mo', views: 86, inquiries: 3, status: 'paused', emoji: '🌳', grad: ['#3ECF8E', '#4ECDC4'] },
];

export default function WebMyListingsScreen() {
  const navigation = useNavigation<any>();
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 1080, width: '100%', alignSelf: 'center' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 16 }}>
        <View>
          <H2>My listings</H2>
          <Sub>{LISTINGS.length} listings · {LISTINGS.filter((l) => l.status === 'active' || l.status === 'boosted').length} active</Sub>
        </View>
        <Button label="+ New listing" onPress={() => notify('Open the listing creator')} />
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
        {LISTINGS.map((l) => (
          <Pressable key={l.id} style={s.card}>
            <View style={[s.img, { backgroundColor: l.grad[0], ...(({ background: `linear-gradient(135deg, ${l.grad[0]}, ${l.grad[1]})` } as any)) }]}>
              <Text style={{ fontSize: 36 }}>{l.emoji}</Text>
              {l.status === 'boosted' ? <View style={s.boost}><Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>⚡ Boosted</Text></View> : null}
            </View>
            <View style={{ padding: 14 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink }}>{l.price}</Text>
                {l.status === 'paused' ? <Badge variant="neutral">Paused</Badge> : <Badge variant="success">Live</Badge>}
              </View>
              <Text style={{ fontSize: 13, color: C.ink2, marginTop: 4 }}>{l.addr} · {l.neigh}</Text>
              <View style={{ flexDirection: 'row', gap: 14, marginTop: 10 }}>
                <View><Text style={s.kpi}>{l.views}</Text><Text style={s.kpiLabel}>views</Text></View>
                <View><Text style={s.kpi}>{l.inquiries}</Text><Text style={s.kpiLabel}>inquiries</Text></View>
              </View>
              <View style={{ flexDirection: 'row', gap: 6, marginTop: 12 }}>
                <Button label="Edit" variant="outline" size="sm" onPress={() => navigation.navigate('WebHostListingDetail')} />
                <Button label="Boost" size="sm" onPress={() => navigation.navigate('WebListingBoost')} />
              </View>
            </View>
          </Pressable>
        ))}
      </View>
    </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  card: { width: '32%', marginBottom: 16, backgroundColor: C.bg, borderRadius: R.md, overflow: 'hidden', borderWidth: 1, borderColor: C.lineLight },
  img: { width: '100%', aspectRatio: 16 / 10, alignItems: 'center', justifyContent: 'center', position: 'relative' as any },
  boost: { position: 'absolute' as any, top: 8, left: 8, backgroundColor: C.primary, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  kpi: { fontSize: 18, fontWeight: '900', color: C.ink },
  kpiLabel: { fontSize: 11, color: C.ink3 },
});
