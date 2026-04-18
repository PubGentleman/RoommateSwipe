import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform } from 'react-native';
import { C, R, Card, Avatar, Badge, Button, H2, H3, Sub, WebPage } from './_shell';

export default function WebGroupsScreen() {
  const [groupTab, setGroupTab] = useState<'all' | 'open' | 'recommended'>('recommended');
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32 }}>
      <View style={s.headerRow}>
        <View>
          <Text style={s.h1}>My groups</Text>
          <Sub>Browse listings and plan together</Sub>
        </View>
        <Button label="+ Create group" />
      </View>

      <Card elevated style={{ marginBottom: 32 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
          <View>
            <View style={{ marginBottom: 8 }}><Badge variant="success">✓ Active</Badge></View>
            <H2 style={{ marginBottom: 4 }}>Team Brooklyn 🏠</H2>
            <Sub>Looking for 2BR · Move in Feb 1 · Crown Heights, Bed-Stuy, Prospect</Sub>
          </View>
          <Button label="Manage" variant="outline" size="sm" />
        </View>

        <View style={s.membersRow}>
          {[
            { i: 'EB', n: 'Errol (you)', sub: 'Admin · $1,800 budget', g: ['#FF6B6B', '#E8444A'] },
            { i: 'SR', n: 'Sarah', sub: 'Member · $1,800 budget', g: ['#4ECDC4', '#5B7FFF'] },
            { i: 'MR', n: 'Maya', sub: 'Member · $1,800 budget', g: ['#FFA500', '#FF6B6B'] },
          ].map((m) => (
            <View key={m.i} style={s.memberTile}>
              <Avatar initials={m.i} size={56} gradient={m.g as [string, string]} />
              <Text style={{ fontWeight: '600', color: C.ink, marginTop: 12 }}>{m.n}</Text>
              <Text style={{ fontSize: 13, color: C.ink3, marginTop: 2 }}>{m.sub}</Text>
            </View>
          ))}
        </View>

        <View style={s.kpiRow}>
          {[
            { v: '$5,400', l: 'Combined budget', c: C.primary },
            { v: '4', l: 'Shortlisted', c: C.secondary },
            { v: '12', l: 'Hosts messaged', c: C.info },
            { v: '92%', l: 'Group compatibility', c: C.success },
          ].map((k) => (
            <View key={k.l} style={s.kpiCard}>
              <Text style={{ fontSize: 28, fontWeight: '800', color: k.c }}>{k.v}</Text>
              <Text style={{ fontSize: 12, color: C.ink3, marginTop: 4, textAlign: 'center' }}>{k.l}</Text>
            </View>
          ))}
        </View>

        <View>
          <Text style={{ fontWeight: '700', color: C.ink, marginBottom: 12 }}>📋 Group shortlist</Text>
          <View style={s.shortlistRow}>
            {[
              { p: '$1,850/mo', l: 'Crown Heights · 2BR', e: '🏙️', g: ['#FF6B6B', '#FFA500'] },
              { p: '$1,950/mo', l: 'Bed-Stuy · 2BR', e: '🌆', g: ['#4ECDC4', '#5B7FFF'] },
              { p: '$1,750/mo', l: 'Prospect · 2BR', e: '🌳', g: ['#3ECF8E', '#4ECDC4'] },
              { p: '$2,000/mo', l: 'Park Slope · 2BR', e: '☀️', g: ['#FFA500', '#FF6B6B'] },
            ].map((sl) => (
              <View key={sl.l} style={s.shortlistTile}>
                <View style={[s.shortImg, Platform.OS === 'web' ? ({ backgroundImage: `linear-gradient(135deg, ${sl.g[0]}, ${sl.g[1]})` } as any) : { backgroundColor: sl.g[0] }]}>
                  <Text style={{ fontSize: 36 }}>{sl.e}</Text>
                </View>
                <View style={s.shortBody}>
                  <Text style={{ fontWeight: '700', fontSize: 14, color: C.ink }}>{sl.p}</Text>
                  <Text style={{ fontSize: 12, color: C.ink3 }}>{sl.l}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      </Card>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <H3>Discover groups</H3>
        <View style={s.tabsBar}>
          {(['all', 'open', 'recommended'] as const).map((t) => (
            <Pressable key={t} style={[s.tabBtn, groupTab === t && s.tabBtnActive]} onPress={() => setGroupTab(t)}>
              <Text style={[s.tabBtnText, groupTab === t && s.tabBtnTextActive]}>
                {t === 'all' ? 'All' : t === 'open' ? 'Open' : 'Recommended'}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      <View style={s.suggestRow}>
        {[
          { n: 'Park Slope Squad', city: 'Park Slope, Brooklyn', budget: '$2,000 - $2,400', members: '3 of 4 · Move in Mar 1', avs: [['A', '#3ECF8E', '#4ECDC4'], ['J', '#FFA500', '#FF6B6B'], ['K', '#5B7FFF', '#A855F7']], compat: '87% match' },
          { n: 'Williamsburg Creatives', city: 'Williamsburg, Brooklyn', budget: '$2,200 - $2,800', members: '2 of 4 · Move in Apr 15', avs: [['N', '#4ECDC4', '#5B7FFF'], ['T', '#A855F7', '#FF6B6B']], compat: '82% match' },
          { n: 'Astoria Home Hunters', city: 'Astoria, Queens', budget: '$1,600 - $2,000', members: '4 of 5 · Move in Feb 1', avs: [['R', '#3ECF8E', '#4ECDC4'], ['D', '#FFA500', '#FF6B6B'], ['C', '#5B7FFF', '#A855F7'], ['V', '#3ECF8E', '#4ECDC4']], compat: '76% match', info: true },
        ].map((g) => (
          <Card key={g.n} style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
              <Text style={{ fontWeight: '700', color: C.ink, fontSize: 15 }}>{g.n}</Text>
              <Badge variant={g.info ? 'info' : 'success'}>{g.compat}</Badge>
            </View>
            <Text style={{ color: C.ink3, fontSize: 13, marginBottom: 4 }}>📍 {g.city}</Text>
            <Text style={{ color: C.ink3, fontSize: 13, marginBottom: 4 }}>💰 {g.budget}</Text>
            <Text style={{ color: C.ink3, fontSize: 13, marginBottom: 14 }}>👥 {g.members}</Text>
            <View style={{ flexDirection: 'row', marginBottom: 16 }}>
              {g.avs.map((a, i) => (
                <Avatar key={i} initials={a[0]} size={32} gradient={[a[1], a[2]] as [string, string]} style={{ marginRight: -8, borderWidth: 2, borderColor: '#fff' }} />
              ))}
            </View>
            <Button label="Request to join" variant="outline" size="sm" full />
          </Card>
        ))}
      </View>
    </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  h1: { fontSize: 26, fontWeight: '800', color: C.ink, letterSpacing: -0.5 },
  membersRow: {
    flexDirection: 'row', gap: 24, padding: 24, backgroundColor: C.bg2,
    borderRadius: R.md, marginBottom: 20, justifyContent: 'space-around',
  },
  memberTile: { alignItems: 'center', flex: 1 },
  kpiRow: { flexDirection: 'row', gap: 12, marginBottom: 24 },
  kpiCard: {
    flex: 1, padding: 16, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: C.line, borderRadius: R.md, backgroundColor: C.bg,
  },
  shortlistRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  shortlistTile: { width: '24%', marginBottom: 12, borderRadius: R.md, overflow: 'hidden', borderWidth: 1, borderColor: C.line },
  shortImg: { aspectRatio: 4 / 3, alignItems: 'center', justifyContent: 'center' },
  shortBody: { padding: 10, backgroundColor: C.bg },
  suggestRow: { flexDirection: 'row', gap: 16 },
  tabsBar: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 999, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line },
  tabBtn: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999 },
  tabBtnActive: { backgroundColor: C.primary },
  tabBtnText: { fontSize: 13, color: C.ink3, fontWeight: '600' },
  tabBtnTextActive: { color: '#fff', fontWeight: '700' },
});
