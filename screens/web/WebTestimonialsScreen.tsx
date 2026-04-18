import React from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, Card, Badge, Button, Avatar, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';

type Tab = 'received' | 'written';

const RECEIVED = [
  { id: 'r1', name: 'Sarah Chen', initials: 'SC', when: '2 weeks ago', text: 'Lived with Alex for 8 months — cleanest, most considerate roommate I\'ve had. Communicates well and respects shared spaces. 10/10.', status: 'visible' as const },
  { id: 'r2', name: 'Marina S.', initials: 'MS', when: '1 month ago', text: 'Wonderful person to share a place with. Quiet, organized, paid rent on time, always.', status: 'pending' as const },
  { id: 'r3', name: 'Tom W.', initials: 'TW', when: '3 months ago', text: 'Solid roommate. We had different schedules but it worked out — respectful of quiet hours.', status: 'visible' as const },
];

const WRITTEN = [
  { id: 'w1', name: 'Jordan L.', initials: 'JL', when: 'Last week', text: 'Lived together for a year — Jordan is a true gem. Super tidy and easy to talk to about anything.' },
  { id: 'w2', name: 'Priya K.', initials: 'PK', when: '2 months ago', text: 'Great roommate energy. Made the apartment feel like home.' },
];

export default function WebTestimonialsScreen() {
  const navigation = useNavigation<any>();
  const [tab, setTab] = React.useState<Tab>('received');

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, maxWidth: 880, alignSelf: 'center', width: '100%' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 18 }}>
          <View>
            <H2>Testimonials</H2>
            <Sub style={{ marginTop: 6 }}>Roommate references that boost your trust score</Sub>
          </View>
          <Button label="+  Write testimonial" onPress={() => { try { navigation.navigate('WebWriteTestimonial' as any); } catch { /* no-op */ } }} />
        </View>

        <View style={s.statRow}>
          <Stat label="Received" value="3" />
          <Stat label="Visible" value="2" />
          <Stat label="Pending approval" value="1" tone={C.warning} />
          <Stat label="Written by you" value="2" />
        </View>

        <View style={s.tabs}>
          {(['received', 'written'] as Tab[]).map((t) => (
            <Pressable key={t} onPress={() => setTab(t)} style={[s.tab, tab === t && s.tabActive]}>
              <Text style={[s.tabText, tab === t && s.tabTextActive]}>{t === 'received' ? 'Received' : 'Written'}</Text>
            </Pressable>
          ))}
        </View>

        {tab === 'received' ? (
          <View style={{ gap: 14 }}>
            {RECEIVED.map((r) => (
              <Card key={r.id}>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <Avatar initials={r.initials} size={48} />
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text style={{ fontWeight: '700', color: C.ink }}>{r.name}</Text>
                      <Sub style={{ fontSize: 12 }}>· {r.when}</Sub>
                      {r.status === 'pending' ? <Badge variant="warning">Pending</Badge> : <Badge variant="success">Visible</Badge>}
                    </View>
                    <Sub style={{ marginTop: 8, lineHeight: 21, color: C.ink2 }}>{r.text}</Sub>
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                      {r.status === 'pending' ? (
                        <>
                          <Button label="Approve" size="sm" onPress={() => notify('Testimonial approved')} />
                          <Button label="Hide" size="sm" variant="outline" onPress={() => notify('Testimonial hidden')} />
                        </>
                      ) : (
                        <Button label={r.status === 'visible' ? 'Hide from profile' : 'Show on profile'} size="sm" variant="outline" onPress={() => notify('Visibility updated')} />
                      )}
                    </View>
                  </View>
                </View>
              </Card>
            ))}
          </View>
        ) : (
          <View style={{ gap: 14 }}>
            {WRITTEN.map((w) => (
              <Card key={w.id}>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <Avatar initials={w.initials} size={48} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '700', color: C.ink }}>For {w.name} <Text style={{ color: C.ink4, fontWeight: '500', fontSize: 13 }}>· {w.when}</Text></Text>
                    <Sub style={{ marginTop: 8, lineHeight: 21, color: C.ink2 }}>{w.text}</Sub>
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                      <Button label="Edit" size="sm" variant="outline" onPress={() => notify('Edit')} />
                      <Button label="Delete" size="sm" variant="ghost" onPress={() => notify('Deleted')} />
                    </View>
                  </View>
                </View>
              </Card>
            ))}
          </View>
        )}
      </ScrollView>
    </WebPage>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <View style={s.stat}>
      <Text style={{ fontSize: 22, fontWeight: '800', color: tone ?? C.ink }}>{value}</Text>
      <Sub style={{ fontSize: 12, marginTop: 2 }}>{label}</Sub>
    </View>
  );
}

const s = StyleSheet.create({
  statRow: { flexDirection: 'row', gap: 12, marginBottom: 18, flexWrap: 'wrap' },
  stat: { flex: 1, minWidth: 140, backgroundColor: C.bg, padding: 14, borderRadius: R.md, borderWidth: 1, borderColor: C.line },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.line, marginBottom: 18, gap: 24 },
  tab: { paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: C.primary },
  tabText: { color: C.ink3, fontWeight: '600' },
  tabTextActive: { color: C.primary },
});
