import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform } from 'react-native';
import { C, R, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';

const VIEWS_DATA = [120, 145, 178, 162, 210, 245, 232, 268, 295, 312, 348, 401, 387, 412, 445, 478, 432, 502, 548, 587, 612, 645, 678, 712, 745, 798, 832, 875, 912, 968];

export default function WebHostAnalyticsScreen() {
  const [range, setRange] = useState<'7d' | '30d' | '90d' | '1y'>('30d');
  const max = Math.max(...VIEWS_DATA);

  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32 }}>
      <View style={s.headerRow}>
        <View>
          <H2>Analytics</H2>
          <Sub>Performance across all your listings</Sub>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(['7d', '30d', '90d', '1y'] as const).map((r) => (
            <Pressable key={r} onPress={() => setRange(r)} style={[s.rangeBtn, range === r && s.rangeBtnActive]}>
              <Text style={[s.rangeBtnText, range === r && s.rangeBtnTextActive]}>{r === '7d' ? 'Last 7 days' : r === '30d' ? 'Last 30 days' : r === '90d' ? 'Last 90 days' : 'Last year'}</Text>
            </Pressable>
          ))}
          <Button label="Export" variant="outline" size="sm" />
        </View>
      </View>

      <View style={s.kpiRow}>
        {[
          { l: 'TOTAL VIEWS', v: '14,287', d: '↑ 18.4% vs prior', c: C.primary, e: '👁️' },
          { l: 'INQUIRIES', v: '142', d: '↑ 12.1% vs prior', c: C.secondary, e: '💬' },
          { l: 'CONVERSION', v: '5.2%', d: '↑ 0.6pp vs prior', c: C.info, e: '🎯' },
          { l: 'AVG RESPONSE', v: '1.4h', d: '↓ 0.3h vs prior', c: C.success, e: '⚡' },
          { l: 'BOOKED', v: '3', d: '$28,500 monthly', c: C.warning, e: '✓' },
        ].map((k) => (
          <Card key={k.l} style={{ flex: 1 }} elevated>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
              <Text style={s.kpiLabel}>{k.l}</Text>
              <Text style={{ fontSize: 18 }}>{k.e}</Text>
            </View>
            <Text style={[s.kpiValue, { color: k.c }]}>{k.v}</Text>
            <Text style={s.kpiDelta}>{k.d}</Text>
          </Card>
        ))}
      </View>

      <Card style={{ marginBottom: 24 }}>
        <View style={s.cardHead}>
          <H3>Views over time</H3>
          <View style={{ flexDirection: 'row', gap: 16 }}>
            <LegendDot color={C.primary} label="Views" />
            <LegendDot color={C.secondary} label="Inquiries" />
          </View>
        </View>
        <View style={s.chart}>
          {VIEWS_DATA.map((v, i) => (
            <View key={i} style={s.barCol}>
              <View style={{ flex: 1, justifyContent: 'flex-end', flexDirection: 'row', gap: 2, alignItems: 'flex-end' }}>
                <View style={[s.bar, { height: `${(v / max) * 100}%` as any, backgroundColor: C.primary }]} />
                <View style={[s.bar, { height: `${(v / max) * 100 * 0.18}%` as any, backgroundColor: C.secondary, width: 4 }]} />
              </View>
            </View>
          ))}
        </View>
        <View style={s.chartAxis}>
          <Text style={s.axisText}>Day 1</Text>
          <Text style={s.axisText}>Day 10</Text>
          <Text style={s.axisText}>Day 20</Text>
          <Text style={s.axisText}>Day 30</Text>
        </View>
      </Card>

      <View style={s.twoCol}>
        <Card style={{ flex: 1 }}>
          <View style={s.cardHead}>
            <H3>Top performing listings</H3>
            <Pressable><Text style={s.viewAll}>See all →</Text></Pressable>
          </View>
          {[
            { l: '1247 Park Pl · 2BR', e: '🏙️', g: ['#FF6B6B', '#FFA500'], v: 4287, i: 47, conv: '6.8%' },
            { l: '892 Bedford Ave · 1BR', e: '🌆', g: ['#4ECDC4', '#5B7FFF'], v: 3124, i: 32, conv: '5.4%' },
            { l: '567 Prospect · 3BR', e: '🌳', g: ['#3ECF8E', '#4ECDC4'], v: 2876, i: 41, conv: '8.1%' },
            { l: '203 Lefferts · Studio', e: '☀️', g: ['#FFA500', '#FF6B6B'], v: 1542, i: 18, conv: '3.9%' },
          ].map((p, i) => (
            <View key={p.l} style={s.listRow}>
              <View style={[s.thumb, Platform.OS === 'web' ? ({ backgroundImage: `linear-gradient(135deg, ${p.g[0]}, ${p.g[1]})` } as any) : { backgroundColor: p.g[0] }]}>
                <Text style={{ fontSize: 24 }}>{p.e}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: C.ink, fontSize: 14 }}>{p.l}</Text>
                <Text style={{ fontSize: 12, color: C.ink3, marginTop: 2 }}>{p.v} views · {p.i} inquiries</Text>
              </View>
              <Badge variant={i === 0 ? 'success' : i === 2 ? 'info' : 'neutral'}>{p.conv}</Badge>
            </View>
          ))}
        </Card>

        <Card style={{ flex: 1 }}>
          <H3 style={{ marginBottom: 16 }}>Conversion funnel</H3>
          {[
            { l: 'Impressions', v: 28450, pct: 100, c: C.primary },
            { l: 'Listing views', v: 14287, pct: 50, c: C.secondary },
            { l: 'Inquiries', v: 742, pct: 2.6, c: C.info },
            { l: 'Tours booked', v: 187, pct: 0.66, c: C.warning },
            { l: 'Leases signed', v: 23, pct: 0.08, c: C.success },
          ].map((step) => (
            <View key={step.l} style={s.funnelRow}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                <Text style={{ fontSize: 13, color: C.ink2, fontWeight: '600' }}>{step.l}</Text>
                <Text style={{ fontSize: 13, color: C.ink, fontWeight: '700' }}>{step.v.toLocaleString()}</Text>
              </View>
              <View style={s.funnelTrack}>
                <View style={[s.funnelFill, { width: `${Math.max(step.pct, 2)}%` as any, backgroundColor: step.c }]} />
              </View>
            </View>
          ))}
        </Card>
      </View>

      <View style={[s.twoCol, { marginTop: 24 }]}>
        <Card style={{ flex: 1 }}>
          <H3 style={{ marginBottom: 16 }}>Inquiry sources</H3>
          {[
            { l: 'Search', pct: 48, v: '342' },
            { l: 'Match recommendations', pct: 27, v: '193' },
            { l: 'Group browsing', pct: 14, v: '99' },
            { l: 'Featured / Boosted', pct: 8, v: '57' },
            { l: 'Direct link', pct: 3, v: '21' },
          ].map((src) => (
            <View key={src.l} style={s.srcRow}>
              <Text style={{ fontSize: 13, color: C.ink2, flex: 1, fontWeight: '600' }}>{src.l}</Text>
              <View style={s.srcBarTrack}>
                <View style={[s.srcBarFill, { width: `${src.pct}%` as any }]} />
              </View>
              <Text style={{ fontSize: 12, color: C.ink3, width: 48, textAlign: 'right' as any }}>{src.v} · {src.pct}%</Text>
            </View>
          ))}
        </Card>

        <Card style={{ flex: 1 }}>
          <H3 style={{ marginBottom: 16 }}>Performance ranking</H3>
          <View style={s.rankBox}>
            <Text style={{ fontSize: 11, color: C.ink3, fontWeight: '700', letterSpacing: 0.6 }}>YOUR PORTFOLIO</Text>
            <Text style={{ fontSize: 36, fontWeight: '800', color: C.success, marginVertical: 6 }}>Top 12%</Text>
            <Text style={{ fontSize: 13, color: C.ink2 }}>of hosts in Brooklyn this month</Text>
          </View>
          <Text style={{ fontSize: 13, color: C.ink2, lineHeight: 19, marginTop: 16 }}>
            Your average response time is <Text style={{ fontWeight: '700' }}>1.4 hours</Text> — faster than 88% of hosts. Your conversion rate is <Text style={{ fontWeight: '700' }}>5.2%</Text>, which is above the Brooklyn average of 3.8%.
          </Text>
          <Button label="See full breakdown" variant="outline" full style={{ marginTop: 16 }} />
        </Card>
      </View>
    </ScrollView>
    </WebPage>
  );
}

