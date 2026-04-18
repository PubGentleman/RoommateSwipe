import React from 'react';
import { View, Text, ScrollView, StyleSheet, Switch } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, Card, Badge, Button, H2, Sub, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';

const SEARCHES = [
  { id: '1', name: 'Bed-Stuy 2BR', criteria: 'Bed-Stuy · 2BR · Under $2,000', alerts: true, newMatches: 3 },
  { id: '2', name: 'Williamsburg loft', criteria: 'Williamsburg · 1BR · $2k-$2.5k · Pet-friendly', alerts: true, newMatches: 1 },
  { id: '3', name: 'Park Slope vibes', criteria: 'Park Slope · 1BR · Pre-war', alerts: false, newMatches: 0 },
];

export default function WebSavedSearchesScreen() {
  const navigation = useNavigation<any>();
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 880, width: '100%', alignSelf: 'center' }}>
      <H2>Saved searches</H2>
      <Sub>Get notified when new listings match your filters</Sub>

      <View style={{ marginTop: 20, gap: 12 }}>
        {SEARCHES.map((q) => (
          <Card key={q.id}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <Text style={{ fontSize: 16, fontWeight: '700', color: C.ink }}>{q.name}</Text>
                  {q.newMatches > 0 ? <Badge variant="success">{q.newMatches} new</Badge> : null}
                </View>
                <Text style={{ fontSize: 13, color: C.ink3, marginTop: 4 }}>{q.criteria}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Switch value={q.alerts} onValueChange={() => {}} />
                <Text style={{ fontSize: 11, color: C.ink3, marginTop: 4 }}>Alerts</Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
              <Button label="View results" variant="outline" onPress={() => navigation.navigate('WebExplore')} />
              <Button label="Edit" variant="ghost" onPress={() => notify(`Edit "${s.name}"`)} />
              <Button label="Delete" variant="ghost" onPress={() => { if (confirmAction(`Delete "${s.name}"?`)) notify('Saved search deleted'); }} />
            </View>
          </Card>
        ))}
      </View>
    </ScrollView>
    </WebPage>
  );
}
