import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { H, R, HostShell, Card } from './host/_shell';

const PURPLE = '#6C5CE7';
const GREEN = '#3ECF8E';
const AMBER = '#F59E0B';
const RED = '#EF4444';
const VIOLET = '#A855F7';

type Period = '30d' | '90d' | 'all';

const BREAKDOWN = [
  { label: 'Subscription', amount: '$149.00', pct: 52, color: PURPLE },
  { label: 'Boosts',       amount: '$95.00',  pct: 33, color: GREEN  },
  { label: 'Other',        amount: '$40.00',  pct: 14, color: AMBER  },
];

const MONTHS = [
  { name: 'Jan', other: 15, boosts: 25, sub: 40 },
  { name: 'Feb', other: 10, boosts: 30, sub: 40 },
  { name: 'Mar', other: 20, boosts: 35, sub: 40 },
  { name: 'Apr', other: 5,  boosts: 20, sub: 40 },
];

const TX = [
  { icon: '💳', bg: 'rgba(108,92,231,0.12)', label: 'Pro Plan — Monthly',         date: 'Apr 1, 2026',  amount: '-$49.00',  color: H.ink },
  { icon: '⚡', bg: 'rgba(62,207,142,0.12)',  label: '7-Day Boost — 5th Ave',      date: 'Mar 28, 2026', amount: '-$29.00',  color: H.ink },
  { icon: '💰', bg: 'rgba(62,207,142,0.12)',  label: 'Booking Revenue — 5th Ave', date: 'Mar 25, 2026', amount: '+$4,200',  color: GREEN },
  { icon: '🔓', bg: 'rgba(168,85,247,0.12)',  label: 'Group Unlock',               date: 'Mar 20, 2026', amount: '-$5.00',   color: H.ink },
];

