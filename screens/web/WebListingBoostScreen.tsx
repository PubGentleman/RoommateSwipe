import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';

const PACKS = [
  { id: '24h', name: '24-hour boost', desc: 'Top of search for 1 day', price: '$8', impressions: '+150%' },
  { id: '7d', name: '7-day boost', desc: 'Sustained visibility for a week', price: '$24', impressions: '+250%', best: true },
  { id: '30d', name: '30-day boost', desc: 'Maximum reach for the month', price: '$79', impressions: '+400%' },
];

export default function WebListingBoostScreen() {
  const [pick, setPick] = useState('7d');
  const navigation = useNavigation<any>();
  const onConfirm = () => { notify('Boost activated'); try { navigation.goBack(); } catch { /* no-op */ } };
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 880, width: '100%', alignSelf: 'center' }}>
      <H2>⚡ Boost listing</H2>
      <Sub>123 Macon St · Bed-Stuy</Sub>

      <Card style={{ marginTop: 16 }}>
        <H3>How boosts work</H3>
        <Text style={{ fontSize: 14, color: C.ink2, lineHeight: 22, marginTop: 8 }}>Boosted listings appear at the top of search results, in the For You feed, and to renters with matching criteria first. Average boost increases impressions 2–4x.</Text>
      </Card>

      <H3 style={{ marginTop: 24, marginBottom: 12 }}>Choose a pack</H3>
      <View style={{ flexDirection: 'row', gap: 14, flexWrap: 'wrap' }}>
        {PACKS.map((p) => {
          const active = pick === p.id;
          return (
            <Pressable key={p.id} onPress={() => setPick(p.id)} style={[s.pack, active && s.packActive, p.best && s.packBest]}>
              {p.best ? <View style={s.bestBadge}><Text style={{ fontSize: 11, fontWeight: '800', color: '#fff' }}>BEST VALUE</Text></View> : null}
              <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink }}>{p.name}</Text>
              <Text style={{ fontSize: 13, color: C.ink3, marginTop: 4 }}>{p.desc}</Text>
              <Text style={{ fontSize: 28, fontWeight: '900', color: C.ink, marginTop: 14 }}>{p.price}</Text>
              <Badge variant="success">{p.impressions} impressions</Badge>
            </Pressable>
          );
        })}
      </View>

      <Button label="Confirm & boost" full onPress={onConfirm} style={{ marginTop: 24 }} />
      <Text style={{ fontSize: 11, color: C.ink3, textAlign: 'center', marginTop: 10 }}>Boost begins immediately · Cancel anytime</Text>
    </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  pack: { flex: 1, minWidth: 240, padding: 20, borderRadius: R.lg, backgroundColor: C.bg, borderWidth: 2, borderColor: C.lineLight, position: 'relative' as any, gap: 6 },
  packActive: { borderColor: C.primary },
  packBest: { borderColor: C.primary },
  bestBadge: { position: 'absolute' as any, top: -10, left: 16, backgroundColor: C.primary, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
});
