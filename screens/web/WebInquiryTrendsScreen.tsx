import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { H, R, HostShell, Card } from './host/_shell';
import { notify } from './_actions';

const BLUE = '#3B82F6';
const PURPLE = '#8B5CF6';
const VIOLET = '#A855F7';
const AMBER = '#F59E0B';
const GREEN = '#22C55E';
const TEAL_GREEN = '#10B981';
const GOOD = '#3ECF8E';
const RED = '#EF4444';
const GRAY = '#9CA3AF';
const GOLD = '#FACC15';

type Period = '7d' | '30d' | '90d';

const FUNNEL = [
  { label: 'Views', count: '4,230', width: 100, pct: '100%', color: BLUE },
  { label: 'Saves', count: '312', width: 74, pct: '7.4%', color: PURPLE },
  { label: 'Inquiries', count: '86', width: 50, pct: '2.0%', color: AMBER },
  { label: 'Accepted', count: '24', width: 28, pct: '0.6%', color: GREEN },
  { label: 'Booked', count: '8', width: 14, pct: '0.2%', color: TEAL_GREEN },
];

const STATUS = [
  { label: 'Pending',  color: AMBER, count: 14, pct: 35 },
  { label: 'Accepted', color: GREEN, count: 12, pct: 30 },
  { label: 'Passed',   color: RED,   count: 8,  pct: 20 },
  { label: 'Expired',  color: GRAY,  count: 6,  pct: 15 },
];

const TOP = [
  { rank: 1, title: 'Bright 3BR on 5th Ave',   count: 18 },
  { rank: 2, title: 'Modern 2BR Williamsburg', count: 14 },
  { rank: 3, title: 'Cozy Studio East Village', count: 9 },
];

