import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { C, R, Card, Avatar, Badge, Button, H2, Sub, WebPage } from './_shell';
import { notify } from './_actions';

const GROUPS = [
  { id: '1', name: 'Brooklyn Builders', city: 'Brooklyn', budget: '$2.8k–$3.4k', size: '3 of 4', move: 'May 1', tags: ['Quiet', 'Pet-friendly'] },
  { id: '2', name: 'Williamsburg Wave', city: 'Williamsburg', budget: '$3.0k–$3.6k', size: '2 of 3', move: 'Jun 1', tags: ['Social', 'Creative'] },
  { id: '3', name: 'Astoria Crew', city: 'Astoria, Queens', budget: '$2.4k–$2.9k', size: '2 of 4', move: 'May 15', tags: ['LGBTQ+', 'Foodie'] },
  { id: '4', name: 'LIC Loft', city: 'Long Island City', budget: '$3.2k–$3.8k', size: '3 of 4', move: 'Jun 1', tags: ['Modern', 'Gym'] },
];

export default function WebOpenGroupsScreen() {
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 1080, width: '100%', alignSelf: 'center' }}>
      <H2>Open groups</H2>
      <Sub>Groups accepting new members right now</Sub>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: 20 }}>
        {GROUPS.map((g) => (
          <Card key={g.id} style={s.card}>
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <Avatar initials={g.name.split(' ').map((w) => w[0]).join('').slice(0, 2)} size={48} gradient={['#FF6B6B', '#4ECDC4']} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '700', color: C.ink }}>{g.name}</Text>
                <Text style={{ fontSize: 13, color: C.ink3 }}>{g.city} · {g.budget}</Text>
              </View>
              <Badge variant="success">{g.size}</Badge>
            </View>
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 12, flexWrap: 'wrap' }}>
              {g.tags.map((t) => <Badge key={t} variant="neutral">{t}</Badge>)}
              <Badge variant="info">Move in {g.move}</Badge>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
              <Button label="Request to join" onPress={() => notify(`Request sent to ${g.name}`)} />
              <Button label="View" variant="outline" onPress={() => notify(`Opening ${g.name}`)} />
            </View>
          </Card>
        ))}
      </View>
    </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  card: { width: '48.5%', marginBottom: 14 },
});
