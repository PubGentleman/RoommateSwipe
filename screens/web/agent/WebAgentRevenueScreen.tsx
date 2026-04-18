import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { A, R, AgentShell, Card, Btn, H1, H3, H4, Sub, Small, Avatar, ProgressBar } from './_shell';

const PERIODS = ['This Month', 'Last 30 Days', 'Last 90 Days', 'Year to Date'];
const TREND = [
  { month: 'Nov', value: 1800 }, { month: 'Dec', value: 2200 }, { month: 'Jan', value: 1400 },
  { month: 'Feb', value: 2800 }, { month: 'Mar', value: 3200 }, { month: 'Apr', value: 2400 },
];

const TRANSACTIONS = [
  { icon: '✅', name: 'Crown Heights Crew placement', date: 'Apr 15', amount: '+$1,200', status: 'Completed', positive: true },
  { icon: '✅', name: 'Park Slope Squad placement', date: 'Apr 12', amount: '+$1,200', status: 'Completed', positive: true },
  { icon: '💳', name: 'Pro Plan - Monthly', date: 'Apr 10', amount: '-$299', status: 'Charged', positive: true, neutral: true },
  { icon: '⏳', name: 'Astoria Home Hunters placement', date: 'Apr 3', amount: '+$1,200', status: 'Pending', pending: true },
  { icon: '✅', name: 'Williamsburg Creatives placement', date: 'Mar 28', amount: '+$800', status: 'Completed', positive: true },
];

export default function WebAgentRevenueScreen() {
  const [period, setPeriod] = React.useState(0);
  const max = Math.max(...TREND.map((t) => t.value));
  const CHART_H = 168;

  return (
    <AgentShell activeKey="WebAgentRevenue">
      <View style={s.headerRow}>
        <H1>Revenue & Commissions</H1>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <Pressable style={s.bell}><Text style={{ fontSize: 18 }}>🔔</Text></Pressable>
          <Avatar initials="DB" color={A.primary} />
        </View>
      </View>

      <View style={s.tabs}>
        {PERIODS.map((p, i) => (
          <Pressable key={p} onPress={() => setPeriod(i)} style={[s.tab, i === period && s.tabActive]}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: i === period ? A.primaryDark : A.ink2 }}>{p}</Text>
          </Pressable>
        ))}
      </View>

      <View style={s.kpiRow}>
        <KpiCard label="TOTAL EARNED" value="$8,400" />
        <KpiCard label="PLACEMENTS" value="12" />
        <KpiCard label="AVG COMMISSION" value="$700" />
        <KpiCard label="PENDING PAYOUTS" value="$1,200" valueColor={A.warning} />
      </View>

      <Card style={{ marginBottom: 24 }}>
        <H3 style={{ marginBottom: 20 }}>Earnings & Spending Breakdown</H3>
        <View style={{ gap: 16 }}>
          <BreakdownRow label="Monthly Plan Cost" right="-$299 · Pro Plan" rightColor={A.ink2} pct={15} color="#FF6B6B" />
          <BreakdownRow label="Placement Fees Paid" right="$0 · Included in Pro" rightColor={A.ink2} pct={0} color="#FFC107" />
          <BreakdownRow label="Commission Earned" right="+$2,400" rightColor={A.success} pct={75} color={A.success} />
          <BreakdownRow label="Net Income" right="+$2,101" rightColor={A.success} rightBold pct={65} color="#22c55e" />
        </View>
      </Card>

      <Card style={{ marginBottom: 24 }}>
        <H3 style={{ marginBottom: 20 }}>6-Month Commission Trend</H3>
        <View style={s.chartFrame}>
          {TREND.map((t) => {
            const h = Math.max(8, Math.round((t.value / max) * CHART_H));
            return (
              <View key={t.month} style={{ flex: 1, alignItems: 'center' }}>
                <View style={{ flex: 1, justifyContent: 'flex-end', width: '70%' }}>
                  <View style={{ width: '100%', height: h, backgroundColor: '#3b82f6', borderRadius: 4 }} />
                </View>
                <Text style={{ fontSize: 12, color: A.ink3, marginTop: 6 }}>{t.month}</Text>
              </View>
            );
          })}
        </View>
      </Card>

      <Card style={{ marginBottom: 24 }}>
        <H3 style={{ marginBottom: 20 }}>ROI Metrics</H3>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
          <RoiBox label="Revenue per Group" value="$1,050" />
          <RoiBox label="Avg Time to Placement" value="14 days" />
          <RoiBox label="Conversion Rate" value="67%" valueColor={A.success} />
          <RoiBox label="Cost per Placement" value="$24.92" />
        </View>
      </Card>

      <Card style={{ marginBottom: 24 }}>
        <H3 style={{ marginBottom: 16 }}>Recent Transactions</H3>
        {TRANSACTIONS.map((t, i) => (
          <View key={i} style={[s.txRow, i < TRANSACTIONS.length - 1 && { borderBottomWidth: 1, borderBottomColor: A.line }]}>
            <Text style={{ fontSize: 20 }}>{t.icon}</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: A.ink }}>{t.name}</Text>
              <Small style={{ marginTop: 2 }}>{t.date}</Small>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: t.pending ? A.warning : t.neutral ? A.ink : A.success }}>{t.amount}</Text>
              <View style={[s.statusChip, { backgroundColor: t.pending ? 'rgba(255,193,7,0.12)' : 'rgba(34,197,94,0.12)' }]}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: t.pending ? A.warning : A.success }}>{t.status}</Text>
              </View>
            </View>
          </View>
        ))}
      </Card>

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 }}>
          <Text style={{ fontSize: 16, color: A.info }}>ℹ️</Text>
          <H3>Your Current Plan</H3>
        </View>
        <View style={{ backgroundColor: A.bg2, borderRadius: R.md, padding: 20 }}>
          <H4 style={{ color: A.info, marginBottom: 4 }}>Pro Plan</H4>
          <Small style={{ marginBottom: 12 }}>$299/month</Small>
          <View style={{ gap: 12, marginBottom: 16 }}>
            {['$99 placement fee', 'AI group suggestions', '25 active groups', 'Priority matching'].map((p) => (
              <View key={p} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ color: A.success, fontSize: 14 }}>✓</Text>
                <Text style={{ fontSize: 13, color: A.ink2 }}>{p}</Text>
              </View>
            ))}
          </View>
          <Btn label="Upgrade to Elite" full />
        </View>
      </Card>
    </AgentShell>
  );
}