export default function WebInquiryTrendsScreen() {
  const navigation = useNavigation<any>();
  const [period, setPeriod] = React.useState<Period>('30d');

  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  return (
    <HostShell activeKey="WebHostAnalytics" noPadding>
      <View style={s.layout}>
        <Pressable onPress={back}><Text style={s.back}>← Back</Text></Pressable>
        <Text style={s.pageTitle}>Inquiry Trends</Text>

        {/* Period selector */}
        <View style={{ flexDirection: 'row', gap: 6, marginBottom: 20 }}>
          {([
            ['7d', '7 days'],
            ['30d', '30 days'],
            ['90d', '90 days'],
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

        {/* Conversion Funnel */}
        <Section icon="📊" iconColor={BLUE} title="Conversion Funnel">
          <Card style={{ padding: 20 }}>
            {FUNNEL.map((f, idx) => (
              <View key={f.label} style={{ marginBottom: idx === FUNNEL.length - 1 ? 0 : 14 }}>
                <View style={s.funnelLabelRow}>
                  <Text style={s.funnelLabel}>{f.label}</Text>
                  <Text style={s.funnelCount}>{f.count}</Text>
                </View>
                <View style={[s.funnelBarBg, { backgroundColor: H.bg2 }]}>
                  <View style={[s.funnelBar, { width: `${f.width}%`, backgroundColor: f.color }]}>
                    <Text style={s.funnelPct}>{f.pct}</Text>
                  </View>
                </View>
              </View>
            ))}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
              <Callout value="2.0%"  label="View to Inquiry" />
              <Callout value="27.9%" label="Inquiry to Accept" />
              <Callout value="0.2%"  label="Overall" />
            </View>
          </Card>
        </Section>

        {/* Inquiry Status */}
        <Section icon="📈" iconColor={AMBER} title="Inquiry Status">
          <Card style={{ padding: 16 }}>
            {STATUS.map((row) => (
              <View key={row.label} style={s.statusRow}>
                <View style={[s.statusDot, { backgroundColor: row.color }]} />
                <Text style={s.statusLabel}>{row.label}</Text>
                <Text style={s.statusCount}>{row.count}</Text>
                <View style={[s.statusBarWrap, { backgroundColor: H.bg2 }]}>
                  <View style={[s.statusBar, { width: `${row.pct}%`, backgroundColor: row.color }]} />
                </View>
                <Text style={s.statusPct}>{row.pct}%</Text>
              </View>
            ))}
          </Card>
        </Section>

        {/* Response Time Trend */}
        <Section icon="⏱" iconColor={PURPLE} title="Response Time Trend">
          <Card style={{ padding: 16 }}>
            <View style={s.responseAvg}>
              <Text style={s.responseAvgText}>Average: 2.4 hours</Text>
              <View style={[s.responseBadge, { backgroundColor: GOOD }]}>
                <Text style={{ color: '#fff', fontSize: 12, fontWeight: '800' }}>Great</Text>
              </View>
            </View>
          </Card>
        </Section>

        {/* Super Interest callout */}
        <View style={[s.superCallout, { backgroundColor: 'rgba(255,215,0,0.08)', borderColor: 'rgba(255,215,0,0.25)' }]}>
          <Text style={{ fontSize: 14, color: GOLD }}>⭐</Text>
          <Text style={s.superText}>18% of inquiries are Super Interests</Text>
        </View>

        {/* Top Listings */}
        <Section icon="🏆" iconColor={H.primary} title="Top Listings by Inquiries">
          <Card style={{ padding: 16 }}>
            {TOP.map((row, idx) => (
              <Pressable
                key={row.rank}
                onPress={() => notify(`Open ${row.title}`)}
                style={[
                  s.topRow,
                  idx !== TOP.length - 1 && { borderBottomWidth: 1, borderBottomColor: H.line },
                ]}
              >
                <Text style={s.topRank}>{row.rank}.</Text>
                <Text style={s.topTitle}>{row.title}</Text>
                <Text style={[s.topCount, { color: H.primary }]}>{row.count}</Text>
                <Text style={{ color: H.ink3, fontSize: 16 }}>›</Text>
              </Pressable>
            ))}
          </Card>
        </Section>
      </View>
    </HostShell>
  );
}

function Section({ icon, iconColor, title, children }: { icon: string; iconColor: string; title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <Text style={{ color: iconColor, fontSize: 15 }}>{icon}</Text>
        <Text style={s.sectionTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

function Callout({ value, label }: { value: string; label: string }) {
  return (
    <View style={[s.callout, { backgroundColor: H.bg2 }]}>
      <Text style={[s.calloutValue, { color: H.primary }]}>{value}</Text>
      <Text style={s.calloutLabel}>{label}</Text>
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

  sectionTitle: { fontSize: 15, fontWeight: '800', color: H.ink },

  funnelLabelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  funnelLabel: { fontSize: 13, fontWeight: '700', color: H.ink },
  funnelCount: { fontSize: 13, fontWeight: '800', color: H.ink },
  funnelBarBg: { height: 24, borderRadius: 6, overflow: 'hidden' },
  funnelBar: { height: '100%', borderRadius: 6, justifyContent: 'center', paddingHorizontal: 8 },
  funnelPct: { fontSize: 11, fontWeight: '800', color: '#fff' },

  callout: { flex: 1, alignItems: 'center', paddingVertical: 12, paddingHorizontal: 8, borderRadius: R.md },
  calloutValue: { fontSize: 20, fontWeight: '800' },
  calloutLabel: { fontSize: 11, color: H.ink3, marginTop: 2 },

  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  statusDot: { width: 10, height: 10, borderRadius: 5 },
  statusLabel: { fontSize: 13, color: H.ink, flex: 1 },
  statusCount: { fontSize: 13, fontWeight: '800', color: H.ink, width: 30, textAlign: 'right' },
  statusBarWrap: { width: 80, height: 6, borderRadius: 3, overflow: 'hidden' },
  statusBar: { height: '100%', borderRadius: 3 },
  statusPct: { fontSize: 12, color: H.ink3, width: 36, textAlign: 'right' },

  responseAvg: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  responseAvgText: { fontSize: 14, color: H.ink, flex: 1 },
  responseBadge: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: 10 },

  superCallout: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    padding: 12, borderRadius: R.md, borderWidth: 1, marginBottom: 20,
  },
  superText: { fontSize: 13, color: H.ink },

  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 },
  topRank: { fontSize: 14, fontWeight: '800', color: H.ink3, width: 24 },
  topTitle: { flex: 1, fontSize: 14, color: H.ink },
  topCount: { fontSize: 14, fontWeight: '800' },
});
