import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { H, R, HostShell, Card } from './host/_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getMarketPosition, getAreaSnapshot, getImprovementTips, MarketPosition, AreaSnapshot, ImprovementTip } from '../../services/comparativeService';
import { getMyListings } from '../../services/listingService';

import { palette } from '../../constants/tokens';
const GREEN_BRIGHT = '#4ADE80';
const GREEN = '#3ECF8E';
const PI_ACCENT = palette.amber;
const AMBER = '#F59E0B';
const RED = '#EF4444';
const MUTED = '#888888';

const IMPACT_COLOR: Record<string, { color: string; bg: string }> = {
  high: { color: RED, bg: 'rgba(239,68,68,0.12)' },
  medium: { color: AMBER, bg: 'rgba(245,158,11,0.12)' },
  low: { color: GREEN, bg: 'rgba(62,207,142,0.12)' },
};

const VERDICT: Record<MarketPosition['priceVerdict'], { label: string; color: string; bg: string }> = {
  below_market: { label: 'Below Market', color: GREEN, bg: 'rgba(62,207,142,0.12)' },
  at_market:    { label: 'At Market',    color: GREEN, bg: 'rgba(62,207,142,0.12)' },
  above_market: { label: 'Above Market', color: RED,   bg: 'rgba(239,68,68,0.12)' },
};

function pct(p?: number) { return Math.max(0, Math.min(100, Math.round(p ?? 0))); }

