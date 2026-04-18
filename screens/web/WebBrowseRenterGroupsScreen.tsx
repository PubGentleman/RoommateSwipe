import React from 'react';
import { View, Text, Pressable, StyleSheet, TextInput } from 'react-native';
import { HostShell, Card, Btn, H1, H4, Sub, Small, H } from './host/_shell';
import { notify } from './_actions';

const GROUPS = [
  { name: 'Crown Heights Crew', members: '3 members • Verified', emoji: '👥', budget: '$5,400', date: 'Apr 15', neighborhoods: ['Crown Heights', 'Bed-Stuy'], score: 94, badge: '✓', color: H.success },
  { name: 'Park Slope Squad', members: '4 members • Verified', emoji: '👥', budget: '$7,200', date: 'May 1', neighborhoods: ['Park Slope', 'Prospect Heights'], score: 87, badge: '⚡', color: H.warning },
  { name: 'Williamsburg Creatives', members: '2 members • Verified', emoji: '🎨', budget: '$4,400', date: 'Apr 30', neighborhoods: ['Williamsburg', 'Greenpoint'], score: 76, badge: '→', color: H.info },
  { name: 'Astoria Home Hunters', members: '5 members • Verified', emoji: '🏘️', budget: '$8,000', date: 'May 15', neighborhoods: ['Astoria', 'LIC'], score: 65, badge: '−', color: '#D0D0D0' },
];

const CHIPS = ['All Groups', '$2,000 - $3,000', '2-3 People', 'Move-in Apr-May', 'Verified ✓'];

export default function WebBrowseRenterGroupsScreen() {
  const [active, setActive] = React.useState('All Groups');
  const [search, setSearch] = React.useState('');

  return (
    <HostShell activeKey="WebBrowseRenterGroups">
      <View style={{ marginBottom: 32 }}>
        <H1>Browse Groups</H1>
        <Sub style={{ marginTop: 8 }}>Find qualified tenant groups to match with your listings</Sub>
      </View>

      <View style={{ marginBottom: 24 }}>
        <View style={s.search}>
          <Text style={{ fontSize: 16 }}>🔍</Text>
          <TextInput
            placeholder="Search groups by name or location..."
            placeholderTextColor={H.ink4}
            value={search}
            onChangeText={setSearch}
            style={s.searchInput}
          />
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
          {CHIPS.map((c) => (
            <Pressable key={c} onPress={() => setActive(c)} style={[s.chip, active === c && s.chipActive]}>
              <Text style={[s.chipText, active === c && { color: '#fff' }]}>{c}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={s.grid}>
        {GROUPS.map((g) => (
          <Card key={g.name} style={s.gCard}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
              <View>
                <H4 style={{ marginBottom: 6 }}>{g.name}</H4>
                <Small>{g.members}</Small>
              </View>
              <Text style={{ fontSize: 28 }}>{g.emoji}</Text>
            </View>

            <View style={s.statsBox}>
              <View style={{ flex: 1 }}>
                <Small style={{ marginBottom: 4 }}>Combined Budget</Small>
                <Text style={{ fontSize: 18, fontWeight: '800', color: H.success }}>{g.budget}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Small style={{ marginBottom: 4 }}>Move-in Date</Small>
                <Text style={{ fontSize: 18, fontWeight: '800', color: H.ink }}>{g.date}</Text>
              </View>
            </View>

            <View style={{ marginBottom: 16 }}>
              <Small style={{ marginBottom: 8 }}>Preferred Neighborhoods</Small>
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                {g.neighborhoods.map((n) => (
                  <View key={n} style={s.nbChip}><Text style={{ color: H.primaryDark, fontSize: 12, fontWeight: '600' }}>{n}</Text></View>
                ))}
              </View>
            </View>

            <View style={s.scoreRow}>
              <View>
                <Small>Match Score</Small>
                <Text style={{ fontSize: 18, fontWeight: '800', color: H.ink, marginTop: 2 }}>{g.score}%</Text>
              </View>
              <View style={[s.scoreOrb, { backgroundColor: g.color }]}>
                <Text style={{ fontSize: 18, color: '#fff' }}>{g.badge}</Text>
              </View>
            </View>

            <Btn label="Contact Group" full onPress={() => notify(`Reaching out to ${g.name}`)} />
          </Card>
        ))}
      </View>
    </HostShell>
  );
}

const s = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, height: 46, backgroundColor: H.bg, borderRadius: 12, borderWidth: 1, borderColor: H.line },
  searchInput: { flex: 1, fontSize: 14, color: H.ink, ...(({ outlineStyle: 'none' } as any)) },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: H.line, backgroundColor: H.bg },
  chipActive: { backgroundColor: H.primary, borderColor: H.primary },
  chipText: { fontSize: 12, fontWeight: '700', color: H.ink2 },
  grid: { flexDirection: 'row', gap: 24, flexWrap: 'wrap' },
  gCard: { width: 'calc(50% - 12px)' as any },
  statsBox: { flexDirection: 'row', gap: 16, padding: 16, backgroundColor: H.bg2, borderRadius: 12, marginBottom: 16 },
  nbChip: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, backgroundColor: H.primaryLight },
  scoreRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 16, borderTopWidth: 1, borderTopColor: H.lineLight, marginBottom: 16 },
  scoreOrb: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
});
