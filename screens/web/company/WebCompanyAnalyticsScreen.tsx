import React from 'react';
import { View, Text } from 'react-native';
import { CompanyShell, Card, H1, H3, H4, Sub, Small, ProgressBar, Avatar, C } from './_shell';

const VIEWS_BARS = [
  { m: 'Nov', h: 50 }, { m: 'Dec', h: 62 }, { m: 'Jan', h: 78 }, { m: 'Feb', h: 70 }, { m: 'Mar', h: 88 }, { m: 'Apr', h: 100, hi: true },
];

const TOP_LISTINGS = [
  { name: 'Unit 4A, 345 Kent', loc: 'Greenpoint', views: 612, inquiries: 18 },
  { name: 'Unit 3D, 901 Lafayette', loc: 'Bed-Stuy', views: 520, inquiries: 14 },
  { name: 'Unit 2C, 567 Clinton', loc: 'Clinton Hill', views: 521, inquiries: 9 },
  { name: 'Unit 1B, 678 Emerson', loc: 'Bay Ridge', views: 445, inquiries: 12 },
  { name: 'Unit 4B, 245 Madison', loc: 'Park Slope', views: 412, inquiries: 6 },
];

const SOURCES = [
  { label: 'Pi Matchmaker', value: 42, color: C.success },
  { label: 'Direct Search', value: 28, color: C.info },
  { label: 'Map Browse', value: 18, color: C.warning },
  { label: 'Shared Links', value: 8, color: C.purple },
  { label: 'Other', value: 4, color: C.ink4 },
];

const AGENT_PERF = [
  { name: 'Jessica Kim', initials: 'JK', color: '#FFB366', placements: 4, avg: '11d', conv: '32%' },
  { name: 'David Martinez', initials: 'DM', color: C.info, placements: 3, avg: '14d', conv: '28%' },
  { name: 'Sarah Chen', initials: 'SC', color: C.success, placements: 2, avg: '12d', conv: '24%' },
  { name: 'Marcus Brown', initials: 'MB', color: '#E85A5A', placements: 2, avg: '17d', conv: '19%' },
];

const NEIGHBORHOODS = [
  { name: 'Williamsburg', placements: 12, pct: 85 },
  { name: 'Crown Heights', placements: 9, pct: 70 },
  { name: 'Park Slope', placements: 7, pct: 55 },
  { name: 'Bed-Stuy', placements: 6, pct: 48 },
  { name: 'Fort Greene', placements: 4, pct: 35 },
];

function StatCard({ value, label, sub, color }: { value: string; label: string; sub?: string; color?: string }) {
  return (
    <View style={{ flex: 1, padding: 20, backgroundColor: C.bg, borderRadius: 14, borderWidth: 1, borderColor: C.line }}>
      <Text style={{ fontSize: 28, fontWeight: '800', color: color || C.ink, letterSpacing: -0.5 }}>{value}</Text>
      <Text style={{ fontSize: 12, color: C.ink3, marginTop: 6, fontWeight: '600' }}>{label}</Text>
      {sub ? <Small style={{ marginTop: 2 }}>{sub}</Small> : null}
    </View>
  );
}

