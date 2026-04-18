import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { C, R, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';

const SHORTLIST = [
  { id: '1', addr: '123 Macon St', neigh: 'Bed-Stuy', price: '$3,200/mo', up: 3, down: 0, emoji: '🏙️', grad: ['#FF6B6B', '#FFA500'], leading: true },
  { id: '2', addr: '88 Berry St', neigh: 'Williamsburg', price: '$3,450/mo', up: 2, down: 1, emoji: '🌆', grad: ['#4ECDC4', '#5B7FFF'] },
  { id: '3', addr: '215 Court St', neigh: 'Cobble Hill', price: '$3,000/mo', up: 1, down: 1, emoji: '🌳', grad: ['#3ECF8E', '#4ECDC4'] },
  { id: '4', addr: '40 Lincoln Pl', neigh: 'Park Slope', price: '$3,300/mo', up: 1, down: 2, emoji: '🏢', grad: ['#5B7FFF', '#A855F7'] },
];

export default function WebApartmentGroupScreen() {
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 1080, width: '100%', alignSelf: 'center' }}>
      <H2>Apartment shortlist</H2>
      <Sub>The Brooklyn Crew · Vote on listings together</Sub>

      <Card style={{ marginTop: 16, ...(({ backgroundImage: 'linear-gradient(135deg, #E6F9F0, #E6FAF8)' } as any)) }}>
        <Text style={{ fontSize: 13, fontWeight: '700', color: C.success, letterSpacing: 1 }}>LEADING CHOICE</Text>
        <Text style={{ fontSize: 22, fontWeight: '900', color: C.ink, marginTop: 4 }}>123 Macon St · Bed-Stuy</Text>
        <Text style={{ fontSize: 14, color: C.ink2, marginTop: 4 }}>$3,200/mo · 3 votes from your group</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
          <Button label="Schedule tour" onPress={() => notify('Tour request sent to host')} />
          <Button label="Express interest" variant="outline" onPress={() => notify('Interest expressed')} />
        </View>
      </Card>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 24, marginBottom: 12 }}>
        <H3>All shortlisted ({SHORTLIST.length})</H3>
        <Button label="+ Add listing" variant="outline" onPress={() => notify('Browse listings to add to your group')} />
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
        {SHORTLIST.map((l) => (
          <View key={l.id} style={s.card}>
            <View style={[s.img, { backgroundColor: l.grad[0], ...(({ backgroundImage: `linear-gradient(135deg, ${l.grad[0]}, ${l.grad[1]})` } as any)) }]}>
              <Text style={{ fontSize: 36 }}>{l.emoji}</Text>
              {l.leading ? <View style={s.leadBadge}><Text style={{ fontSize: 11, fontWeight: '700', color: '#fff' }}>👑 Leading</Text></View> : null}
            </View>
            <View style={{ padding: 12 }}>
              <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink }}>{l.price}</Text>
              <Text style={{ fontSize: 13, color: C.ink2, marginTop: 2 }}>{l.addr} · {l.neigh}</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                <Button label={`👍 ${l.up}`} variant="outline" size="sm" onPress={() => notify('Vote recorded')} />
                <Button label={`👎 ${l.down}`} variant="outline" size="sm" onPress={() => notify('Vote recorded')} />
              </View>
            </View>
          </View>
        ))}
      </View>
    </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  card: { width: '48.5%', marginBottom: 14, backgroundColor: C.bg, borderRadius: R.md, overflow: 'hidden', borderWidth: 1, borderColor: C.lineLight },
  img: { width: '100%', aspectRatio: 16 / 10, alignItems: 'center', justifyContent: 'center', position: 'relative' as any },
  leadBadge: { position: 'absolute' as any, top: 8, left: 8, backgroundColor: C.success, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
});
