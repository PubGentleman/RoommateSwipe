import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, Card, Avatar, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';

const MEMBERS = [
  { id: '1', name: 'You', initials: 'YO', role: 'Admin', online: true, gradient: ['#FF6B6B', '#FFA500'] as [string, string] },
  { id: '2', name: 'Sarah M.', initials: 'SM', role: 'Member', online: true, gradient: ['#4ECDC4', '#5B7FFF'] as [string, string] },
  { id: '3', name: 'Maya R.', initials: 'MR', role: 'Member', online: false, gradient: ['#A855F7', '#FF6B6B'] as [string, string] },
];

const SHORTLIST = [
  { id: '1', addr: '123 Macon St', neigh: 'Bed-Stuy', price: '$3,200/mo', votes: 3 },
  { id: '2', addr: '88 Berry St', neigh: 'Williamsburg', price: '$3,450/mo', votes: 2 },
  { id: '3', addr: '215 Court St', neigh: 'Cobble Hill', price: '$3,000/mo', votes: 1 },
];

const TOURS = [
  { id: '1', addr: '123 Macon St', when: 'Sat, Apr 20 · 11:00 AM', rsvp: '3 going' },
];

export default function WebMyGroupScreen() {
  const navigation = useNavigation<any>();
  const [tab, setTab] = useState<'overview' | 'chat' | 'shortlist' | 'tours'>('overview');
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 1080, width: '100%', alignSelf: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <View>
          <Text style={{ fontSize: 13, color: C.ink3 }}>Your active group</Text>
          <H2>The Brooklyn Crew</H2>
          <Sub>Brooklyn · $3,000–$3,500 · Move-in May 1</Sub>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button label="Invite" variant="outline" onPress={() => notify('Invite link copied to clipboard')} />
          <Button label="Settings" variant="outline" onPress={() => navigation.navigate('WebGroupSetup')} />
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 6, marginBottom: 16 }}>
        {(['overview', 'chat', 'shortlist', 'tours'] as const).map((t) => (
          <Pressable key={t} style={[s.tab, tab === t && s.tabActive]} onPress={() => setTab(t)}>
            <Text style={[s.tabText, tab === t && s.tabTextActive]}>{t === 'overview' ? 'Overview' : t === 'chat' ? 'Group chat' : t === 'shortlist' ? 'Shortlist' : 'Tours'}</Text>
          </Pressable>
        ))}
      </View>

      <Card style={{ marginBottom: 16 }}>
        <H3>Members</H3>
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 12, flexWrap: 'wrap' }}>
          {MEMBERS.map((m) => (
            <View key={m.id} style={{ alignItems: 'center', width: 96 }}>
              <View style={{ position: 'relative' }}>
                <Avatar initials={m.initials} size={56} gradient={m.gradient} />
                {m.online ? <View style={s.onlineDot} /> : null}
              </View>
              <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink, marginTop: 6 }}>{m.name}</Text>
              <Text style={{ fontSize: 11, color: C.ink3 }}>{m.role}</Text>
            </View>
          ))}
          <Pressable style={s.addMember}>
            <Text style={{ fontSize: 28, color: C.ink3 }}>+</Text>
            <Text style={{ fontSize: 11, color: C.ink3, marginTop: 4 }}>Invite</Text>
          </Pressable>
        </View>
      </Card>

      <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>
        <Card style={{ flex: 1, minWidth: 320 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <H3>Apartment shortlist</H3>
            <Text style={{ fontSize: 12, color: C.ink3 }}>{SHORTLIST.length} listings</Text>
          </View>
          {SHORTLIST.map((l) => (
            <View key={l.id} style={s.row}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink }}>{l.addr}</Text>
                <Text style={{ fontSize: 12, color: C.ink3 }}>{l.neigh} · {l.price}</Text>
              </View>
              <Badge variant="success">{l.votes} 👍</Badge>
            </View>
          ))}
          <Button label="Add listing" variant="outline" onPress={() => navigation.navigate('WebExplore')} style={{ marginTop: 12 }} />
        </Card>

        <Card style={{ flex: 1, minWidth: 320 }}>
          <H3>Upcoming tours</H3>
          {TOURS.map((t) => (
            <View key={t.id} style={s.row}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink }}>{t.addr}</Text>
                <Text style={{ fontSize: 12, color: C.ink3 }}>{t.when}</Text>
              </View>
              <Badge variant="info">{t.rsvp}</Badge>
            </View>
          ))}
          <Button label="Schedule a tour" variant="outline" onPress={() => notify('Tour request sent')} style={{ marginTop: 12 }} />
        </Card>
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
  onlineDot: { position: 'absolute', bottom: 0, right: 0, width: 14, height: 14, borderRadius: 7, backgroundColor: C.success, borderWidth: 2, borderColor: '#fff' },
  addMember: { width: 96, height: 96, borderRadius: R.md, borderWidth: 1, borderColor: C.line, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.lineLight, gap: 12 },
});