export default function WebComparativeInsightsScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const back = () => { try { if (navigation.canGoBack?.()) navigation.goBack(); else navigation.navigate('WebHostAnalytics' as any); } catch { /* no-op */ } };

  const [listings, setListings] = useState<any[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [position, setPosition] = useState<MarketPosition | null>(null);
  const [area, setArea] = useState<AreaSnapshot | null>(null);
  const [loadingListings, setLoadingListings] = useState(true);
  const [loadingPos, setLoadingPos] = useState(false);

  const loadListings = useCallback(async () => {
    if (!user) { setLoadingListings(false); return; }
    setLoadingListings(true);
    try {
      const ls = await getMyListings(user.id);
      setListings(ls || []);
      if ((ls || []).length > 0 && !selected) setSelected(ls[0].id);
    } catch (e: any) {
      notify(e?.message || 'Could not load listings');
    } finally {
      setLoadingListings(false);
    }
  }, [user?.id]);

  useEffect(() => { loadListings(); }, [loadListings]);

  useEffect(() => {
    if (!user || !selected) return;
    const sel = listings.find((l) => l.id === selected);
    if (!sel) return;
    setLoadingPos(true);
    (async () => {
      try {
        const [pos, snap] = await Promise.all([
          getMarketPosition(selected, user.id),
          getAreaSnapshot(sel.neighborhood || sel.city || 'Unknown', sel.city || 'Unknown'),
        ]);
        setPosition(pos);
        setArea(snap);
      } catch (e: any) {
        notify(e?.message || 'Could not load market data');
      } finally {
        setLoadingPos(false);
      }
    })();
  }, [user?.id, selected, listings]);

  const tips: ImprovementTip[] = useMemo(() => (position ? getImprovementTips(position) : []), [position]);

  const body = (
    <View style={s.layout}>
      <Pressable onPress={back}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 16 }}>
          <Feather name="arrow-left" size={14} color={H.ink2} />
          <Text style={s.back}>Back</Text>
        </View>
      </Pressable>
      <Text style={s.pageTitle}>How You Compare</Text>

      {loadingListings ? (
        <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={H.primary} /></View>
      ) : listings.length === 0 ? (
        <Card style={{ padding: 32, alignItems: 'center' }}>
          <Feather name="home" size={28} color={H.ink3} />
          <Text style={{ marginTop: 12, fontWeight: '700', color: H.ink, fontSize: 15 }}>No listings to compare</Text>
          <Text style={{ marginTop: 4, color: H.ink2, fontSize: 13, textAlign: 'center' }}>
            Create a listing to see how it stacks up against the area.
          </Text>
        </Card>
      ) : (
        <>
          <View style={s.chipRow}>
            {listings.map((l) => {
              const active = selected === l.id;
              return (
                <Pressable
                  key={l.id}
                  onPress={() => setSelected(l.id)}
                  style={[s.chip, active && { borderColor: H.primary, backgroundColor: 'rgba(255,107,107,0.10)' }]}
                >
                  <Text style={[s.chipText, active && { color: H.primary }]}>{l.title || 'Listing'}</Text>
                </Pressable>
              );
            })}
          </View>

          {loadingPos ? (
            <View style={{ padding: 32, alignItems: 'center' }}><ActivityIndicator color={H.primary} /></View>
          ) : !position ? (
            <Card style={{ padding: 24, alignItems: 'center' }}>
              <Feather name="bar-chart-2" size={26} color={H.ink3} />
              <Text style={{ marginTop: 10, color: H.ink, fontWeight: '700' }}>Not enough comps yet</Text>
              <Text style={{ marginTop: 4, color: H.ink2, fontSize: 13, textAlign: 'center' }}>We need a few similar listings nearby to generate insights.</Text>
            </Card>
          ) : (
            <>
              <View style={s.scoreCard}>
                <ScoreRing value={position.overallScore} />
                <Text style={s.scoreLabel}>Competitiveness Score</Text>
                <Text style={s.rankText}>You rank <Text style={{ color: GREEN_BRIGHT, fontWeight: '800' }}>{position.overallRank}</Text> in {position.neighborhood}</Text>
              </View>

              <Section title="Price Comparison">
                <Card style={{ padding: 16 }}>
                  <Text style={s.priceRangeText}>Area range: ${position.areaPriceRange.min.toLocaleString()} — ${position.areaPriceRange.max.toLocaleString()}</Text>
                  <View style={s.priceBarContainer}>
                    <View style={[s.priceBar, { backgroundColor: H.bg2 }]} />
                    <View style={[s.priceMarker, { left: '50%', marginLeft: -10, alignItems: 'center' }]}>
                      <View style={[s.medianLine, { backgroundColor: H.ink3 }]} />
                      <Text style={[s.medianLabel, { color: H.ink3 }]}>Median</Text>
                    </View>
                    <View style={[s.priceMarker, { left: `${pct(position.pricePercentile)}%`, marginLeft: -24, top: -6, alignItems: 'center' }]}>
                      <Text style={s.yourPriceLabel}>You: ${position.yourPrice.toLocaleString()}</Text>
                      <View style={[s.priceDot, { backgroundColor: GREEN }]} />
                    </View>
                  </View>
                  <View style={{ alignItems: 'center', marginTop: 6 }}>
                    <View style={[s.verdictBadge, { backgroundColor: VERDICT[position.priceVerdict].bg }]}>
                      <Text style={{ color: VERDICT[position.priceVerdict].color, fontSize: 12, fontWeight: '800' }}>{VERDICT[position.priceVerdict].label}</Text>
                    </View>
                  </View>
                </Card>
              </Section>

              <Section title="Views (per day)">
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <MetricCard icon="user" iconColor={PI_ACCENT} value={position.yourViewsPerDay.toFixed(1)} label="You" pillText={`Top ${100 - pct(position.engagementPercentile)}%`} pillColor={GREEN_BRIGHT} pillBg="rgba(78,173,80,0.12)" />
                  <MetricCard icon="users" iconColor={MUTED} value={position.areaAvgViewsPerDay.toFixed(1)} label="Area Avg" />
                </View>
              </Section>

              <Section title="Response Time">
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <MetricCard
                    icon="user"
                    iconColor={PI_ACCENT}
                    value={position.yourResponseHours != null ? `${position.yourResponseHours.toFixed(1)}h` : '—'}
                    label="You"
                    pillText={position.yourResponseHours != null ? `Top ${100 - pct(position.responsePercentile)}%` : undefined}
                    pillColor={GREEN_BRIGHT}
                    pillBg="rgba(78,173,80,0.12)"
                  />
                  <MetricCard icon="users" iconColor={MUTED} value={`${position.areaAvgResponseHours.toFixed(1)}h`} label="Area Avg" />
                </View>
              </Section>

              {area ? (
                <Section title="Area Snapshot">
                  <Card style={{ padding: 16 }}>
                    <AreaRow icon="home" text={`${area.totalActiveListings} active listings`} />
                    <AreaRow icon="dollar-sign" text={`Median: $${area.medianPrice.toLocaleString()}/mo`} />
                    {area.topAmenities.length > 0 ? (
                      <AreaRow icon="check-circle" text={`Top amenities: ${area.topAmenities.slice(0, 4).join(', ')}`} />
                    ) : null}
                    <AreaRow icon="camera" text={`Avg photos: ${Math.round(area.avgPhotosCount)} per listing`} />
                  </Card>
                </Section>
              ) : null}

              {tips.length > 0 ? (
                <Section title="Improvement Tips">
                  {tips.map((t, i) => (
                    <Tip key={i} tip={t} />
                  ))}
                </Section>
              ) : null}
            </>
          )}
        </>
      )}
    </View>
  );

  return (
    <HostShell activeKey="WebComparativeInsights" noPadding>
      {body}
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
  const p = pct(value);
  const fillStyle = Platform.OS === 'web'
    ? ({ backgroundImage: `conic-gradient(${GREEN_BRIGHT} ${p * 3.6}deg, ${H.bg2} 0deg)` } as any)
    : { backgroundColor: GREEN_BRIGHT };
  return (
    <View style={s.scoreRingWrap}>
      <View style={[s.scoreRingOuter, fillStyle]}>
        <View style={s.scoreRingInner}>
          <Text style={s.scoreNumber}>{p}</Text>
        </View>
      </View>
    </View>
  );
}

