import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, TextInput } from 'react-native';
import { C, R, Card, Avatar, Badge, Button, H2, H3, Sub, WebPage } from './_shell';

const GROUPS = [
  { id: '1', n: 'Crown Heights Squad', city: 'Crown Heights, Brooklyn', budget: '$5,200/mo combined', size: 3, move: 'Feb 1, 2026', match: 96, info: '2BR or 3BR · Pet-friendly', avs: [['EB', '#FF6B6B', '#FFA500'], ['SR', '#4ECDC4', '#5B7FFF'], ['MR', '#FFA500', '#FF6B6B']] },
  { id: '2', n: 'Williamsburg Creatives', city: 'Williamsburg, Brooklyn', budget: '$6,800/mo combined', size: 4, move: 'Mar 15, 2026', match: 89, info: '3BR or 4BR · Loft preferred', avs: [['NK', '#4ECDC4', '#5B7FFF'], ['TC', '#A855F7', '#FF6B6B'], ['JD', '#3ECF8E', '#4ECDC4'], ['AL', '#FFA500', '#FF6B6B']] },
  { id: '3', n: 'Bed-Stuy Friends', city: 'Bed-Stuy, Brooklyn', budget: '$4,500/mo combined', size: 3, move: 'Feb 15, 2026', match: 87, info: '2BR · WFH friendly', avs: [['RL', '#3ECF8E', '#4ECDC4'], ['DM', '#FFA500', '#FF6B6B'], ['CB', '#5B7FFF', '#A855F7']] },
  { id: '4', n: 'Park Slope Family', city: 'Park Slope, Brooklyn', budget: '$7,200/mo combined', size: 4, move: 'Apr 1, 2026', match: 84, info: '3BR · Quiet · Couple-friendly', avs: [['JM', '#A855F7', '#FF6B6B'], ['KP', '#4ECDC4', '#5B7FFF'], ['TR', '#3ECF8E', '#4ECDC4'], ['AS', '#FFA500', '#FF6B6B']] },
  { id: '5', n: 'Astoria Home Hunters', city: 'Astoria, Queens', budget: '$5,400/mo combined', size: 3, move: 'Mar 1, 2026', match: 81, info: '2BR or 3BR · Train access', avs: [['VL', '#3ECF8E', '#4ECDC4'], ['BM', '#FFA500', '#FF6B6B'], ['IK', '#5B7FFF', '#A855F7']] },
  { id: '6', n: 'LES Music Scene', city: 'Lower East Side, Manhattan', budget: '$8,400/mo combined', size: 4, move: 'May 1, 2026', match: 78, info: '4BR · Rooftop · Late hours OK', avs: [['SH', '#A855F7', '#FF6B6B'], ['CW', '#4ECDC4', '#5B7FFF'], ['DT', '#3ECF8E', '#4ECDC4'], ['KO', '#FFA500', '#FF6B6B']] },
];

