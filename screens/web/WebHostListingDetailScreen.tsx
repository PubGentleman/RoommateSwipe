import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';

const INQUIRIES = [
  { id: '1', name: 'Sarah M.', when: '2h ago', match: 96 },
  { id: '2', name: 'Maya R.', when: '5h ago', match: 92 },
  { id: '3', name: 'Ella L.', when: 'Yesterday', match: 88 },
];

export default function WebHostListingDetailScreen() {
  const navigation = useNavigation<any>();
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 1080, width: '100%', alignSelf: 'center' }}>
      <View style={{ flexDirection: 'row', gap: 24, flexWrap: 'wrap' }}>
        <View style={{ flex: 2, minWidth: 360 }}>
          <View style={s.cover}>
            <Text style={{ fontSize: 64 }}>🏙️</Text>
            <Badge variant="success">✓ Verified · ⚡ Boosted</Badge>
          </View>
          <View style={{ marginTop: 16 }}>
            <H2>$1,850/mo · 123 Macon St</H2>
            <Sub>Bed-Stuy, Brooklyn · 2BR · 1BA · 850 sqft · Available May 1</Sub>
          </View>

          <Card style={{ marginTop: 16 }}>
            <H3>About this place</H3>
            <Text style={{ fontSize: 14, color: C.ink2, lineHeight: 22, marginTop: 8 }}>Bright 2BR in a classic brownstone with garden access. In-unit laundry, dishwasher, central AC. Quiet block, 6-min walk to A/C trains.</Text>
          </Card>

          <Card style={{ marginTop: 16 }}>
            <H3>Amenities</H3>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              {['🧺 In-unit laundry', '🍽️ Dishwasher', '❄️ Central AC', '🌳 Garden', '🐾 Pet-friendly', '🚪 Doorman'].map((a) => <Badge key={a} variant="neutral">{a}</Badge>)}
            </View>
          </Card>
        </View>

        <View style={{ flex: 1, minWidth: 280, gap: 12 }}>
          <Card>
            <H3>Quick actions</H3>
            <View style={{ gap: 8, marginTop: 12 }}>
              <Button label="Edit listing" variant="outline" full onPress={() => notify('Edit listing')} />
              <Button label="⚡ Boost" full onPress={() => navigation.navigate('WebListingBoost')} />
              <Button label="Pause listing" variant="outline" full onPress={() => { if (confirmAction('Pause this listing? It will be hidden from search.')) notify('Listing paused'); }} />
              <Button label="Mark as rented" variant="outline" full onPress={() => { if (confirmAction('Mark this listing as rented?')) notify('Listing marked as rented'); }} />
              <Button label="Delete" variant="ghost" full onPress={() => { if (confirmAction('Delete this listing permanently?')) notify('Listing deleted'); }} />
            </View>
          </Card>

          <Card>
            <H3>Performance</H3>
            <View style={{ marginTop: 12, gap: 10 }}>
              <Row label="Views" value="248" />
              <Row label="Saves" value="34" />
              <Row label="Inquiries" value="12" />
              <Row label="Conversion" value="4.8%" />
            </View>
          </Card>

          <Card>
            <H3>Recent inquiries</H3>
            <View style={{ marginTop: 12, gap: 10 }}>
              {INQUIRIES.map((i) => (
                <View key={i.id} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink }}>{i.name}</Text>
                    <Text style={{ fontSize: 11, color: C.ink3 }}>{i.when}</Text>
                  </View>
                  <Badge variant="success">{i.match}%</Badge>
                </View>
              ))}
            </View>
          </Card>
        </View>
      </View>
    </ScrollView>
    </WebPage>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={{ fontSize: 13, color: C.ink3 }}>{label}</Text>
      <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink }}>{value}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  cover: { width: '100%', aspectRatio: 16 / 9, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 12, ...(({ background: 'linear-gradient(135deg, #FF6B6B, #FFA500)' } as any)) },
});
