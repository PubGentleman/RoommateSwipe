import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, TextInput } from 'react-native';
import { A, R, AgentShell, Card, H1, H4, Sub, Small, Badge, Btn, Avatar } from './_shell';

const RENTERS = [
  { i: 'AK', n: 'Alex K.', age: 27, role: 'Designer', area: 'Brooklyn', budget: '$1,800', match: 94, c: '#FF6B6B', tags: ['Quiet', 'Pets ok', 'Clean'] },
  { i: 'JT', n: 'Jordan T.', age: 29, role: 'Engineer', area: 'Queens', budget: '$2,000', match: 91, c: '#4ECDC4', tags: ['Social', 'Cooks'] },
  { i: 'MR', n: 'Maya R.', age: 26, role: 'Marketing', area: 'Brooklyn', budget: '$1,750', match: 88, c: '#FFA500', tags: ['Quiet', 'Plants'] },
  { i: 'NK', n: 'Nora K.', age: 30, role: 'Doctor', area: 'Manhattan', budget: '$2,200', match: 86, c: '#A855F7', tags: ['Clean', 'Pets ok'] },
  { i: 'TC', n: 'Tara C.', age: 25, role: 'Writer', area: 'Brooklyn', budget: '$1,600', match: 84, c: '#5B7FFF', tags: ['Creative'] },
  { i: 'SR', n: 'Sam R.', age: 28, role: 'Architect', area: 'Brooklyn', budget: '$2,100', match: 82, c: '#3ECF8E', tags: ['Tidy', 'Coffee'] },
  { i: 'EL', n: 'Eli L.', age: 31, role: 'PM', area: 'Queens', budget: '$1,900', match: 79, c: '#FF6B6B', tags: ['Yoga', 'Quiet'] },
  { i: 'PA', n: 'Priya A.', age: 27, role: 'Founder', area: 'Brooklyn', budget: '$2,400', match: 77, c: '#4ECDC4', tags: ['Hosts', 'Social'] },
  { i: 'OL', n: 'Omar L.', age: 26, role: 'Teacher', area: 'Bronx', budget: '$1,500', match: 75, c: '#FFA500', tags: ['Calm', 'Reads'] },
];

const AREAS = ['All areas', 'Brooklyn', 'Manhattan', 'Queens', 'Bronx'];
const BUDGET = ['Any budget', '$1,500-$1,800', '$1,800-$2,200', '$2,200+'];

export default function WebAgentBrowseRentersScreen() {
  const [area, setArea] = useState('All areas');
  const [budget, setBudget] = useState('Any budget');
  return (
    <AgentShell activeKey="WebAgentBrowseRenters">
      <View style={s.headerRow}>
        <View style={{ flex: 1 }}>
          <H1>Browse Renters</H1>
          <Sub style={{ marginTop: 8 }}>Discover renters who match your active groups.</Sub>
        </View>
        <Btn label="↑ Invite to group" />
      </View>

      <View style={s.filterCard}>
        <TextInput
          placeholder="🔍 Search by name, neighborhood, or interest"
          placeholderTextColor={A.ink4}
          style={s.search}
        />
        <View style={s.filterRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.filterLabel}>AREA</Text>
            <View style={s.chipRow}>
              {AREAS.map((a) => (
                <Chip key={a} label={a} active={area === a} onPress={() => setArea(a)} />
              ))}
            </View>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.filterLabel}>BUDGET</Text>
            <View style={s.chipRow}>
              {BUDGET.map((b) => (
                <Chip key={b} label={b} active={budget === b} onPress={() => setBudget(b)} />
              ))}
            </View>
          </View>
        </View>
      </View>

      <View style={s.subHeader}>
        <H4>{RENTERS.length} renters · sorted by match</H4>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Btn label="⊞ Grid" variant="outline" size="sm" />
          <Btn label="⊟ List" variant="outline" size="sm" />
        </View>
      </View>

      <View style={s.grid}>
        {RENTERS.map((r) => (
          <Card key={r.i} style={s.tile}>
            <View style={{ alignItems: 'center', marginBottom: 12 }}>
              <Avatar initials={r.i} size={64} color={r.c} />
              <View style={{ marginTop: 8 }}>
                <Badge variant="success">{r.match}% match</Badge>
              </View>
            </View>
            <H4 style={{ textAlign: 'center' }}>{r.n}, {r.age}</H4>
            <Small style={{ textAlign: 'center', marginTop: 2 }}>{r.role} · {r.area}</Small>
            <Small style={{ textAlign: 'center', marginTop: 2, color: A.success, fontWeight: '700' }}>{r.budget}/mo budget</Small>
            <View style={s.tagRow}>
              {r.tags.map((t) => (
                <View key={t} style={s.tag}>
                  <Text style={{ fontSize: 11, color: A.ink3, fontWeight: '600' }}>{t}</Text>
                </View>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 14 }}>
              <Btn label="Profile" variant="outline" size="sm" style={{ flex: 1 }} />
              <Btn label="Invite" size="sm" style={{ flex: 1 }} />
            </View>
          </Card>
        ))}
      </View>
    </AgentShell>
  );
}

function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: A.line, backgroundColor: A.bg },
        active && { backgroundColor: A.primary, borderColor: A.primary },
      ]}
    >
      <Text style={{ fontSize: 12, fontWeight: '600', color: active ? '#fff' : A.ink2 }}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 24 },
  filterCard: { padding: 20, backgroundColor: A.bg, borderRadius: R.lg, borderWidth: 1, borderColor: A.line, marginBottom: 24 },
  search: {
    paddingHorizontal: 14, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: A.line,
    backgroundColor: A.bg2, fontSize: 14, color: A.ink, marginBottom: 16,
    ...(({ outlineStyle: 'none' } as any)),
  },
  filterRow: { flexDirection: 'row', gap: 24 },
  filterLabel: { fontSize: 11, fontWeight: '700', color: A.ink3, letterSpacing: 0.6, marginBottom: 8 },
  chipRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  subHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  tile: { width: 'calc(33.333% - 11px)' as any, padding: 18 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center', marginTop: 10 },
  tag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: A.bg2, borderWidth: 1, borderColor: A.line },
});
