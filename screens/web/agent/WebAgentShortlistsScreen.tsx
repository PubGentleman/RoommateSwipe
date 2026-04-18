import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { A, R, AgentShell, Card, H1, H3, H4, Sub, Small, Badge, Btn } from './_shell';

const GROUPS = [
  { id: 'crown', name: 'Crown Heights Crew', size: 3, budget: '$1,800/mo' },
  { id: 'park', name: 'Park Slope Squad', size: 4, budget: '$2,200/mo' },
  { id: 'will', name: 'Williamsburg Creatives', size: 3, budget: '$2,500/mo' },
];

const PROPS = [
  { id: '1', price: '$1,850/mo', addr: '123 Macon St', area: 'Crown Heights · 2BR', match: 92, em: '🏙️', g: ['#FF6B6B', '#FFA500'] },
  { id: '2', price: '$1,950/mo', addr: '441 Halsey Ave', area: 'Bed-Stuy · 2BR', match: 88, em: '🌆', g: ['#4ECDC4', '#5B7FFF'] },
  { id: '3', price: '$1,750/mo', addr: '88 Prospect Pl', area: 'Prospect Hts · 2BR', match: 85, em: '🌳', g: ['#3ECF8E', '#4ECDC4'] },
  { id: '4', price: '$2,000/mo', addr: '12 7th Ave', area: 'Park Slope · 2BR', match: 82, em: '☀️', g: ['#FFA500', '#FF6B6B'] },
];

const AI: { em: string; price: string; addr: string; area: string; reason: string }[] = [
  { em: '🌇', price: '$1,800/mo', addr: '210 Sterling Pl', area: 'Crown Heights · 2BR', reason: 'Matches budget · 3 stops to group hub' },
  { em: '🏡', price: '$1,900/mo', addr: '76 Putnam Ave', area: 'Bed-Stuy · 2BR', reason: '88% match · pet-friendly' },
  { em: '🌳', price: '$1,750/mo', addr: '14 Lincoln Rd', area: 'Prospect Hts · 2BR', reason: 'New today · low competition' },
];

export default function WebAgentShortlistsScreen() {
  const [active, setActive] = useState(GROUPS[0].id);
  const group = GROUPS.find((g) => g.id === active)!;
  return (
    <AgentShell activeKey="WebAgentShortlists">
      <View style={s.headerRow}>
        <View style={{ flex: 1 }}>
          <H1>Shortlists</H1>
          <Sub style={{ marginTop: 8 }}>Curated properties for each of your groups.</Sub>
        </View>
        <Btn label="+ Add Listing" />
      </View>

      <View style={s.selectorRow}>
        {GROUPS.map((g) => {
          const isActive = g.id === active;
          return (
            <Pressable
              key={g.id}
              style={[s.selBtn, isActive && s.selBtnActive]}
              onPress={() => setActive(g.id)}
            >
              <Text style={[s.selName, isActive && { color: '#fff' }]}>{g.name}</Text>
              <Text style={[s.selMeta, isActive && { color: 'rgba(255,255,255,0.85)' }]}>
                {g.size} members · {g.budget}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={s.twoCol}>
        <View style={{ flex: 2 }}>
          <View style={s.subHeaderRow}>
            <H3>Shortlisted for {group.name}</H3>
            <Small>{PROPS.length} properties</Small>
          </View>
          <View style={s.grid}>
            {PROPS.map((p) => (
              <View key={p.id} style={s.tile}>
                <View
                  style={[
                    s.tileImg,
                    Platform.OS === 'web'
                      ? ({ backgroundImage: `linear-gradient(135deg, ${p.g[0]}, ${p.g[1]})` } as any)
                      : { backgroundColor: p.g[0] },
                  ]}
                >
                  <Text style={{ fontSize: 40 }}>{p.em}</Text>
                  <View style={s.matchTag}>
                    <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{p.match}% match</Text>
                  </View>
                </View>
                <View style={{ padding: 14 }}>
                  <H4>{p.price}</H4>
                  <Small style={{ marginTop: 2 }}>{p.addr}</Small>
                  <Small>{p.area}</Small>
                  <View style={{ flexDirection: 'row', gap: 6, marginTop: 12 }}>
                    <Btn label="Schedule Tour" size="sm" style={{ flex: 1 }} />
                    <Btn label="Remove" variant="outline" size="sm" style={{ flex: 1 }} />
                  </View>
                </View>
              </View>
            ))}
          </View>
        </View>

        <Card style={{ flex: 1, padding: 20 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <Text style={{ fontSize: 18 }}>🤖</Text>
            <H3>AI Suggestions</H3>
          </View>
          <View style={{ gap: 12 }}>
            {AI.map((a, i) => (
              <View key={i} style={s.aiRow}>
                <Text style={{ fontSize: 22 }}>{a.em}</Text>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: A.ink }}>{a.price}</Text>
                  <Small style={{ marginTop: 2 }}>{a.addr} · {a.area}</Small>
                  <Small style={{ marginTop: 2, color: A.info }}>{a.reason}</Small>
                  <Btn label="+ Add to Shortlist" size="sm" style={{ marginTop: 8, alignSelf: 'flex-start' }} />
                </View>
              </View>
            ))}
          </View>
          <Btn label="Generate more" variant="outline" size="sm" full style={{ marginTop: 16 }} />
        </Card>
      </View>
    </AgentShell>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 24 },
  selectorRow: { flexDirection: 'row', gap: 12, marginBottom: 24, flexWrap: 'wrap' },
  selBtn: { paddingHorizontal: 18, paddingVertical: 12, backgroundColor: A.bg, borderRadius: 12, borderWidth: 1, borderColor: A.line },
  selBtnActive: { backgroundColor: A.primary, borderColor: A.primary },
  selName: { fontSize: 14, fontWeight: '700', color: A.ink },
  selMeta: { fontSize: 12, color: A.ink3, marginTop: 2 },
  twoCol: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  subHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  tile: { width: 'calc(50% - 8px)' as any, backgroundColor: A.bg, borderRadius: R.lg, borderWidth: 1, borderColor: A.line, overflow: 'hidden' },
  tileImg: { aspectRatio: 16 / 10, alignItems: 'center', justifyContent: 'center', position: 'relative' as any },
  matchTag: { position: 'absolute' as any, top: 10, right: 10, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.5)' },
  aiRow: { flexDirection: 'row', gap: 10, padding: 12, backgroundColor: A.bg2, borderRadius: 10 },
});
