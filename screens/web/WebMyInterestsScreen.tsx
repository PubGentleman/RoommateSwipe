import React from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, Card, Badge, Button, Avatar, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';

type Tab = 'received' | 'sent';

const RECEIVED = [
  { id: 'r1', name: 'Sarah Chen', initials: 'SC', age: 26, occ: 'Designer · Stripe', match: 92, when: '2h ago', note: "Loved your profile — coffee soon?" },
  { id: 'r2', name: 'Jordan L.', initials: 'JL', age: 25, occ: 'Engineer · Notion', match: 87, when: '5h ago', note: '' },
  { id: 'r3', name: 'Priya K.', initials: 'PK', age: 24, occ: 'PM · Linear', match: 84, when: 'Yesterday', note: 'We have very similar lifestyles!' },
];

const SENT = [
  { id: 's1', name: 'Marina S.', initials: 'MS', age: 30, occ: 'Architect', match: 89, when: '3 days ago', status: 'pending' as const },
  { id: 's2', name: 'Tom W.', initials: 'TW', age: 27, occ: 'Marketer', match: 78, when: '1 week ago', status: 'matched' as const },
];

export default function WebMyInterestsScreen() {
  const navigation = useNavigation<any>();
  const [tab, setTab] = React.useState<Tab>('received');

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, maxWidth: 980, alignSelf: 'center', width: '100%' }}>
        <H2>My Interests</H2>
        <Sub style={{ marginTop: 6, marginBottom: 20 }}>People who liked you and people you liked</Sub>

        <View style={s.tabs}>
          {(['received', 'sent'] as Tab[]).map((t) => (
            <Pressable key={t} onPress={() => setTab(t)} style={[s.tab, tab === t && s.tabActive]}>
              <Text style={[s.tabText, tab === t && s.tabTextActive]}>{t === 'received' ? `Received · ${RECEIVED.length}` : `Sent · ${SENT.length}`}</Text>
            </Pressable>
          ))}
        </View>

        <View style={s.grid}>
          {(tab === 'received' ? RECEIVED : SENT).map((p: any) => (
            <Card key={p.id} style={{ width: 'calc(50% - 8px)' as any }}>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <Avatar initials={p.initials} size={56} gradient={[C.primary, C.secondary]} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={{ fontWeight: '800', color: C.ink, fontSize: 15 }}>{p.name}, {p.age}</Text>
                    <Badge variant="primary">{p.match}% match</Badge>
                  </View>
                  <Sub style={{ marginTop: 2 }}>{p.occ}</Sub>
                  <Sub style={{ fontSize: 12, marginTop: 2 }}>{p.when}</Sub>
                </View>
              </View>

              {p.note ? (
                <View style={s.noteBox}>
                  <Sub style={{ fontStyle: 'italic', color: C.ink2 }}>"{p.note}"</Sub>
                </View>
              ) : null}

              {tab === 'received' ? (
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
                  <Button label="Pass" variant="outline" size="sm" onPress={() => notify('Passed')} />
                  <Button label="Match back" size="sm" onPress={() => notify("It's a match!")} />
                </View>
              ) : (
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
                  {p.status === 'matched' ? <Badge variant="success">Matched</Badge> : <Badge variant="warning">Awaiting reply</Badge>}
                  <Button label="View profile" size="sm" variant="outline" onPress={() => { try { navigation.navigate('WebRoommates' as any); } catch { /* no-op */ } }} />
                </View>
              )}
            </Card>
          ))}
        </View>
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.line, marginBottom: 18, gap: 24 },
  tab: { paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: C.primary },
  tabText: { color: C.ink3, fontWeight: '600' },
  tabTextActive: { color: C.primary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  noteBox: { marginTop: 12, padding: 12, backgroundColor: C.bg2, borderRadius: R.md, borderLeftWidth: 3, borderLeftColor: C.primary },
});
