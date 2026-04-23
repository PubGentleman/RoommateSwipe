import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { notify } from '../_actions';
import { CompanyShell, Card, Btn, Badge, H1, H3, H4, Sub, Small, C } from './_shell';

const SUMMARY = [
  { label: 'Total Revenue', value: '$48,200', sub: '↑ 12% vs last month', color: C.successDark },
  { label: 'Commission Paid', value: '$8,400', sub: 'to 4 agents this month' },
  { label: 'Spend on Boosts', value: '$1,250', sub: 'across 6 listings', color: C.warningDark },
  { label: 'Net Revenue', value: '$38,550', sub: 'after fees & commissions', color: C.primary },
];

const SPEND = [
  { label: 'Listing Boosts', value: 1250, color: C.warning },
  { label: 'Featured Placements', value: 850, color: C.info },
  { label: 'Pi AI Pairing Credits', value: 420, color: C.purple },
  { label: 'Verification Fees', value: 180, color: C.success },
];

const TREND = [
  { m: 'Nov', rev: 32, com: 5 },
  { m: 'Dec', rev: 36, com: 6 },
  { m: 'Jan', rev: 38, com: 6 },
  { m: 'Feb', rev: 41, com: 7 },
  { m: 'Mar', rev: 43, com: 7 },
  { m: 'Apr', rev: 48, com: 8, hi: true },
];

const ROI = [
  { label: 'Avg. Cost per Placement', value: '$220' },
  { label: 'Pi-driven Placements', value: '38%', sub: 'of all matches' },
  { label: 'Boost ROI', value: '4.2×', sub: 'revenue per dollar', color: C.successDark },
  { label: 'Commission Rate', value: '17%', sub: 'avg across agents' },
];

const TX = [
  { date: 'Apr 17', desc: 'Placement commission · D. Martinez', kind: 'Commission', amt: '−$1,200', color: C.danger },
  { date: 'Apr 15', desc: 'Lease signing · Bay Ridge Bunch', kind: 'Revenue', amt: '+$1,700', color: C.successDark },
  { date: 'Apr 12', desc: 'Boost · Unit 4B 245 Madison (24 hours)', kind: 'Boost', amt: '−$7.99', color: C.danger },
  { date: 'Apr 10', desc: 'Lease signing · Crown Heights Crew', kind: 'Revenue', amt: '+$1,850', color: C.successDark },
  { date: 'Apr 5', desc: 'Pi pairing credits · 50 pack', kind: 'AI', amt: '−$150', color: C.danger },
  { date: 'Apr 2', desc: 'Lease signing · Downtown Developers', kind: 'Revenue', amt: '+$2,100', color: C.successDark },
];

function MiniBars() {
  const max = Math.max(...TREND.map((t) => t.rev));
  const CHART_H = 160;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 16, paddingVertical: 8 }}>
      {TREND.map((t) => {
        const h = (t.rev / max) * CHART_H;
        return (
          <View key={t.m} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
            <Text style={{ fontSize: 11, fontWeight: '700', color: t.hi ? C.successDark : C.ink3 }}>${t.rev}K</Text>
            <View style={{ width: '70%' as any, height: h, backgroundColor: t.hi ? C.success : C.successLight, borderRadius: 6 }} />
            <Text style={{ fontSize: 11, color: t.hi ? C.successDark : C.ink4, fontWeight: t.hi ? '700' : '500' }}>{t.m}</Text>
          </View>
        );
      })}
    </View>
  );
}

