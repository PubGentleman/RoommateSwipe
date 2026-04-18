import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';

const ACTIVE = [
  { id: '1', listing: '123 Macon St', endsIn: '3 days', impressions: '+248%', clicks: '+92' },
  { id: '2', listing: '88 Berry St', endsIn: '6 days', impressions: '+312%', clicks: '+148' },
];

const HISTORY = [
  { id: 'h1', listing: '215 Court St', when: 'Mar 22 – Apr 5', impressions: '+186%', spend: '$24' },
  { id: 'h2', listing: '123 Macon St', when: 'Feb 1 – Feb 14', impressions: '+201%', spend: '$24' },
];

export default function WebBoostManagementScreen() {
  const navigation = useNavigation<any>();
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 880, width: '100%', alignSelf: 'center' }}>
      <H2>⚡ Boosts</H2>
      <Sub>Get your listings in front of more renters</Sub>

      <Card style={{ marginTop: 20, ...(({ backgroundImage: 'linear-gradient(135deg, #FFE5E8, #FFF4E0)' } as any)) }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View>
            <Text style={{ fontSize: 13, color: C.ink2 }}>Boost credits</Text>
            <Text style={{ fontSize: 32, fontWeight: '900', color: C.ink }}>2 left</Text>
            <Text style={{ fontSize: 12, color: C.ink3 }}>Refresh on May 1</Text>
          </View>
          <Button label="Buy more" onPress={() => navigation.navigate('WebPlans')} />
        </View>
      </Card>

      <H3 style={{ marginTop: 24 }}>Active boosts</H3>
      <View style={{ marginTop: 12, gap: 10 }}>
        {ACTIVE.map((b) => (
          <Card key={b.id}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View>
                <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>{b.listing}</Text>
                <Text style={{ fontSize: 12, color: C.ink3 }}>Ends in {b.endsIn}</Text>
              </View>
              <Badge variant="success">⚡ Live</Badge>
            </View>
            <View style={{ flexDirection: 'row', gap: 24, marginTop: 12 }}>
              <View><Text style={{ fontSize: 18, fontWeight: '900', color: C.success }}>{b.impressions}</Text><Text style={{ fontSize: 11, color: C.ink3 }}>impressions</Text></View>
              <View><Text style={{ fontSize: 18, fontWeight: '900', color: C.ink }}>{b.clicks}</Text><Text style={{ fontSize: 11, color: C.ink3 }}>clicks</Text></View>
            </View>
          </Card>
        ))}
      </View>

      <H3 style={{ marginTop: 24 }}>History</H3>
      <View style={{ marginTop: 12, gap: 10 }}>
        {HISTORY.map((h) => (
          <Card key={h.id}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View>
                <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink }}>{h.listing}</Text>
                <Text style={{ fontSize: 12, color: C.ink3 }}>{h.when}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ fontSize: 14, fontWeight: '800', color: C.success }}>{h.impressions}</Text>
                <Text style={{ fontSize: 11, color: C.ink3 }}>{h.spend}</Text>
              </View>
            </View>
          </Card>
        ))}
      </View>
    </ScrollView>
    </WebPage>
  );
}
