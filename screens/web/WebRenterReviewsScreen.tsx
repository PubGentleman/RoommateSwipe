import React from 'react';
import { View, Text, ScrollView, StyleSheet, TextInput, Pressable } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { C, R, Card, Badge, Button, Avatar, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';

type Tab = 'received' | 'pending' | 'written';

const RECEIVED = [
  { id: 'r1', name: 'Sarah Chen', initials: 'SC', listing: '2BR · Williamsburg', when: '2 weeks ago', stars: 5, breakdown: { Cleanliness: 5, Communication: 5, 'Paid on time': 5, Respectfulness: 5 }, text: 'Sarah was a fantastic tenant. Always paid on time, kept the place spotless, and communicated clearly about everything.' },
  { id: 'r2', name: 'Alex R.', initials: 'AR', listing: 'Studio · LIC', when: '1 month ago', stars: 4, breakdown: { Cleanliness: 4, Communication: 5, 'Paid on time': 5, Respectfulness: 4 }, text: 'Great tenant overall. Minor issues with parking but very responsive when raised.' },
];

const PENDING = [
  { id: 'p1', name: 'Marcus J.', initials: 'MJ', listing: '3BR · Park Slope', moveOut: 'Moved out Apr 5, 2026' },
  { id: 'p2', name: 'Priya K.', initials: 'PK', listing: '1BR · Astoria', moveOut: 'Moved out Mar 28, 2026' },
];

const CRITERIA = ['Cleanliness', 'Communication', 'Paid on time', 'Respectfulness'];

export default function WebRenterReviewsScreen() {
  const [tab, setTab] = React.useState<Tab>('received');
  const [editing, setEditing] = React.useState<string | null>(null);
  const [scores, setScores] = React.useState<Record<string, number>>({});
  const [text, setText] = React.useState('');

  const setScore = (k: string, v: number) => setScores({ ...scores, [k]: v });

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, maxWidth: 980, alignSelf: 'center', width: '100%' }}>
        <H2>Renter reviews</H2>
        <Sub style={{ marginTop: 6, marginBottom: 20 }}>Build trust by reviewing past tenants — they'll do the same for you</Sub>

        <View style={s.summary}>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ fontSize: 38, fontWeight: '800', color: C.ink }}>4.8</Text>
            <Stars value={5} />
            <Sub style={{ fontSize: 12, marginTop: 4 }}>Avg rating · 12 reviews</Sub>
          </View>
          <View style={{ flex: 2, gap: 6 }}>
            {[5, 4, 3, 2, 1].map((n) => (
              <View key={n} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ width: 16, fontSize: 12, color: C.ink3 }}>{n}★</Text>
                <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: C.bg3 }}>
                  <View style={{ height: '100%', borderRadius: 3, backgroundColor: C.warning, width: `${[80, 12, 5, 2, 1][5 - n]}%` as any }} />
                </View>
                <Text style={{ width: 24, fontSize: 12, color: C.ink3, textAlign: 'right' }}>{[10, 1, 1, 0, 0][5 - n]}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={s.tabs}>
          {([
            { k: 'received' as Tab, label: `Received · ${RECEIVED.length}` },
            { k: 'pending' as Tab, label: `Pending · ${PENDING.length}` },
            { k: 'written' as Tab, label: 'Written by you' },
          ]).map((t) => (
            <Pressable key={t.k} onPress={() => setTab(t.k)} style={[s.tab, tab === t.k && s.tabActive]}>
              <Text style={[s.tabText, tab === t.k && s.tabTextActive]}>{t.label}</Text>
            </Pressable>
          ))}
        </View>

        {tab === 'received' && (
          <View style={{ gap: 14 }}>
            {RECEIVED.map((r) => (
              <Card key={r.id}>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <Avatar initials={r.initials} size={48} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '700', color: C.ink }}>{r.name}</Text>
                    <Sub style={{ fontSize: 12 }}>{r.listing} · {r.when}</Sub>
                    <View style={{ marginTop: 6 }}><Stars value={r.stars} /></View>
                    <Sub style={{ marginTop: 12, color: C.ink2, lineHeight: 21 }}>{r.text}</Sub>
                    <View style={s.bdRow}>
                      {Object.entries(r.breakdown).map(([k, v]) => (
                        <View key={k} style={s.bdItem}>
                          <Sub style={{ fontSize: 11, color: C.ink3 }}>{k}</Sub>
                          <Stars value={v} size={12} />
                        </View>
                      ))}
                    </View>
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                      <Button label="Reply" size="sm" variant="outline" onPress={() => notify('Reply')} />
                      <Button label="Report" size="sm" variant="ghost" onPress={() => notify('Reported')} />
                    </View>
                  </View>
                </View>
              </Card>
            ))}
          </View>
        )}

        {tab === 'pending' && (
          <View style={{ gap: 14 }}>
            {PENDING.map((p) => (
              <Card key={p.id}>
                {editing === p.id ? (
                  <View>
                    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 14 }}>
                      <Avatar initials={p.initials} size={44} />
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontWeight: '700', color: C.ink }}>Reviewing {p.name}</Text>
                        <Sub style={{ fontSize: 12 }}>{p.listing}</Sub>
                      </View>
                    </View>
                    <View style={{ gap: 10 }}>
                      {CRITERIA.map((c) => (
                        <View key={c} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                          <Text style={{ color: C.ink2, fontWeight: '600' }}>{c}</Text>
                          <View style={{ flexDirection: 'row', gap: 4 }}>
                            {[1, 2, 3, 4, 5].map((n) => (
                              <Pressable key={n} onPress={() => setScore(c, n)}>
                                <Feather name="star" size={20} color={(scores[c] ?? 0) >= n ? C.warning : C.bg3} />
                              </Pressable>
                            ))}
                          </View>
                        </View>
                      ))}
                    </View>
                    <TextInput value={text} onChangeText={setText} multiline placeholder="Share your experience as their host…" placeholderTextColor={C.ink4} style={[s.input, { minHeight: 110, textAlignVertical: 'top' as any, marginTop: 14 }]} />
                    <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
                      <Button label="Cancel" variant="outline" size="sm" onPress={() => setEditing(null)} />
                      <Button label="Submit review" size="sm" onPress={() => { setEditing(null); setScores({}); setText(''); notify('Review submitted'); }} />
                    </View>
                  </View>
                ) : (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <Avatar initials={p.initials} size={44} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: '700', color: C.ink }}>{p.name}</Text>
                      <Sub style={{ fontSize: 12 }}>{p.listing} · {p.moveOut}</Sub>
                    </View>
                    <Button label="Write review" size="sm" onPress={() => setEditing(p.id)} />
                  </View>
                )}
              </Card>
            ))}
          </View>
        )}

        {tab === 'written' && (
          <Card>
            <View style={{ alignItems: 'center', paddingVertical: 32 }}>
              <Feather name="edit-3" size={32} color={C.ink4} />
              <Text style={{ marginTop: 10, fontWeight: '700', color: C.ink }}>No reviews written yet</Text>
              <Sub style={{ marginTop: 4 }}>Reviews you write of past tenants will appear here</Sub>
            </View>
          </Card>
        )}
      </ScrollView>
    </WebPage>
  );
}

function Stars({ value, size = 16 }: { value: number; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Feather key={n} name="star" size={size} color={n <= value ? C.warning : C.bg3} />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  summary: { flexDirection: 'row', alignItems: 'center', gap: 24, padding: 22, backgroundColor: C.bg, borderRadius: R.lg, borderWidth: 1, borderColor: C.line, marginBottom: 18 },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.line, marginBottom: 18, gap: 24 },
  tab: { paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: C.primary },
  tabText: { color: C.ink3, fontWeight: '600' },
  tabTextActive: { color: C.primary },
  bdRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 14, padding: 12, backgroundColor: C.bg2, borderRadius: R.md },
  bdItem: { minWidth: 130 },
  input: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff', fontSize: 14, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
});