const LegendDot = ({ color, label }: { color: string; label: string }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
    <Text style={{ fontSize: 12, color: C.ink3, fontWeight: '600' }}>{label}</Text>
  </View>
);

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 24, gap: 16, flexWrap: 'wrap' },
  rangeBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  rangeBtnActive: { backgroundColor: C.primaryLight, borderColor: C.primary },
  rangeBtnText: { fontSize: 12, fontWeight: '600', color: C.ink2 },
  rangeBtnTextActive: { color: C.primaryDark, fontWeight: '700' },
  kpiRow: { flexDirection: 'row', gap: 14, marginBottom: 24 },
  kpiLabel: { fontSize: 11, color: C.ink3, fontWeight: '700', letterSpacing: 0.6 },
  kpiValue: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5, marginBottom: 4 },
  kpiDelta: { fontSize: 12, color: C.ink3 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
  viewAll: { fontSize: 13, color: C.primaryDark, fontWeight: '700' },
  chart: { height: 220, flexDirection: 'row', gap: 4, alignItems: 'flex-end' },
  barCol: { flex: 1, height: '100%' as any },
  bar: { width: 8, borderRadius: 2 },
  chartAxis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10, paddingHorizontal: 4 },
  axisText: { fontSize: 11, color: C.ink4, fontWeight: '600' },
  twoCol: { flexDirection: 'row', gap: 24 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.lineLight },
  thumb: { width: 48, height: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  funnelRow: { marginBottom: 14 },
  funnelTrack: { height: 12, borderRadius: 6, backgroundColor: C.bg2, overflow: 'hidden' },
  funnelFill: { height: '100%' as any, borderRadius: 6 },
  srcRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  srcBarTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: C.bg2, overflow: 'hidden' },
  srcBarFill: { height: '100%' as any, backgroundColor: C.primary, borderRadius: 4 },
  rankBox: { padding: 20, backgroundColor: C.bg2, borderRadius: R.md, alignItems: 'center' },
});