export default function WebBrowseRenterGroupsScreen() {
  const [selected, setSelected] = useState<string | null>(GROUPS[0].id);
  const sel = GROUPS.find((g) => g.id === selected) || GROUPS[0];

  return (
    <WebPage>
    <View style={s.layout}>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32 }}>
        <View style={s.headerRow}>
          <View>
            <H2>Browse renter groups</H2>
            <Sub>{GROUPS.length} groups looking in your area · Sorted by match</Sub>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pressable style={s.outlineBtn}><Text style={s.outlineBtnText}>Filters</Text></Pressable>
            <Pressable style={s.outlineBtn}><Text style={s.outlineBtnText}>Sort: Best match</Text></Pressable>
          </View>
        </View>

        <View style={s.searchRow}>
          <TextInput placeholder="🔍 Search by neighborhood, budget, group size..." placeholderTextColor={C.ink4} style={s.search} />
        </View>

        <View style={s.chipsRow}>
          {['All groups', 'Best match', 'Budget $4-6k', 'Move in 30 days', 'Pet-friendly', '3+ members'].map((c, i) => (
            <Pressable key={c} style={[s.chip, i === 1 && s.chipActive]}>
              <Text style={[s.chipText, i === 1 && s.chipTextActive]}>{c}</Text>
            </Pressable>
          ))}
        </View>

        <View style={s.grid}>
          {GROUPS.map((g) => (
            <Pressable key={g.id} onPress={() => setSelected(g.id)} style={[s.card, selected === g.id && { borderColor: C.primary, borderWidth: 2 }]}>
              <View style={s.cardHead}>
                <View style={{ flex: 1 }}>
                  <Text style={s.cardName}>{g.n}</Text>
                  <Text style={s.cardCity}>📍 {g.city}</Text>
                </View>
                <Badge variant={g.match >= 90 ? 'success' : g.match >= 85 ? 'info' : 'warning'}>{g.match}% match</Badge>
              </View>

              <View style={s.cardMeta}>
                <View style={s.metaItem}><Text style={s.metaLabel}>BUDGET</Text><Text style={s.metaValue}>{g.budget}</Text></View>
                <View style={s.metaItem}><Text style={s.metaLabel}>GROUP SIZE</Text><Text style={s.metaValue}>{g.size} members</Text></View>
                <View style={s.metaItem}><Text style={s.metaLabel}>MOVE-IN</Text><Text style={s.metaValue}>{g.move}</Text></View>
              </View>

              <Text style={s.cardInfo}>{g.info}</Text>

              <View style={s.avsRow}>
                <View style={{ flexDirection: 'row' }}>
                  {g.avs.map((a, i) => (
                    <Avatar key={i} initials={a[0]} size={32} gradient={[a[1], a[2]] as [string, string]} style={{ marginRight: -8, borderWidth: 2, borderColor: '#fff' }} />
                  ))}
                </View>
                <Pressable style={s.viewBtn}><Text style={{ color: C.primaryDark, fontSize: 13, fontWeight: '700' }}>View profiles →</Text></Pressable>
              </View>
            </Pressable>
          ))}
        </View>
      </ScrollView>

      <View style={s.detail}>
        <ScrollView contentContainerStyle={{ padding: 24, paddingBottom: 80 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
            <View style={{ flex: 1 }}>
              <Text style={s.detName}>{sel.n}</Text>
              <Text style={s.detCity}>📍 {sel.city}</Text>
            </View>
            <Badge variant="success">{sel.match}% match</Badge>
          </View>

          <View style={s.detKpis}>
            <View style={s.detKpi}>
              <Text style={s.detKpiVal}>{sel.size}</Text>
              <Text style={s.detKpiLabel}>members</Text>
            </View>
            <View style={s.detKpi}>
              <Text style={s.detKpiVal}>{sel.budget.replace('/mo combined', '')}</Text>
              <Text style={s.detKpiLabel}>combined</Text>
            </View>
          </View>

          <Text style={s.sectionLabel}>MEMBERS</Text>
          {sel.avs.map((a, i) => (
            <View key={i} style={s.memberRow}>
              <Avatar initials={a[0]} size={44} gradient={[a[1], a[2]] as [string, string]} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: C.ink, fontSize: 14 }}>{['Errol Brown', 'Sarah Roberts', 'Maya Rodriguez', 'Naomi Klein'][i]}</Text>
                <Text style={{ fontSize: 12, color: C.ink3 }}>{['28 · Software Engineer', '26 · Designer', '29 · Teacher', '27 · Writer'][i]}</Text>
              </View>
              {i === 0 ? <Badge variant="primary">Admin</Badge> : null}
            </View>
          ))}

          <Text style={s.sectionLabel}>WHAT THEY'RE LOOKING FOR</Text>
          <Text style={{ fontSize: 14, color: C.ink2, lineHeight: 21, marginBottom: 16 }}>{sel.info}</Text>

          <Text style={s.sectionLabel}>MOVE-IN TIMELINE</Text>
          <Text style={{ fontSize: 14, color: C.ink2, marginBottom: 24 }}>{sel.move} · Lease ready</Text>

          <View style={s.outreachBox}>
            <Text style={{ fontWeight: '800', color: C.primaryDark, marginBottom: 6 }}>📨 Send outreach</Text>
            <Text style={{ fontSize: 13, color: C.ink2, marginBottom: 12 }}>You have 8 outreach credits left this month. Send your listing details to all members at once.</Text>
            <Button label="Send to this group" full />
          </View>
        </ScrollView>
      </View>
    </View>
    </WebPage>
  );
}

const s = StyleSheet.create({
  layout: { flex: 1, flexDirection: 'row', backgroundColor: C.bg2 },
  detail: { width: 360, borderLeftWidth: 1, borderLeftColor: C.line, backgroundColor: C.bg },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  outlineBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  outlineBtnText: { fontSize: 13, fontWeight: '600', color: C.ink2 },
  searchRow: { marginBottom: 14 },
  search: { paddingHorizontal: 16, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, fontSize: 14, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
  chipsRow: { flexDirection: 'row', gap: 8, marginBottom: 24, flexWrap: 'wrap' },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  chipActive: { backgroundColor: C.primary, borderColor: C.primary },
  chipText: { fontSize: 13, color: C.ink2, fontWeight: '600' },
  chipTextActive: { color: '#fff', fontWeight: '700' },
  grid: { flexDirection: 'row', gap: 16, flexWrap: 'wrap' },
  card: { width: 'calc(50% - 8px)' as any, padding: 18, backgroundColor: C.bg, borderRadius: R.lg, borderWidth: 1, borderColor: C.line },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 14 },
  cardName: { fontWeight: '700', color: C.ink, fontSize: 16, marginBottom: 4 },
  cardCity: { fontSize: 13, color: C.ink3 },
  cardMeta: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  metaItem: { flex: 1, padding: 10, backgroundColor: C.bg2, borderRadius: 8 },
  metaLabel: { fontSize: 10, color: C.ink3, fontWeight: '700', letterSpacing: 0.6 },
  metaValue: { fontSize: 13, fontWeight: '700', color: C.ink, marginTop: 4 },
  cardInfo: { fontSize: 13, color: C.ink2, marginBottom: 14, lineHeight: 19 },
  avsRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  viewBtn: { paddingHorizontal: 0, paddingVertical: 6 },
  detName: { fontSize: 20, fontWeight: '800', color: C.ink, letterSpacing: -0.3 },
  detCity: { fontSize: 13, color: C.ink3, marginTop: 4 },
  detKpis: { flexDirection: 'row', gap: 10, marginBottom: 24, marginTop: 8 },
  detKpi: { flex: 1, padding: 14, backgroundColor: C.bg2, borderRadius: R.md, alignItems: 'center' },
  detKpiVal: { fontSize: 20, fontWeight: '800', color: C.ink },
  detKpiLabel: { fontSize: 11, color: C.ink3, fontWeight: '700', letterSpacing: 0.6, marginTop: 4 },
  sectionLabel: { fontSize: 11, color: C.ink3, fontWeight: '700', letterSpacing: 0.8, marginBottom: 10, marginTop: 4 },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.lineLight },
  outreachBox: { padding: 18, borderRadius: R.md, backgroundColor: C.primaryLight, borderWidth: 1, borderColor: C.primary },
});
