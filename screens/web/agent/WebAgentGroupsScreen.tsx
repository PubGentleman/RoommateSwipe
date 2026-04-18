import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { A, R, AgentShell, Card, H1, H4, Sub, Small, Badge, Btn, Avatar, ProgressBar } from './_shell';

type Stage = 'assembling' | 'invited' | 'active';

const GROUPS: { name: string; emoji: string; stage: Stage; size: number; cap: number; budget: string; loc: string; match?: number; note?: string; members: { i: string; c: string }[] }[] = [
  { name: 'Brooklyn Bunch', emoji: '🏠', stage: 'assembling', size: 2, cap: 4, budget: '$1,800-$2,200', loc: 'Crown Heights, Bed-Stuy', members: [{ i: 'AK', c: '#FF6B6B' }, { i: 'JT', c: '#4ECDC4' }], note: 'Need 2 more renters' },
  { name: 'Queens Quartet', emoji: '🌆', stage: 'assembling', size: 1, cap: 3, budget: '$1,400-$1,700', loc: 'Astoria, Long Island City', members: [{ i: 'MR', c: '#FFA500' }], note: 'Need 2 more renters' },
  { name: 'Williamsburg Creatives', emoji: '🎨', stage: 'invited', size: 3, cap: 4, budget: '$2,200-$2,800', loc: 'Williamsburg', members: [{ i: 'NK', c: '#A855F7' }, { i: 'TC', c: '#5B7FFF' }, { i: 'SR', c: '#3ECF8E' }], match: 82, note: '8 invites sent · 5 pending' },
  { name: 'Park Slope Squad', emoji: '🌳', stage: 'invited', size: 4, cap: 4, budget: '$2,000-$2,400', loc: 'Park Slope', members: [{ i: 'AB', c: '#3ECF8E' }, { i: 'JT', c: '#FFA500' }, { i: 'KP', c: '#5B7FFF' }, { i: 'LM', c: '#A855F7' }], match: 87, note: '4 invites sent · awaiting reply' },
  { name: 'Astoria Home Hunters', emoji: '🏘️', stage: 'invited', size: 4, cap: 5, budget: '$1,600-$2,000', loc: 'Astoria', members: [{ i: 'RD', c: '#3ECF8E' }, { i: 'DV', c: '#FFA500' }, { i: 'CV', c: '#5B7FFF' }, { i: 'VN', c: '#3ECF8E' }], match: 76, note: 'Tour scheduled Sat' },
  { name: 'Crown Heights Crew', emoji: '🏙️', stage: 'active', size: 3, cap: 3, budget: '$1,800', loc: 'Crown Heights', members: [{ i: 'EB', c: '#FF6B6B' }, { i: 'SR', c: '#4ECDC4' }, { i: 'MR', c: '#FFA500' }], match: 92, note: 'Lease in review · $3,600 commission' },
  { name: 'Bed-Stuy Trio', emoji: '🌆', stage: 'active', size: 3, cap: 3, budget: '$1,950', loc: 'Bed-Stuy', members: [{ i: 'NM', c: '#5B7FFF' }, { i: 'PA', c: '#A855F7' }, { i: 'EL', c: '#3ECF8E' }], match: 89, note: 'Touring this week' },
  { name: 'Prospect Pals', emoji: '🌳', stage: 'active', size: 4, cap: 4, budget: '$2,100', loc: 'Prospect Heights', members: [{ i: 'OL', c: '#FFA500' }, { i: 'YR', c: '#FF6B6B' }, { i: 'ZK', c: '#4ECDC4' }, { i: 'WS', c: '#5B7FFF' }], match: 84, note: 'Application submitted' },
];

const COLS: { key: Stage; label: string; tint: string }[] = [
  { key: 'assembling', label: 'Assembling', tint: A.info },
  { key: 'invited', label: 'Invited', tint: A.warning },
  { key: 'active', label: 'Active', tint: A.success },
];