export default function WebCompanyRevenueScreen() {
  const [period, setPeriod] = React.useState<'7d' | '30d' | 'qtr' | 'ytd'>('30d');

  return (
    <CompanyShell activeKey="WebCompanyRevenue">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <View>
          <H1>Revenue</H1>
          <Sub style={{ marginTop: 8 }}>Track placements, commissions, and platform spend</Sub>
        </View>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Btn label="Download CSV" variant="outline" icon="⬇️" onPress={() => notify('CSV exported')} />
          <Btn label="View Statements" onPress={() => notify('Open billing statements')} />
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 6, marginBottom: 16 }}>
        {([
          { k: '7d', l: 'Last 7 days' },
          { k: '30d', l: 'Last 30 days' },
          { k: 'qtr', l: 'This Quarter' },
          { k: 'ytd', l: 'Year to Date' },
        ] as const).map((t) => {
          const isActive = period === t.k;
          return (
            <Pressable key={t.k} onPress={() => setPeriod(t.k)} style={{
              paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999,
              backgroundColor: isActive ? C.ink : C.bg, borderWidth: 1, borderColor: isActive ? C.ink : C.line,
            }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: isActive ? '#fff' : C.ink2 }}>{t.l}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={{ flexDirection: 'row', gap: 16, marginBottom: 24 }}>
        {SUMMARY.map((s) => (
          <View key={s.label} style={{ flex: 1, padding: 20, backgroundColor: C.bg, borderRadius: 14, borderWidth: 1, borderColor: C.line }}>
            <Small>{s.label}</Small>
            <Text style={{ fontSize: 26, fontWeight: '800', color: s.color || C.ink, marginTop: 6, letterSpacing: -0.5 }}>{s.value}</Text>
            <Small style={{ marginTop: 4 }}>{s.sub}</Small>
          </View>
        ))}
      </View>

      <View style={{ flexDirection: 'row', gap: 24, marginBottom: 24 }}>
        <Card style={{ flex: 2 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 14 }}>
            <H3>Monthly Trend</H3>
            <Small>Last 6 months</Small>
          </View>
          <MiniBars />
          <View style={{ marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: C.line, flexDirection: 'row', gap: 24 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: C.success }} />
              <Small>Revenue</Small>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: C.successLight }} />
              <Small>Prior months</Small>
            </View>
          </View>
        </Card>

        <Card style={{ flex: 1 }}>
          <H3 style={{ marginBottom: 14 }}>Spending Breakdown</H3>
          <View style={{ gap: 14 }}>
            {SPEND.map((s) => {
              const pct = (s.value / SPEND.reduce((a, x) => a + x.value, 0)) * 100;
              return (
                <View key={s.label}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                    <Text style={{ fontSize: 12, fontWeight: '600', color: C.ink2 }}>{s.label}</Text>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink }}>${s.value}</Text>
                  </View>
                  <View style={{ height: 6, backgroundColor: C.bg3, borderRadius: 3, overflow: 'hidden' }}>
                    <View style={{ height: '100%' as any, width: `${pct}%` as any, backgroundColor: s.color }} />
                  </View>
                </View>
              );
            })}
          </View>
        </Card>
      </View>

      <Card style={{ marginBottom: 24 }}>
        <H3 style={{ marginBottom: 14 }}>ROI Metrics</H3>
        <View style={{ flexDirection: 'row', gap: 16 }}>
          {ROI.map((r) => (
            <View key={r.label} style={{ flex: 1, padding: 16, backgroundColor: C.bg2, borderRadius: 12 }}>
              <Small>{r.label}</Small>
              <Text style={{ fontSize: 22, fontWeight: '800', color: r.color || C.ink, marginTop: 6 }}>{r.value}</Text>
              {r.sub ? <Small style={{ marginTop: 2 }}>{r.sub}</Small> : null}
            </View>
          ))}
        </View>
      </Card>

      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <View style={{ padding: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: C.line }}>
          <H3>Recent Transactions</H3>
          <Badge variant="info">{TX.length} this month</Badge>
        </View>
        <View style={{ flexDirection: 'row', paddingVertical: 12, paddingHorizontal: 20, backgroundColor: C.bg2 }}>
          {[
            { l: 'DATE', f: 1 },
            { l: 'DESCRIPTION', f: 3.6 },
            { l: 'TYPE', f: 1 },
            { l: 'AMOUNT', f: 1 },
          ].map((h) => (
            <Text key={h.l} style={{ flex: h.f, fontSize: 11, fontWeight: '700', color: C.ink3, letterSpacing: 0.6 }}>{h.l}</Text>
          ))}
        </View>
        {TX.map((t, i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 20, borderTopWidth: 1, borderTopColor: C.lineLight }}>
            <Text style={{ flex: 1, fontSize: 12, color: C.ink3, fontWeight: '600' }}>{t.date}</Text>
            <Text style={{ flex: 3.6, fontSize: 13, color: C.ink }}>{t.desc}</Text>
            <View style={{ flex: 1 }}><Badge variant="neutral">{t.kind}</Badge></View>
            <Text style={{ flex: 1, fontSize: 14, fontWeight: '800', color: t.color }}>{t.amt}</Text>
          </View>
        ))}
      </Card>
    </CompanyShell>
  );
}