function MetricCard({ icon, iconColor, value, label, pillText, pillColor, pillBg }: {
  icon: keyof typeof Feather.glyphMap; iconColor: string; value: string; label: string;
  pillText?: string; pillColor?: string; pillBg?: string;
}) {
  return (
    <View style={s.metricCard}>
      <Feather name={icon} size={14} color={iconColor} style={{ marginBottom: 4 }} />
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

function AreaRow({ icon, text }: { icon: keyof typeof Feather.glyphMap; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
      <Feather name={icon} size={14} color={H.ink3} />
      <Text style={{ fontSize: 13, color: H.ink, flex: 1 }}>{text}</Text>
    </View>
  );
}

function Tip({ tip }: { tip: ImprovementTip }) {
  const c = IMPACT_COLOR[tip.impact] || IMPACT_COLOR.medium;
  return (
    <Card style={{ padding: 14, marginBottom: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <View style={[s.tipIconBg, { backgroundColor: 'rgba(255,176,0,0.12)' }]}>
          <Feather name={(tip.icon as any) || 'zap'} size={14} color={PI_ACCENT} />
        </View>
        <View style={[s.impactBadge, { backgroundColor: c.bg }]}>
          <Text style={{ color: c.color, fontSize: 10, fontWeight: '800', letterSpacing: 0.5 }}>{tip.impact.toUpperCase()}</Text>
        </View>
      </View>
      <Text style={s.tipTitle}>{tip.title}</Text>
      <Text style={s.tipDesc}>{tip.description}</Text>
    </Card>
  );
}

const s = StyleSheet.create({
  layout: { maxWidth: 620, width: '100%', alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 32 },
  back: { color: H.ink2, fontSize: 14 },
  pageTitle: { fontSize: 20, fontWeight: '800', color: H.ink, marginBottom: 20 },

  chipRow: { flexDirection: 'row', gap: 8, marginBottom: 20, flexWrap: 'wrap' },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1.5, borderColor: H.line, backgroundColor: H.bg },
  chipText: { fontSize: 13, fontWeight: '700', color: H.ink2 },

  scoreCard: { backgroundColor: H.bg, borderWidth: 1, borderColor: H.line, borderRadius: R.lg, padding: 24, alignItems: 'center', marginBottom: 20 },
  scoreRingWrap: { marginBottom: 12 },
  scoreRingOuter: { width: 100, height: 100, borderRadius: 50, alignItems: 'center', justifyContent: 'center' },
  scoreRingInner: { width: 88, height: 88, borderRadius: 44, backgroundColor: H.bg, alignItems: 'center', justifyContent: 'center' },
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

  metricCard: { flex: 1, backgroundColor: H.bg, borderWidth: 1, borderColor: H.line, borderRadius: R.md, padding: 14, alignItems: 'center' },
  metricValue: { fontSize: 20, fontWeight: '800', color: H.ink },
  metricLabel: { fontSize: 12, color: H.ink3, marginTop: 2 },
  percentilePill: { paddingVertical: 2, paddingHorizontal: 8, borderRadius: 8, marginTop: 6 },

  tipIconBg: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  impactBadge: { paddingVertical: 2, paddingHorizontal: 8, borderRadius: 6 },
  tipTitle: { fontSize: 14, fontWeight: '800', color: H.ink, marginBottom: 4 },
  tipDesc: { fontSize: 13, color: H.ink2, lineHeight: 19 },
});