export default function WebAgentGroupsScreen() {
  const [filter, setFilter] = useState<'all' | 'week' | 'month'>('all');
  return (
    <AgentShell activeKey="WebAgentGroups">
      <View style={s.headerRow}>
        <View style={{ flex: 1 }}>
          <H1>My Groups</H1>
          <Sub style={{ marginTop: 8 }}>Manage your renter groups across the pipeline.</Sub>
        </View>
        <Btn label="+ New Group" />
      </View>

      <View style={s.filterRow}>
        {(['all', 'week', 'month'] as const).map((f) => (
          <Pressable key={f} style={[s.filterBtn, filter === f && s.filterBtnActive]} onPress={() => setFilter(f)}>
            <Text style={[s.filterText, filter === f && s.filterTextActive]}>
              {f === 'all' ? 'All Groups' : f === 'week' ? 'This Week' : 'This Month'}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={s.kanban}>
        {COLS.map((col) => {
          const items = GROUPS.filter((g) => g.stage === col.key);
          return (
            <View key={col.key} style={s.col}>
              <View style={s.colHeader}>
                <View style={[s.colDot, { backgroundColor: col.tint }]} />
                <Text style={s.colTitle}>{col.label}</Text>
                <View style={[s.colCount, { backgroundColor: col.tint + '22' }]}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: col.tint }}>{items.length}</Text>
                </View>
              </View>
              <View style={{ gap: 12 }}>
                {items.map((g) => (
                  <Card key={g.name} style={{ padding: 16 }}>
                    <View style={s.gHeader}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 18 }}>{g.emoji}</Text>
                        <H4 style={{ marginTop: 4 }}>{g.name}</H4>
                      </View>
                      <Badge variant={col.key === 'active' ? 'success' : col.key === 'invited' ? 'warning' : 'info'}>
                        {g.size}/{g.cap}
                      </Badge>
                    </View>

                    <View style={{ flexDirection: 'row', marginTop: 10, marginBottom: 10 }}>
                      {g.members.map((m, i) => (
                        <Avatar
                          key={i}
                          initials={m.i}
                          size={28}
                          color={m.c}
                          style={{ marginRight: -6, borderWidth: 2, borderColor: '#fff' }}
                        />
                      ))}
                    </View>

                    <Small style={{ marginBottom: 4 }}>📍 {g.loc}</Small>
                    <Small style={{ marginBottom: 10 }}>💰 {g.budget}/mo</Small>

                    {g.match ? (
                      <View style={{ marginBottom: 10 }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                          <Text style={{ fontSize: 11, color: A.ink3, fontWeight: '600' }}>Property Match</Text>
                          <Text style={{ fontSize: 11, color: A.success, fontWeight: '700' }}>{g.match}%</Text>
                        </View>
                        <ProgressBar pct={g.match} h={5} />
                      </View>
                    ) : null}

                    {g.note ? (
                      <View style={s.noteBox}>
                        <Text style={{ fontSize: 11, color: A.ink2, fontWeight: '600' }}>{g.note}</Text>
                      </View>
                    ) : null}

                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                      <Btn label="Manage" variant="outline" size="sm" style={{ flex: 1 }} />
                      <Btn label={col.key === 'assembling' ? 'Add' : col.key === 'invited' ? 'Nudge' : 'Tour'} size="sm" style={{ flex: 1 }} />
                    </View>
                  </Card>
                ))}
              </View>
            </View>
          );
        })}
      </View>
    </AgentShell>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 24 },
  filterRow: { flexDirection: 'row', gap: 8, marginBottom: 24 },
  filterBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: A.line, backgroundColor: A.bg },
  filterBtnActive: { backgroundColor: A.primary, borderColor: A.primary },
  filterText: { fontSize: 13, color: A.ink2, fontWeight: '600' },
  filterTextActive: { color: '#fff' },
  kanban: { flexDirection: 'row', gap: 20, alignItems: 'flex-start' },
  col: { flex: 1, minWidth: 0 },
  colHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14, paddingHorizontal: 4 },
  colDot: { width: 8, height: 8, borderRadius: 4 },
  colTitle: { fontSize: 14, fontWeight: '700', color: A.ink, flex: 1 },
  colCount: { paddingHorizontal: 10, paddingVertical: 2, borderRadius: 999 },
  gHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  noteBox: { padding: 8, backgroundColor: A.bg2, borderRadius: 8 },
});
