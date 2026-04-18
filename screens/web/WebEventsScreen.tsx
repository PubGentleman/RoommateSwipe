import React from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';

type Tab = 'discover' | 'mine';

const DISCOVER = [
  { id: 'e1', title: 'Williamsburg Rooftop Sunset Mixer', type: 'Social', date: 'Sat, Apr 27 · 6:30 PM', loc: 'Williamsburg, BK', host: 'Jess M.', going: 24, cap: 40, emoji: '🌇', tag: 'Trending' },
  { id: 'e2', title: 'Apartment Hunt Buddy-Up', type: 'Networking', date: 'Sun, Apr 28 · 11:00 AM', loc: 'Park Slope', host: 'Rhome Team', going: 18, cap: 30, emoji: '🏘️', tag: 'Free' },
  { id: 'e3', title: 'Roommate Speed-Match Night', type: 'Match', date: 'Wed, May 1 · 7:00 PM', loc: 'Bushwick', host: 'Alex R.', going: 36, cap: 50, emoji: '💘', tag: 'Hot' },
  { id: 'e4', title: 'Coffee + Co-working Pop-Up', type: 'Co-work', date: 'Fri, May 3 · 10:00 AM', loc: 'LIC', host: 'Marina S.', going: 9, cap: 20, emoji: '☕', tag: null },
];

const MINE = [
  { id: 'm1', title: 'Williamsburg Rooftop Sunset Mixer', date: 'Sat, Apr 27 · 6:30 PM', status: 'Going', emoji: '🌇' },
  { id: 'm2', title: 'Brunch with Future Roommates', date: 'Sun, May 12 · 11:30 AM', status: 'Maybe', emoji: '🥞' },
];

export default function WebEventsScreen() {
  const navigation = useNavigation<any>();
  const [tab, setTab] = React.useState<Tab>('discover');
  const go = (k: string, p?: any) => { try { navigation.navigate(k as any, p); } catch { /* no-op */ } };

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, maxWidth: 1100, alignSelf: 'center', width: '100%' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 18 }}>
          <View>
            <H2>Community Events</H2>
            <Sub style={{ marginTop: 6 }}>Meet roommates and renters near you</Sub>
          </View>
          <Button label="+  Create event" variant="primary" onPress={() => go('WebCreateEvent')} />
        </View>

        <View style={s.tabs}>
          <Pressable onPress={() => setTab('discover')} style={[s.tab, tab === 'discover' && s.tabActive]}>
            <Text style={[s.tabText, tab === 'discover' && s.tabTextActive]}>Discover</Text>
          </Pressable>
          <Pressable onPress={() => setTab('mine')} style={[s.tab, tab === 'mine' && s.tabActive]}>
            <Text style={[s.tabText, tab === 'mine' && s.tabTextActive]}>My events</Text>
          </Pressable>
        </View>

        {tab === 'discover' ? (
          <View style={s.grid}>
            {DISCOVER.map((e) => (
              <View key={e.id} style={s.card}>
                <Pressable onPress={() => go('WebEventDetail', { id: e.id })}>
                  <View style={s.thumb}>
                    <Text style={{ fontSize: 56 }}>{e.emoji}</Text>
                    {e.tag ? (
                      <View style={s.tagPill}>
                        <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{e.tag}</Text>
                      </View>
                    ) : null}
                  </View>
                  <View style={{ padding: 16, paddingBottom: 8 }}>
                    <Badge variant="info">{e.type}</Badge>
                    <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink, marginTop: 8 }}>{e.title}</Text>
                    <Sub style={{ marginTop: 6 }}>{e.date}</Sub>
                    <Sub style={{ marginTop: 2 }}>{e.loc} · Hosted by {e.host}</Sub>
                  </View>
                </Pressable>
                <View style={[s.cardFooter, { paddingHorizontal: 16, paddingBottom: 16 }]}>
                  <Text style={{ fontSize: 13, color: C.ink2, fontWeight: '600' }}>{e.going}/{e.cap} going</Text>
                  <Button label="RSVP" size="sm" variant="outline" onPress={() => notify('RSVP saved')} />
                </View>
              </View>
            ))}
          </View>
        ) : (
          <View style={{ gap: 12 }}>
            {MINE.map((e) => (
              <Pressable key={e.id} onPress={() => go('WebEventDetail', { id: e.id })}>
                <Card>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                    <View style={s.miniThumb}><Text style={{ fontSize: 28 }}>{e.emoji}</Text></View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>{e.title}</Text>
                      <Sub style={{ marginTop: 2 }}>{e.date}</Sub>
                    </View>
                    <Badge variant={e.status === 'Going' ? 'success' : 'warning'}>{e.status}</Badge>
                  </View>
                </Card>
              </Pressable>
            ))}
          </View>
        )}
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
  card: { width: 'calc(33.333% - 11px)' as any, backgroundColor: C.bg, borderRadius: R.lg, borderWidth: 1, borderColor: C.line, overflow: 'hidden' },
  thumb: { height: 140, backgroundColor: C.primaryLight, alignItems: 'center', justifyContent: 'center', position: 'relative' as any },
  tagPill: { position: 'absolute' as any, top: 12, right: 12, backgroundColor: C.primary, paddingHorizontal: 8, paddingVertical: 4, borderRadius: R.full },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 },
  miniThumb: { width: 56, height: 56, borderRadius: R.md, backgroundColor: C.primaryLight, alignItems: 'center', justifyContent: 'center' },
});
