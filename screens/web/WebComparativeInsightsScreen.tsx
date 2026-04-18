import React from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { H, R, HostShell, Card } from './host/_shell';

const GREEN_BRIGHT = '#4ADE80';
const GREEN = '#3ECF8E';
const VIOLET = '#A855F7';
const AMBER = '#F59E0B';
const RED = '#EF4444';
const MUTED_AVATAR = '#888888';

type Listing = { id: string; name: string };
const LISTINGS: Listing[] = [
  { id: 'l1', name: 'Bright 3BR on 5th Ave' },
  { id: 'l2', name: 'Modern 2BR Williamsburg' },
];

export default function WebComparativeInsightsScreen() {
  const navigation = useNavigation<any>();
  const [selected, setSelected] = React.useState<string>('l1');

  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  return (
    <HostShell activeKey="WebHostAnalytics" noPadding>
      <View style={s.layout}>
        <Pressable onPress={back}><Text style={s.back}>← Back</Text></Pressable>
        <Text style={s.pageTitle}>How You Compare</Text>

        {/* Listing chips */}
        <View style={s.chipRow}>
          {LISTINGS.map((l) => {
            const active = selected === l.id;
            return (
              <Pressable
                key={l.id}
                onPress={() => setSelected(l.id)}
                style={[
                  s.chip,
                  active && { borderColor: H.primary, backgroundColor: 'rgba(255,107,107,0.10)' },
                ]}
              >
                <Text style={[s.chipText, active && { color: H.primary }]}>{l.name}</Text>
              </Pressable>
            );
          })}
        </View>

        {/* Score card */}
        <View style={s.scoreCard}>
          <ScoreRing value={78} />
          <Text style={s.scoreLabel}>Competitiveness Score</Text>
          <Text style={s.rankText}>You rank <Text style={{ color: GREEN_BRIGHT, fontWeight: '800' }}>Top 22%</Text> in Park Slope</Text>
        </View>

        {/* Price comparison */}
        <Section title="Price Comparison">
          <Card style={{ padding: 16 }}>
            <Text style={s.priceRangeText}>Area range: $2,800 — $5,200</Text>
            <View style={s.priceBarContainer}>
              <View style={[s.priceBar, { backgroundColor: H.bg2 }]} />
              {/* Median marker @ 50% */}
              <View style={[s.priceMarker, { left: '50%', marginLeft: -10, alignItems: 'center' }]}>
                <View style={[s.medianLine, { backgroundColor: H.ink3 }]} />
                <Text style={[s.medianLabel, { color: H.ink3 }]}>Median</Text>
              </View>
              {/* Your price marker @ 58% */}
              <View style={[s.priceMarker, { left: '58%', marginLeft: -16, alignItems: 'center' }]}>
                <View style={[s.priceDot, { backgroundColor: GREEN }]} />
                <Text style={s.yourPriceLabel}>$4,200</Text>
              </View>
            </View>
            <View style={{ alignItems: 'center', marginTop: 6 }}>
              <View style={[s.verdictBadge, { backgroundColor: 'rgba(62,207,142,0.12)' }]}>
                <Text style={{ color: GREEN, fontSize: 12, fontWeight: '800' }}>At Market</Text>
              </View>
            </View>
          </Card>
        </Section>

        {/* Views comparison */}
        <Section title="Views (30 days)">
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <MetricCard icon="👤" iconColor={VIOLET} value="1,247" label="You" pillText="Top 18%" pillColor={GREEN_BRIGHT} pillBg="rgba(78,173,80,0.12)" />
            <MetricCard icon="👥" iconColor={MUTED_AVATAR} value="890" label="Area Avg" />
          </View>
        </Section>

        {/* Response time comparison */}
        <Section title="Response Time">
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <MetricCard icon="👤" iconColor={VIOLET} value="1.8h" label="You" pillText="Top 10%" pillColor={GREEN_BRIGHT} pillBg="rgba(78,173,80,0.12)" />
            <MetricCard icon="👥" iconColor={MUTED_AVATAR} value="6.2h" label="Area Avg" />
          </View>
        </Section>

        {/* Area snapshot */}
        <Section title="Area Snapshot">
          <Card style={{ padding: 16 }}>
            <AreaRow icon="🏠" text="142 active listings" />
            <AreaRow icon="💰" text="Median: $3,800/mo" />
            <AreaRow icon="✅" text="Top amenities: Laundry, Dishwasher, Pet-friendly, Elevator" />
            <AreaRow icon="📷" text="Avg photos: 8 per listing" />
          </Card>
        </Section>

        {/* Improvement tips */}
        <Section title="Improvement Tips">
          <Tip
            icon="📷"
            impact="HIGH"
            impactColor={RED}
            impactBg="rgba(239,68,68,0.12)"
            title="Add more photos"
            desc="Listings with 10+ photos get 2.3x more inquiries. You currently have 6 photos."
          />
          <Tip
            icon="📝"
            impact="MEDIUM"
            impactColor={AMBER}
            impactBg="rgba(245,158,11,0.12)"
            title="Expand description"
            desc="Your listing description is shorter than average. Add details about the neighborhood and nearby transit."
          />
          <Tip
            icon="⚡"
            impact="LOW"
            impactColor={GREEN}
            impactBg="rgba(62,207,142,0.12)"
            title="Consider a boost"
            desc="Boosted listings in Park Slope see an average 45% increase in views for 7 days."
          />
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

function ScoreRing({ value }: { value: number }) {
  // Use conic-gradient on web to render the ring fill at the right percentage.
  const pct = Math.max(0, Math.min(100, value));
  const fillStyle = Platform.OS === 'web'
    ? ({
        backgroundImage: `conic-gradient(${GREEN_BRIGHT} ${pct * 3.6}deg, ${H.bg2} 0deg)`,
      } as any)
    : { backgroundColor: GREEN_BRIGHT };
  return (
    <View style={s.scoreRingWrap}>
      <View style={[s.scoreRingOuter, fillStyle]}>
        <View style={s.scoreRingInner}>
          <Text style={s.scoreNumber}>{value}</Text>
        </View>
      </View>
    </View>
  );
}

function MetricCard({ icon, iconColor, value, label, pillText, pillColor, pillBg }: {
  icon: string; iconColor: string; value: string; label: string;
  pillText?: string; pillColor?: string; pillBg?: string;
}) {
  return (
    <View style={s.metricCard}>
      <Text style={[s.metricIcon, { color: iconColor }]}>{icon}</Text>
      <Text style={s.metricValue}>{value}</Text>
      <Text style={s.metricLabel}>{label}</Text>
      {pillText ? (
        <View style={[s.percentilePill, { backgroundColor: pillBg }]}>
          <Text style={{ fontSize: 11, fontWeight: '700', color: pillColor }}>{pillText}</Text>
        </View>
      ) : null}
    </View>
  );
}

function AreaRow({ icon, text }: { icon: string; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
      <Text style={{ fontSize: 14, color: H.ink3 }}>{icon}</Text>
      <Text style={{ fontSize: 13, color: H.ink, flex: 1 }}>{text}</Text>
    </View>
  );
}

function Tip({ icon, impact, impactColor, impactBg, title, desc }: {
  icon: string; impact: string; impactColor: string; impactBg: string; title: string; desc: string;
}) {
  return (
    <Card style={{ padding: 14, marginBottom: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <View style={[s.tipIconBg, { backgroundColor: 'rgba(168,85,247,0.12)' }]}>
          <Text style={{ color: VIOLET, fontSize: 14 }}>{icon}</Text>
        </View>
        <View style={[s.impactBadge, { backgroundColor: impactBg }]}>
          <Text style={{ color: impactColor, fontSize: 10, fontWeight: '800', letterSpacing: 0.5 }}>{impact}</Text>
        </View>
      </View>
      <Text style={s.tipTitle}>{title}</Text>
      <Text style={s.tipDesc}>{desc}</Text>
    </Card>
  );
}

const s = StyleSheet.create({
  layout: { maxWidth: 620, width: '100%', alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 32 },
  back: { color: H.ink2, fontSize: 14, marginBottom: 16 },
  pageTitle: { fontSize: 20, fontWeight: '800', color: H.ink, marginBottom: 20 },

  chipRow: { flexDirection: 'row', gap: 8, marginBottom: 20, flexWrap: 'wrap' },
  chip: {
    paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20,
    borderWidth: 1.5, borderColor: H.line, backgroundColor: H.bg,
  },
  chipText: { fontSize: 13, fontWeight: '700', color: H.ink2 },

  scoreCard: {
    backgroundColor: H.bg, borderWidth: 1, borderColor: H.line,
    borderRadius: R.lg, padding: 24, alignItems: 'center', marginBottom: 20,
  },
  scoreRingWrap: { marginBottom: 12 },
  scoreRingOuter: {
    width: 100, height: 100, borderRadius: 50,
    alignItems: 'center', justifyContent: 'center',
  },
  scoreRingInner: {
    width: 88, height: 88, borderRadius: 44, backgroundColor: H.bg,
    alignItems: 'center', justifyContent: 'center',
  },
  scoreNumber: { fontSize: 32, fontWeight: '800', color: H.ink },
  scoreLabel: { fontSize: 12, color: H.ink3 },
  rankText: { fontSize: 14, color: H.ink2, marginTop: 8 },

  sectionTitle: { fontSize: 15, fontWeight: '800', color: H.ink, marginBottom: 10 },

  priceRangeText: { fontSize: 13, color: H.ink2, marginBottom: 10 },
  priceBarContainer: { position: 'relative', height: 56, marginBottom: 4 },
  priceBar: { position: 'absolute', top: 22, left: 0, right: 0, height: 8, borderRadius: 4 },
  priceMarker: { position: 'absolute', top: 0 },
  medianLine: { width: 2, height: 36, marginTop: 4 },
  medianLabel: { fontSize: 10, marginTop: 2 },
  priceDot: { width: 14, height: 14, borderRadius: 7, marginTop: 18 },
  yourPriceLabel: { fontSize: 11, fontWeight: '800', color: H.ink, marginTop: 4 },
  verdictBadge: { paddingVertical: 4, paddingHorizontal: 12, borderRadius: 10 },

  metricCard: {
    flex: 1, backgroundColor: H.bg, borderWidth: 1, borderColor: H.line,
    borderRadius: R.md, padding: 14, alignItems: 'center',
  },
  metricIcon: { fontSize: 14, marginBottom: 4 },
  metricValue: { fontSize: 20, fontWeight: '800', color: H.ink },
  metricLabel: { fontSize: 12, color: H.ink3, marginTop: 2 },
  percentilePill: { paddingVertical: 2, paddingHorizontal: 8, borderRadius: 8, marginTop: 6 },

  tipIconBg: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  impactBadge: { paddingVertical: 2, paddingHorizontal: 8, borderRadius: 6 },
  tipTitle: { fontSize: 14, fontWeight: '800', color: H.ink, marginBottom: 4 },
  tipDesc: { fontSize: 13, color: H.ink2, lineHeight: 19 },
});
