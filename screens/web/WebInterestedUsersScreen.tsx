import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, Avatar, Badge, Button, H2, Sub, WebPage } from './_shell';

const ITEMS = [
  { id: '1', initials: 'SM', name: 'Sarah M.', meta: 'Designer · Brooklyn', match: 96, status: 'matched', grad: ['#FF6B6B', '#FFA500'] as [string, string] },
  { id: '2', initials: 'MR', name: 'Maya R.', meta: 'Engineer · Williamsburg', match: 92, status: 'pending', grad: ['#4ECDC4', '#5B7FFF'] as [string, string] },
  { id: '3', initials: 'EL', name: 'Ella L.', meta: 'Marketer · Bushwick', match: 89, status: 'pending', grad: ['#A855F7', '#FF6B6B'] as [string, string] },
];

export default function WebInterestedUsersScreen() {
  const navigation = useNavigation<any>();
  const [tab, setTab] = useState<'liked' | 'super'>('liked');
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 880, width: '100%', alignSelf: 'center' }}>
      <H2>People you liked</H2>
      <Sub>Your outgoing likes and super likes</Sub>

      <View style={{ flexDirection: 'row', gap: 6, marginTop: 16 }}>
        {(['liked', 'super'] as const).map((t) => (
          <Pressable key={t} style={[s.tab, tab === t && s.tabActive]} onPress={() => setTab(t)}>
            <Text style={[s.tabText, tab === t && s.tabTextActive]}>{t === 'liked' ? '💚 Likes' : '⭐ Super likes'}</Text>
          </Pressable>
        ))}
      </View>

      <View style={{ marginTop: 16, gap: 10 }}>
        {ITEMS.map((i) => (
          <View key={i.id} style={s.row}>
            <Avatar initials={i.initials} size={52} gradient={i.grad} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>{i.name}</Text>
              <Text style={{ fontSize: 13, color: C.ink3 }}>{i.meta}</Text>
            </View>
            <Badge variant="success">{i.match}%</Badge>
            {i.status === 'matched' ? <Badge variant="primary">It's a match!</Badge> : <Badge variant="neutral">Waiting</Badge>}
            <Button label="View" variant="outline" onPress={() => navigation.navigate('WebRenterProfileDetail')} />
          </View>
        ))}
      </View>
    </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  tabActive: { backgroundColor: C.primaryLight },
  tabText: { fontSize: 13, fontWeight: '600', color: C.ink3 },
  tabTextActive: { color: C.primaryDark },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12, backgroundColor: C.bg, borderWidth: 1, borderColor: C.lineLight },
});
