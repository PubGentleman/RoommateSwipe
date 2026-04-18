import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { C, Avatar, Badge, Button, H2, Sub, WebPage } from './_shell';
import { notify } from './_actions';

const APPS = [
  { id: '1', name: 'Sarah M.', listing: '123 Macon St', match: 96, status: 'new', when: '2h', initials: 'SM', grad: ['#FF6B6B', '#FFA500'] as [string, string] },
  { id: '2', name: 'The Brooklyn Crew (3)', listing: '88 Berry St', match: 91, status: 'new', when: '5h', initials: 'BC', grad: ['#4ECDC4', '#5B7FFF'] as [string, string] },
  { id: '3', name: 'Maya R.', listing: '123 Macon St', match: 88, status: 'reviewing', when: '1d', initials: 'MR', grad: ['#A855F7', '#FF6B6B'] as [string, string] },
  { id: '4', name: 'Ella L.', listing: '215 Court St', match: 84, status: 'accepted', when: '2d', initials: 'EL', grad: ['#3ECF8E', '#4ECDC4'] as [string, string] },
  { id: '5', name: 'Jess K.', listing: '88 Berry St', match: 78, status: 'declined', when: '3d', initials: 'JK', grad: ['#FFA500', '#FF6B6B'] as [string, string] },
];

const TABS = ['all', 'new', 'reviewing', 'accepted', 'declined'] as const;

export default function WebApplicationsScreen() {
  const [tab, setTab] = useState<typeof TABS[number]>('all');
  const filtered = tab === 'all' ? APPS : APPS.filter((a) => a.status === tab);
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 980, width: '100%', alignSelf: 'center' }}>
      <H2>Applications</H2>
      <Sub>Manage incoming inquiries across all listings</Sub>

      <View style={{ flexDirection: 'row', gap: 6, marginTop: 16 }}>
        {TABS.map((t) => (
          <Pressable key={t} style={[s.tab, tab === t && s.tabActive]} onPress={() => setTab(t)}>
            <Text style={[s.tabText, tab === t && s.tabTextActive]}>{t.charAt(0).toUpperCase() + t.slice(1)}</Text>
          </Pressable>
        ))}
      </View>

      <View style={{ marginTop: 16, gap: 10 }}>
        {filtered.map((a) => (
          <View key={a.id} style={s.row}>
            <Avatar initials={a.initials} size={48} gradient={a.grad} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>{a.name}</Text>
              <Text style={{ fontSize: 12, color: C.ink3 }}>{a.listing} · {a.when} ago</Text>
            </View>
            <Badge variant="success">{a.match}%</Badge>
            <Badge variant={a.status === 'new' ? 'primary' : a.status === 'accepted' ? 'success' : a.status === 'declined' ? 'error' : 'warning'}>{a.status}</Badge>
            <Button label="Open" variant="outline" size="sm" onPress={() => notify(`Opening application for ${a.listing}`)} />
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