function DonutSources() {
  let acc = 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 24 }}>
      <View style={{ width: 160, height: 160, borderRadius: 80, overflow: 'hidden', position: 'relative', alignItems: 'center', justifyContent: 'center' }}>
        {/* Stacked horizontal bar visual fallback for the donut */}
        <View style={{ width: 160, height: 160, borderRadius: 80, borderWidth: 28, borderColor: C.success, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink }}>100%</Text>
          <Small>Sources</Small>
        </View>
      </View>
      <View style={{ flex: 1, gap: 10 }}>
        {SOURCES.map((s) => {
          acc += s.value;
          return (
            <View key={s.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: s.color }} />
              <Text style={{ flex: 1, fontSize: 13, color: C.ink2, fontWeight: '600' }}>{s.label}</Text>
              <Text style={{ fontSize: 13, color: C.ink, fontWeight: '700' }}>{s.value}%</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

export default function WebCompanyAnalyticsScreen() {
  return (
    <CompanyShell activeKey="WebCompanyAnalytics">
      <View style={{ marginBottom: 24 }}>
        <H1>Analytics</H1>
        <Sub style={{ marginTop: 8 }}>Performance metrics across your portfolio</Sub>
      </View>

      <View style={{ flexDirection: 'row', gap: 16, marginBottom: 24 }}>
        <StatCard value="38" label="Placements (YTD)" sub="↑ 12% vs last year" color={C.successDark} />
        <StatCard value="$24K" label="Commission Paid" sub="this quarter" />
        <StatCard value="14d" label="Avg. Time to Fill" sub="↓ 3 days vs Q4" color={C.info} />
        <StatCard value="4.6" label="Avg. Agent Rating" sub="across 124 reviews" color={C.warning} />
      </View>

      <Card style={{ marginBottom: 24 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 16 }}>
          <View>
            <H3>Listing Views (Last 6 Months)</H3>
            <Small>Across all 24 active listings</Small>
          </View>
          <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink }}>8,421 <Text style={{ fontSize: 12, color: C.success, fontWeight: '600' }}>↑ 14%</Text></Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12, paddingVertical: 8 }}>
          {VIEWS_BARS.map((mo) => (
            <View key={mo.m} style={{ flex: 1, alignItems: 'center' }}>
              <View style={{ width: '70%' as any, height: (mo.h / 100) * 180, backgroundColor: mo.hi ? C.success : C.successLight, borderRadius: 6 }} />
              <Text style={{ marginTop: 8, fontSize: 11, color: mo.hi ? C.successDark : C.ink4, fontWeight: mo.hi ? '700' : '500' }}>{mo.m}</Text>
            </View>
          ))}
        </View>
      </Card>

      <View style={{ flexDirection: 'row', gap: 24, marginBottom: 24 }}>
        <Card style={{ flex: 1 }}>
          <H3 style={{ marginBottom: 14 }}>Top Performing Listings</H3>
          {TOP_LISTINGS.map((l, i) => (
            <View key={l.name} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: C.lineLight }}>
              <Text style={{ width: 24, fontSize: 14, fontWeight: '800', color: i === 0 ? C.warning : C.ink3 }}>{i + 1}</Text>
              <View style={{ flex: 1 }}>
                <H4>{l.name}</H4>
                <Small>{l.loc}</Small>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink }}>{l.views} <Text style={{ fontSize: 11, color: C.ink3, fontWeight: '500' }}>views</Text></Text>
                <Small>{l.inquiries} inquiries</Small>
              </View>
            </View>
          ))}
        </Card>
        <Card style={{ flex: 1 }}>
          <H3 style={{ marginBottom: 14 }}>Inquiry Sources</H3>
          <DonutSources />
        </Card>
      </View>

      <Card style={{ marginBottom: 24 }}>
        <H3 style={{ marginBottom: 14 }}>Agent Performance</H3>
        <View style={{ flexDirection: 'row', paddingVertical: 12, paddingHorizontal: 8, backgroundColor: C.bg2, borderRadius: 8 }}>
          {[
            { l: 'AGENT', f: 2 },
            { l: 'PLACEMENTS', f: 1 },
            { l: 'AVG TIME TO FILL', f: 1.2 },
            { l: 'CONVERSION', f: 1 },
          ].map((h) => (
            <Text key={h.l} style={{ flex: h.f, fontSize: 11, fontWeight: '700', color: C.ink3, letterSpacing: 0.6 }}>{h.l}</Text>
          ))}
        </View>
        {AGENT_PERF.map((a) => (
          <View key={a.name} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 8, borderTopWidth: 1, borderTopColor: C.lineLight }}>
            <View style={{ flex: 2, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar initials={a.initials} color={a.color} />
              <Text style={{ fontSize: 14, fontWeight: '600', color: C.ink }}>{a.name}</Text>
            </View>
            <Text style={{ flex: 1, fontSize: 14, fontWeight: '700', color: C.ink }}>{a.placements}</Text>
            <Text style={{ flex: 1.2, fontSize: 13, color: C.ink2 }}>{a.avg}</Text>
            <Text style={{ flex: 1, fontSize: 13, color: C.successDark, fontWeight: '700' }}>{a.conv}</Text>
          </View>
        ))}
      </Card>

      <Card>
        <H3 style={{ marginBottom: 14 }}>Neighborhood Demand</H3>
        <View style={{ gap: 16 }}>
          {NEIGHBORHOODS.map((n) => (
            <View key={n.name}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                <Text style={{ fontSize: 13, fontWeight: '600', color: C.ink2 }}>{n.name}</Text>
                <Small>{n.placements} placements</Small>
              </View>
              <ProgressBar pct={n.pct} color={C.success} h={8} />
            </View>
          ))}
        </View>
      </Card>
    </CompanyShell>
  );
}
