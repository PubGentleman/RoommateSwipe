import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform, useWindowDimensions } from 'react-native';
import { useAuth } from '../../contexts/AuthContext';
import { C, R, Card, Avatar, Badge, Button, H2, H3, Sub, WebPage } from './_shell';

export default function WebHostDashboardScreen() {
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const showRail = width >= 1180;
  const first = user?.profileData?.first_name || 'Alex';

  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32 }}>
      <View style={s.headerRow}>
        <View>
          <Text style={s.h1}>Welcome back, {first}</Text>
          <Sub>Here's what's happening with your listings today</Sub>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button label="View analytics" variant="outline" />
          <Button label="+ Create listing" />
        </View>
      </View>

      <View style={s.kpiRow}>
        {[
          { l: 'ACTIVE LISTINGS', v: '4', d: '+1 this week', c: C.primary, e: '🏠' },
          { l: 'TOTAL VIEWS', v: '2,847', d: '+18% vs last month', c: C.secondary, e: '👁️' },
          { l: 'INQUIRIES', v: '23', d: 'This month', c: C.info, e: '💬' },
          { l: 'RESPONSE RATE', v: '94%', d: 'Avg 1.2h', c: C.success, e: '⚡' },
        ].map((k) => (
          <Card key={k.l} style={{ flex: 1 }} elevated>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
              <Text style={s.kpiLabel}>{k.l}</Text>
              <Text style={{ fontSize: 22 }}>{k.e}</Text>
            </View>
            <Text style={[s.kpiValue, { color: k.c }]}>{k.v}</Text>
            <Text style={s.kpiDelta}>{k.d}</Text>
          </Card>
        ))}
      </View>

      <View style={[s.layout, !showRail && { flexDirection: 'column' }]}>
        <View style={{ flex: 1, gap: 24 }}>
          <Card>
            <View style={s.cardHeader}>
              <H3>Recent inquiries</H3>
              <Pressable><Text style={s.viewAll}>View all →</Text></Pressable>
            </View>
            {[
              { n: 'Sarah Chen', l: 'Crown Heights · 2BR', t: '2h ago', match: '94%', g: ['#4ECDC4', '#5B7FFF'], i: 'SC' },
              { n: 'Team Brooklyn', l: 'Crown Heights · 2BR', t: '5h ago', match: '92%', group: true, members: 3 },
              { n: 'Maya Rodriguez', l: 'Bed-Stuy · 1BR', t: 'Yesterday', match: '87%', g: ['#FFA500', '#FF6B6B'], i: 'MR' },
              { n: 'Jordan Park', l: 'Park Slope · Studio', t: '2 days ago', match: '81%', g: ['#3ECF8E', '#4ECDC4'], i: 'JP' },
            ].map((inq, i) => (
              <View key={i} style={s.inqRow}>
                {inq.group ? (
                  <View style={s.groupAv}>
                    <Avatar initials="EB" size={28} gradient={['#FF6B6B', '#FFA500']} style={{ position: 'absolute' as any, top: 0, left: 0, borderWidth: 2, borderColor: '#fff' }} />
                    <Avatar initials="SR" size={28} gradient={['#4ECDC4', '#5B7FFF']} style={{ position: 'absolute' as any, bottom: 0, right: 0, borderWidth: 2, borderColor: '#fff' }} />
                  </View>
                ) : (
                  <Avatar initials={inq.i!} size={44} gradient={inq.g as [string, string]} />
                )}
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={s.inqName}>{inq.n}</Text>
                    {inq.group ? <Badge variant="info">Group · {inq.members}</Badge> : null}
                  </View>
                  <Text style={s.inqSub}>{inq.l} · {inq.t}</Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 6 }}>
                  <Badge variant="success">{inq.match} match</Badge>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    <Pressable style={s.miniGhost}><Text style={{ fontSize: 12, color: C.ink3 }}>Pass</Text></Pressable>
                    <Pressable style={s.miniPrimary}><Text style={{ fontSize: 12, color: '#fff', fontWeight: '700' }}>Reply</Text></Pressable>
                  </View>
                </View>
              </View>
            ))}
          </Card>

          <Card>
            <View style={s.cardHeader}>
              <H3>Your listings</H3>
              <Pressable><Text style={s.viewAll}>Manage all →</Text></Pressable>
            </View>
            <View style={s.listingGrid}>
              {[
                { p: '$2,400/mo', l: '1247 Park Pl · 2BR', e: '🏙️', g: ['#FF6B6B', '#FFA500'], v: 412, i: 9, status: 'Active' },
                { p: '$1,850/mo', l: '892 Bedford Ave · 1BR', e: '🌆', g: ['#4ECDC4', '#5B7FFF'], v: 287, i: 5, status: 'Active' },
                { p: '$3,200/mo', l: '567 Prospect · 3BR', e: '🌳', g: ['#3ECF8E', '#4ECDC4'], v: 198, i: 4, status: 'Boosted' },
                { p: '$1,650/mo', l: '203 Lefferts · Studio', e: '☀️', g: ['#FFA500', '#FF6B6B'], v: 156, i: 2, status: 'Paused' },
              ].map((p) => (
                <View key={p.l} style={s.listingTile}>
                  <View style={[s.listingImg, Platform.OS === 'web' ? ({ backgroundImage: `linear-gradient(135deg, ${p.g[0]}, ${p.g[1]})` } as any) : { backgroundColor: p.g[0] }]}>
                    <Text style={{ fontSize: 40 }}>{p.e}</Text>
                    <View style={{ position: 'absolute' as any, top: 10, right: 10 }}>
                      <Badge variant={p.status === 'Boosted' ? 'warning' : p.status === 'Paused' ? 'neutral' : 'success'}>
                        {p.status === 'Boosted' ? '⚡ ' : ''}{p.status}
                      </Badge>
                    </View>
                  </View>
                  <View style={{ padding: 14 }}>
                    <Text style={{ fontWeight: '700', color: C.ink, fontSize: 15 }}>{p.p}</Text>
                    <Text style={{ fontSize: 13, color: C.ink3, marginTop: 2 }}>{p.l}</Text>
                    <Text style={{ fontSize: 12, color: C.ink4, marginTop: 8 }}>👁 {p.v} views · 💬 {p.i} inquiries</Text>
                  </View>
                </View>
              ))}
            </View>
          </Card>
        </View>

        {showRail ? (
          <View style={{ width: 320, gap: 16 }}>
            <Card>
              <H3 style={{ marginBottom: 12 }}>Quick actions</H3>
              <View style={{ gap: 8 }}>
                <Button label="🏠 Create listing" variant="outline" full />
                <Button label="👥 Browse renter groups" variant="outline" full />
                <Button label="📊 View analytics" variant="outline" full />
                <Button label="⚡ Boost a listing" variant="outline" full />
              </View>
            </Card>

            <Card>
              <H3 style={{ marginBottom: 12 }}>Onboarding</H3>
              {[
                { l: 'Complete profile', done: true },
                { l: 'Add first listing', done: true },
                { l: 'Set up payments', done: true },
                { l: 'Verify identity', done: false },
                { l: 'Add a 2nd listing', done: false },
              ].map((it) => (
                <View key={it.l} style={s.checkRow}>
                  <View style={[s.check, it.done && { backgroundColor: C.success, borderColor: C.success }]}>
                    {it.done ? <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>✓</Text> : null}
                  </View>
                  <Text style={[{ fontSize: 14, color: it.done ? C.ink4 : C.ink2, flex: 1 }, it.done && { textDecorationLine: 'line-through' as any }]}>{it.l}</Text>
                </View>
              ))}
              <Text style={s.progressLabel}>3 of 5 complete</Text>
              <View style={s.progressTrack}><View style={[s.progressFill, { width: '60%' }]} /></View>
            </Card>

            <View style={s.boostCard}>
              <Text style={{ fontWeight: '800', color: C.primaryDark, marginBottom: 4 }}>⚡ Boost performance</Text>
              <Text style={{ fontSize: 13, color: C.ink2, marginBottom: 12 }}>Get 5x more views with a 7-day boost</Text>
              <Button label="Boost from $9" size="sm" full />
            </View>
          </View>
        ) : null}
      </View>
    </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  h1: { fontSize: 26, fontWeight: '800', color: C.ink, letterSpacing: -0.5 },
  kpiRow: { flexDirection: 'row', gap: 16, marginBottom: 24 },
  kpiLabel: { fontSize: 11, color: C.ink3, fontWeight: '700', letterSpacing: 0.6 },
  kpiValue: { fontSize: 30, fontWeight: '800', letterSpacing: -0.5, marginBottom: 4 },
  kpiDelta: { fontSize: 12, color: C.ink3 },
  layout: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  viewAll: { fontSize: 13, color: C.primaryDark, fontWeight: '700' },
  inqRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: C.lineLight },
  inqName: { fontWeight: '700', color: C.ink, fontSize: 14 },
  inqSub: { fontSize: 13, color: C.ink3, marginTop: 2 },
  groupAv: { width: 44, height: 44, position: 'relative' as any },
  miniGhost: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderColor: C.line },
  miniPrimary: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: C.primary },
  listingGrid: { flexDirection: 'row', gap: 12, flexWrap: 'wrap' },
  listingTile: { width: 'calc(50% - 6px)' as any, borderRadius: R.md, overflow: 'hidden', borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  listingImg: { aspectRatio: 16 / 10, alignItems: 'center', justifyContent: 'center', position: 'relative' as any },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  check: { width: 18, height: 18, borderRadius: 4, borderWidth: 2, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  progressLabel: { fontSize: 12, color: C.ink3, marginTop: 12, marginBottom: 6, fontWeight: '600' },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: C.bg3, overflow: 'hidden' },
  progressFill: { height: '100%' as any, backgroundColor: C.success },
  boostCard: { padding: 20, backgroundColor: C.primaryLight, borderRadius: R.lg, borderWidth: 1, borderColor: C.primary },
});