function KpiCard({ label, value, valueColor }: { label: string; value: string; valueColor?: string }) {
  return (
    <View style={{ flex: 1, padding: 20, backgroundColor: A.bg, borderRadius: R.lg, borderWidth: 1, borderColor: A.line }}>
      <Text style={{ fontSize: 11, fontWeight: '700', color: A.ink3, letterSpacing: 0.5, marginBottom: 8 }}>{label}</Text>
      <Text style={{ fontSize: 32, fontWeight: '800', color: valueColor || A.ink }}>{value}</Text>
    </View>
  );
}

function BreakdownRow({ label, right, rightColor, rightBold, pct, color }: { label: string; right: string; rightColor: string; rightBold?: boolean; pct: number; color: string }) {
  return (
    <View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
        <Text style={{ fontWeight: '700', fontSize: 14, color: A.ink }}>{label}</Text>
        <Text style={{ color: rightColor, fontSize: 14, fontWeight: rightBold ? '800' : '600' }}>{right}</Text>
      </View>
      <ProgressBar pct={pct} color={color} h={10} />
    </View>
  );
}

function RoiBox({ label, value, valueColor }: { label: string; value: string; valueColor?: string }) {
  return (
    <View style={{ flex: 1, minWidth: 200, padding: 16, backgroundColor: A.bg2, borderRadius: R.md }}>
      <Small style={{ marginBottom: 4 }}>{label}</Small>
      <Text style={{ fontSize: 24, fontWeight: '800', color: valueColor || A.ink }}>{value}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 },
  bell: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: A.bg, borderWidth: 1, borderColor: A.line },
  tabs: { flexDirection: 'row', gap: 4, padding: 4, backgroundColor: A.bg, borderRadius: R.md, borderWidth: 1, borderColor: A.line, alignSelf: 'flex-start', marginBottom: 24 },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: R.sm },
  tabActive: { backgroundColor: A.primaryLight },
  kpiRow: { flexDirection: 'row', gap: 16, marginBottom: 24 },
  chartFrame: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 200, backgroundColor: A.bg2, borderRadius: R.md, padding: 16 },
  txRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 16 },
  statusChip: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: R.sm },
});
