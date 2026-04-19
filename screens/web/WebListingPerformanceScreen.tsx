import React from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { H, R, HostShell, Card } from './host/_shell';
import { notify } from './_actions';

const PURPLE = '#6C5CE7';
const BLUE = '#3B82F6';
const VIOLET = '#A855F7';
const AMBER = '#F59E0B';
const GREEN = '#3ECF8E';
const RED = '#EF4444';

type Period = '7d' | '30d' | '90d';

export default function WebListingPerformanceScreen() {
  const navigation = useNavigation<any>();
  const [period, setPeriod] = React.useState<Period>('7d');

  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  const viewBars = [45, 60, 35, 80, 55, 100, 70];
  const inquiryBars = [30, 50, 20, 60, 100, 40, 70];
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  return (
    <HostShell activeKey="WebMyListings" noPadding>
      <View style={s.layout}>
        <Pressable onPress={back}>
          <Text style={s.back}>← Back</Text>
        </Pressable>
        <Text style={s.pageTitle}>Listing Performance</Text>

        {/* Listing header */}
        <View style={s.listingHeader}>
          <View
            style={[
              s.listingThumb,
              Platform.OS === 'web'
                ? ({ backgroundImage: `linear-gradient(135deg, ${H.secondary}, ${H.info})` } as any)
                : { backgroundColor: H.secondary },
            ]}
          />
          <View>
            <Text style={s.listingTitle}>Bright 3BR on 5th Ave</Text>
            <Text style={s.listingAddr}>Park Slope, Brooklyn</Text>
            <Text style={[s.listingPrice, { color: H.primary }]}>$4,200/mo · 3 BR / 1.5 BA</Text>
          </View>
        </View>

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
                style={[
                  s.periodBtn,
                  active && { backgroundColor: H.primary, borderColor: H.primary },
                ]}
              >
                <Text style={[s.periodText, active && { color: '#fff' }]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>

        {/* Stats grid */}
        <View style={s.statsGrid}>
          <StatCard icon="👁" iconColor={BLUE} value="1,247" label="Total Views" trend="up" trendText="+12%" />
          <StatCard icon="👤" iconColor={VIOLET} value="834" label="Unique Visitors" trend="up" trendText="+8%" />
          <StatCard icon="🔖" iconColor={AMBER} value="67" label="Saves" trend="up" trendText="+23%" />
          <StatCard icon="💬" iconColor={GREEN} value="18" label="Inquiries" trend="down" trendText="-5%" />
        </View>

        {/* Views over time */}
        <Section icon="📊" iconColor={BLUE} title="Views Over Time">
          <ChartCard bars={viewBars} barColor={BLUE} labels={days} />
        </Section>

        {/* Inquiries over time */}
        <Section icon="💬" iconColor={GREEN} title="Inquiries Over Time">
          <ChartCard bars={inquiryBars} barColor={GREEN} labels={days} />
        </Section>

        {/* Response time */}
        <Section icon="⏱" iconColor={GREEN} title="Response Time">
          <Card style={{ padding: 16 }}>
            <Text style={s.responseValue}>1.8 hours</Text>
            <View style={s.responseBarBg}>
              <View style={[s.responseBarFill, { width: '85%', backgroundColor: GREEN }]} />
            </View>
            <Text style={[s.responseLabel, { color: GREEN }]}>Excellent — Under 2 hours</Text>
          </Card>
        </Section>

        {/* Boost impact */}
        <Section icon="⚡" iconColor={VIOLET} title="Boost Impact">
          <Card style={{ padding: 16 }}>
            <View style={s.boostRow}>
              <Text style={s.boostLabel}>Views during boost</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={s.boostValue}>342</Text>
                <Trend kind="up" text="+58%" />
              </View>
            </View>
            <View style={s.boostRow}>
              <Text style={s.boostLabel}>Views before boost</Text>
              <Text style={s.boostValueMuted}>217</Text>
            </View>
            <View style={[s.boostRow, { marginTop: 8 }]}>
              <Text style={s.boostLabel}>Inquiries during boost</Text>
              <Text style={s.boostValue}>12</Text>
            </View>
            <View style={s.boostRow}>
              <Text style={s.boostLabel}>Inquiries before boost</Text>
              <Text style={s.boostValueMuted}>5</Text>
            </View>
          </Card>
        </Section>

        {/* CTAs */}
        <Pressable
          onPress={() => { try { navigation.navigate('WebListingBoost' as any); } catch { notify('Opening boost'); } }}
          style={[
            s.ctaBtn,
            Platform.OS === 'web'
              ? ({ backgroundImage: `linear-gradient(90deg, ${H.primary}, #FF8A7A)` } as any)
              : { backgroundColor: H.primary },
          ]}
        >
          <Text style={[s.ctaText, { color: '#fff' }]}>⚡ Boost This Listing</Text>
        </Pressable>
        <Pressable
          onPress={() => { try { navigation.navigate('WebComparativeInsights' as any); } catch { notify('Opening comparison'); } }}
          style={[s.ctaBtn, { backgroundColor: H.bg, borderWidth: 1.5, borderColor: PURPLE }]}
        >
          <Text style={[s.ctaText, { color: PURPLE }]}>📊 Compare to Area</Text>
        </Pressable>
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

function StatCard({ icon, iconColor, value, label, trend, trendText }: {
  icon: string; iconColor: string; value: string; label: string; trend: 'up' | 'down'; trendText: string;
}) {
  return (
    <View style={s.statCard}>
      <Text style={[s.statIcon, { color: iconColor }]}>{icon}</Text>
      <Text style={s.statValue}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
      <View style={{ marginTop: 6, alignSelf: 'center' }}>
        <Trend kind={trend} text={trendText} />
      </View>
    </View>
  );
}

function Trend({ kind, text }: { kind: 'up' | 'down'; text: string }) {
  const up = kind === 'up';
  return (
    <View style={[s.trendPill, { backgroundColor: up ? 'rgba(62,207,142,0.12)' : 'rgba(239,68,68,0.12)' }]}>
      <Text style={[s.trendText, { color: up ? GREEN : RED }]}>{up ? '↑' : '↓'} {text}</Text>
    </View>
  );
}

function ChartCard({ bars, barColor, labels }: { bars: number[]; barColor: string; labels: string[] }) {
  return (
    <Card style={{ padding: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 80 }}>
        {bars.map((h, i) => (
          <View key={i} style={{ flex: 1, minWidth: 8, height: `${h}%`, backgroundColor: barColor, borderTopLeftRadius: 3, borderTopRightRadius: 3 }} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
        {labels.map((l) => <Text key={l} style={{ fontSize: 10, color: H.ink3 }}>{l}</Text>)}
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  layout: { maxWidth: 620, width: '100%', alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 32 },
  back: { color: H.ink2, fontSize: 14, marginBottom: 16 },
  pageTitle: { fontSize: 20, fontWeight: '800', color: H.ink, marginBottom: 20 },

  listingHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: H.bg, borderWidth: 1, borderColor: H.line, borderRadius: R.lg,
    padding: 14, marginBottom: 20,
  },
  listingThumb: { width: 64, height: 64, borderRadius: 12 },
  listingTitle: { fontSize: 16, fontWeight: '800', color: H.ink },
  listingAddr: { fontSize: 13, color: H.ink2, marginTop: 2 },
  listingPrice: { fontSize: 13, fontWeight: '800', marginTop: 3 },

  periodBtn: {
    paddingVertical: 6, paddingHorizontal: 14, borderRadius: 20,
    borderWidth: 1, borderColor: H.line, backgroundColor: H.bg,
  },
  periodText: { fontSize: 13, fontWeight: '700', color: H.ink2 },

  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 20 },
  statCard: {
    flexBasis: '48%', flexGrow: 1,
    backgroundColor: H.bg, borderWidth: 1, borderColor: H.line,
    borderRadius: R.md, padding: 16, alignItems: 'center',
  },
  statIcon: { fontSize: 18, marginBottom: 6 },
  statValue: { fontSize: 24, fontWeight: '800', color: H.ink },
  statLabel: { fontSize: 12, color: H.ink2, marginTop: 2 },

  trendPill: { paddingVertical: 2, paddingHorizontal: 8, borderRadius: 10, alignSelf: 'flex-start' },
  trendText: { fontSize: 11, fontWeight: '700' },

  sectionTitle: { fontSize: 15, fontWeight: '800', color: H.ink },

  responseValue: { fontSize: 20, fontWeight: '800', color: H.ink, marginBottom: 8 },
  responseBarBg: { height: 8, borderRadius: 4, backgroundColor: H.bg2, overflow: 'hidden' },
  responseBarFill: { height: '100%', borderRadius: 4 },
  responseLabel: { fontSize: 12, fontWeight: '700', marginTop: 6 },

  boostRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  boostLabel: { fontSize: 13, color: H.ink2 },
  boostValue: { fontSize: 14, fontWeight: '800', color: H.ink },
  boostValueMuted: { fontSize: 14, color: H.ink3 },

  ctaBtn: {
    width: '100%', paddingVertical: 14, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center', marginBottom: 10,
  },
  ctaText: { fontSize: 15, fontWeight: '800' },
});