export default function WebRevenueOverviewScreen() {
  const navigation = useNavigation<any>();
  const [period, setPeriod] = React.useState<Period>('30d');

  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  return (
    <HostShell activeKey="WebHostAnalytics" noPadding>
      <View style={s.layout}>
        <Pressable onPress={back}><Text style={s.back}>← Back</Text></Pressable>
        <Text style={s.pageTitle}>Revenue & Spending</Text>

        {/* Period chips */}
        <View style={{ flexDirection: 'row', gap: 6, marginBottom: 20 }}>
          {([
            ['30d', '30 days'],
            ['90d', '90 days'],
            ['all', 'All Time'],
          ] as const).map(([key, label]) => {
            const active = period === key;
            return (
              <Pressable
                key={key}
                onPress={() => setPeriod(key as Period)}
                style={[s.periodBtn, active && { backgroundColor: H.primary, borderColor: H.primary }]}
              >
                <Text style={[s.periodText, active && { color: '#fff' }]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>

        {/* Summary */}
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 20 }}>
          <Summary label="Total Spent"     value="$284"   trend="down" trendText="-12% vs last period" />
          <Summary label="Booking Revenue" value="$4,200" trend="up"   trendText="+1 booking" />
        </View>

        {/* Spending Breakdown */}
        <Section title="Spending Breakdown">
          <Card style={{ padding: 16 }}>
            {BREAKDOWN.map((b, idx) => (
              <View key={b.label} style={{ marginBottom: idx === BREAKDOWN.length - 1 ? 0 : 12 }}>
                <View style={s.bdHeader}>
                  <View style={[s.bdDot, { backgroundColor: b.color }]} />
                  <Text style={s.bdLabel}>{b.label}</Text>
                  <Text style={s.bdAmount}>{b.amount}</Text>
                  <Text style={s.bdPct}>{b.pct}%</Text>
                </View>
                <View style={[s.bdBarBg, { backgroundColor: H.bg2 }]}>
                  <View style={[s.bdBar, { width: `${b.pct}%`, backgroundColor: b.color }]} />
                </View>
              </View>
            ))}
          </Card>
        </Section>

        {/* Monthly Spending */}
        <Section title="Monthly Spending">
          <Card style={{ padding: 16 }}>
            <View style={s.stackedBars}>
              {MONTHS.map((m) => (
                <View key={m.name} style={s.stackedCol}>
                  <View style={s.stackedBar}>
                    <View style={{ height: m.other,  backgroundColor: AMBER }} />
                    <View style={{ height: m.boosts, backgroundColor: GREEN }} />
                    <View style={{ height: m.sub,    backgroundColor: PURPLE, borderTopLeftRadius: 3, borderTopRightRadius: 3 }} />
                  </View>
                  <Text style={s.barLabel}>{m.name}</Text>
                </View>
              ))}
            </View>
            <View style={s.legendRow}>
              <Legend color={PURPLE} text="Sub" />
              <Legend color={GREEN}  text="Boosts" />
              <Legend color={AMBER}  text="Other" />
            </View>
          </Card>
        </Section>

        {/* ROI */}
        <Section title="ROI Metrics">
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Roi value="$15.78" label="per inquiry" />
            <Roi value="$35.50" label="per booking" />
          </View>
        </Section>

        {/* Recent Activity */}
        <Section title="Recent Activity">
          <Card style={{ padding: 16 }}>
            {TX.map((t, idx) => (
              <View
                key={`${t.label}-${idx}`}
                style={[
                  s.txRow,
                  idx !== TX.length - 1 && { borderBottomWidth: 1, borderBottomColor: H.line },
                ]}
              >
                <View style={[s.txIcon, { backgroundColor: t.bg }]}>
                  <Text style={{ fontSize: 18 }}>{t.icon}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.txLabel}>{t.label}</Text>
                  <Text style={s.txDate}>{t.date}</Text>
                </View>
                <Text style={[s.txAmount, { color: t.color }]}>{t.amount}</Text>
              </View>
            ))}
          </Card>
        </Section>
      </View>
    </HostShell>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 20 }}>
      <Text style={s.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function Summary({ label, value, trend, trendText }: {
  label: string; value: string; trend: 'up' | 'down'; trendText: string;
}) {
  const up = trend === 'up';
  return (
    <View style={s.summaryCard}>
      <Text style={s.summaryLabel}>{label}</Text>
      <Text style={s.summaryValue}>{value}</Text>
      <View style={[s.trendPill, { backgroundColor: up ? 'rgba(62,207,142,0.12)' : 'rgba(239,68,68,0.12)' }]}>
        <Text style={[s.trendText, { color: up ? GREEN : RED }]}>{up ? '↑' : '↓'} {trendText}</Text>
      </View>
    </View>
  );
}

function Roi({ value, label }: { value: string; label: string }) {
  return (
    <View style={s.roiCard}>
      <Text style={s.roiValue}>{value}</Text>
      <Text style={s.roiLabel}>{label}</Text>
    </View>
  );
}

function Legend({ color, text }: { color: string; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
      <Text style={{ fontSize: 11, color: H.ink3 }}>{text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  layout: { maxWidth: 620, width: '100%', alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 32 },
  back: { color: H.ink2, fontSize: 14, marginBottom: 16 },
  pageTitle: { fontSize: 20, fontWeight: '800', color: H.ink, marginBottom: 20 },

  periodBtn: {
    paddingVertical: 6, paddingHorizontal: 14, borderRadius: 20,
    borderWidth: 1, borderColor: H.line, backgroundColor: H.bg,
  },
  periodText: { fontSize: 13, fontWeight: '700', color: H.ink2 },

  sectionTitle: { fontSize: 15, fontWeight: '800', color: H.ink, marginBottom: 10 },

  summaryCard: {
    flex: 1, backgroundColor: H.bg, borderWidth: 1, borderColor: H.line,
    borderRadius: R.lg, padding: 16,
  },
  summaryLabel: { fontSize: 12, color: H.ink2, marginBottom: 4 },
  summaryValue: { fontSize: 24, fontWeight: '800', color: H.ink },
  trendPill: { alignSelf: 'flex-start', paddingVertical: 2, paddingHorizontal: 8, borderRadius: 10, marginTop: 6 },
  trendText: { fontSize: 11, fontWeight: '700' },

  bdHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  bdDot: { width: 10, height: 10, borderRadius: 5 },
  bdLabel: { flex: 1, fontSize: 13, color: H.ink },
  bdAmount: { fontSize: 13, fontWeight: '800', color: H.ink },
  bdPct: { fontSize: 12, color: H.ink3, marginLeft: 8 },
  bdBarBg: { height: 6, borderRadius: 3, overflow: 'hidden' },
  bdBar: { height: '100%', borderRadius: 3 },

  stackedBars: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 140 },
  stackedCol: { flex: 1, alignItems: 'center' },
  stackedBar: { width: '100%', overflow: 'hidden' },
  barLabel: { fontSize: 10, color: H.ink3, marginTop: 6 },
  legendRow: { flexDirection: 'row', justifyContent: 'center', gap: 16, marginTop: 12 },

  roiCard: {
    flex: 1, backgroundColor: H.bg, borderWidth: 1, borderColor: H.line,
    borderRadius: R.md, padding: 16, alignItems: 'center',
  },
  roiValue: { fontSize: 20, fontWeight: '800', color: H.ink },
  roiLabel: { fontSize: 12, color: H.ink3, marginTop: 2 },

  txRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  txIcon: {
    width: 40, height: 40, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
  },
  txLabel: { fontSize: 14, fontWeight: '700', color: H.ink },
  txDate: { fontSize: 12, color: H.ink3, marginTop: 1 },
  txAmount: { fontSize: 14, fontWeight: '800' },
});
