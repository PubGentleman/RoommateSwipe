import React from 'react';
import { View, Text, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, Card, Avatar, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';

export default function WebRenterProfileDetailScreen() {
  const navigation = useNavigation<any>();
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 880, width: '100%', alignSelf: 'center' }}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 20 }}>
        <Avatar initials="SM" size={88} gradient={['#FF6B6B', '#FFA500']} />
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink }}>Sarah M., 26</Text>
            <Badge variant="success">✓ Verified</Badge>
            <Badge variant="success">96% match</Badge>
          </View>
          <Sub>Designer · Brooklyn · Move-in May 1</Sub>
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
            {['🌅 Early bird', '✨ Tidy', '🐾 Pet-friendly', '🚭 Non-smoker'].map((t) => <Badge key={t} variant="neutral">{t}</Badge>)}
          </View>
        </View>
        <View style={{ gap: 8 }}>
          <Button label="💬 Message" onPress={() => navigation.navigate('WebMessages')} />
          <Button label="Add to group" variant="outline" onPress={() => notify('Added to your group')} />
        </View>
      </Card>

      <View style={{ flexDirection: 'row', gap: 16, marginTop: 16, flexWrap: 'wrap' }}>
        <Card style={{ flex: 1, minWidth: 280 }}>
          <H3>About</H3>
          <Text style={{ fontSize: 14, color: C.ink2, lineHeight: 22, marginTop: 8 }}>Designer at a tech startup, originally from Boston. Looking for a chill, communicative roommate who loves cooking and weekend brunches. Quiet most nights, social on weekends.</Text>
        </Card>

        <Card style={{ flex: 1, minWidth: 280 }}>
          <H3>Budget & area</H3>
          <View style={{ marginTop: 12, gap: 10 }}>
            <Row label="Budget" value="$1,500–$2,000" />
            <Row label="Move-in" value="May 1, 2026" />
            <Row label="Lease" value="12 months" />
            <Row label="Areas" value="Brooklyn · Williamsburg · Bushwick" />
          </View>
        </Card>
      </View>

      <Card style={{ marginTop: 16 }}>
        <H3>Lifestyle</H3>
        <View style={{ flexDirection: 'row', gap: 24, marginTop: 12, flexWrap: 'wrap' }}>
          <Stat label="Cleanliness" val="4/5" />
          <Stat label="Social" val="3/5" />
          <Stat label="Sleep" val="Early bird" />
          <Stat label="Work" val="Hybrid" />
          <Stat label="Pets" val="Cat 🐱" />
          <Stat label="Smoking" val="No" />
        </View>
      </Card>
    </ScrollView>
    </WebPage>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={{ fontSize: 13, color: C.ink3 }}>{label}</Text>
      <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink, flex: 1, textAlign: 'right' }}>{value}</Text>
    </View>
  );
}

function Stat({ label, val }: { label: string; val: string }) {
  return (
    <View>
      <Text style={{ fontSize: 12, color: C.ink3 }}>{label}</Text>
      <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink, marginTop: 2 }}>{val}</Text>
    </View>
  );
}
