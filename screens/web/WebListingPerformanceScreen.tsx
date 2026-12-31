import { BOOST_EXPLAINER_LISTING as LegalBoostExplainer } from '../../constants/boostVsSuperCopy';
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { H, R, HostShell, Card } from './host/_shell';
import { notify } from './_actions';
import { getListing, getMyListings } from '../../services/listingService';
import { getListingPerformance, type ListingPerformanceData } from '../../services/listingAnalyticsService';
import { useAuth } from '../../contexts/AuthContext';

import { palette } from '../../constants/tokens';
const AMBER_PI = palette.amber;
const BLUE = '#3B82F6';
const PI_ACCENT = palette.amber;
const AMBER = '#F59E0B';
const GREEN = '#3ECF8E';
const RED = '#EF4444';

type Period = '7d' | '30d' | '90d';
const PERIOD_DAYS: Record<Period, number> = { '7d': 7, '30d': 30, '90d': 90 };

const SHORT_DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatPctTrend(curr: number, prev: number): { kind: 'up' | 'down'; text: string } | null {
  if (prev <= 0 && curr <= 0) return null;
  if (prev <= 0) return { kind: 'up', text: '+100%' };
  const pct = Math.round(((curr - prev) / prev) * 100);
  if (pct === 0) return null;
  return { kind: pct > 0 ? 'up' : 'down', text: `${pct > 0 ? '+' : ''}${pct}%` };
}

function splitHalves(arr: { date: string; count: number }[]): { recent: number; prior: number; bars: number[]; labels: string[] } {
  const half = Math.max(1, Math.floor(arr.length / 2));
  const prior = arr.slice(0, arr.length - half).reduce((s, d) => s + d.count, 0);
  const recent = arr.slice(arr.length - half).reduce((s, d) => s + d.count, 0);
  const tail = arr.slice(-7);
  const bars = tail.map(d => d.count);
  const labels = tail.map(d => {
    const dt = new Date(d.date + 'T00:00:00');
    return isNaN(dt.getTime()) ? '' : SHORT_DAY[dt.getDay()];
  });
  return { recent, prior, bars, labels };
}

function responseQuality(hours: number | null): { label: string; pct: number; color: string } {
  if (hours == null) return { label: 'Not enough data', pct: 0, color: H.ink3 };
  if (hours <= 2) return { label: 'Excellent — Under 2 hours', pct: 95, color: GREEN };
  if (hours <= 6) return { label: 'Good — Under 6 hours', pct: 75, color: GREEN };
  if (hours <= 24) return { label: 'Average — Within a day', pct: 50, color: AMBER };
  return { label: 'Slow — Over a day', pct: 25, color: RED };
}

export default function WebListingPerformanceScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const rawRouteId: string | undefined = route?.params?.listingId || route?.params?.id;
  const routeListingId: string | undefined = rawRouteId && UUID_RE.test(String(rawRouteId)) ? String(rawRouteId) : undefined;
  const [period, setPeriod] = useState<Period>('7d');
  const [listing, setListing] = useState<any | null>(null);
  const [perf, setPerf] = useState<ListingPerformanceData | null>(null);
  const [myListings, setMyListings] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState<string | undefined>(routeListingId);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const listingId = selectedId;

  // Fetch host's listings if no listingId param given (so picker can be shown)
  useEffect(() => {
    if (routeListingId || !user?.id) return;
    let cancel = false;
    (async () => {
      try {
        const ls = await getMyListings(user.id);
        if (cancel) return;
        setMyListings(ls || []);
        if ((ls || []).length > 0) setSelectedId(ls[0].id);
        else { setLoading(false); }
      } catch {
        if (!cancel) setLoading(false);
      }
    })();
    return () => { cancel = true; };
  }, [routeListingId, user?.id]);

  const load = useCallback(async () => {
    if (!listingId) { setLoading(false); return; }
    setLoading(true); setErr(null);
    try {
      const [l, p] = await Promise.all([
        getListing(listingId).catch(() => null),
        getListingPerformance(listingId, PERIOD_DAYS[period]),
      ]);
      setListing(l);
      setPerf(p);
    } catch (e: any) {
      setErr(e?.message || 'Could not load performance');
    } finally {
      setLoading(false);
    }
  }, [listingId, period]);

  useEffect(() => { load(); }, [load]);

  const back = () => { try { if (navigation.canGoBack?.()) navigation.goBack(); else navigation.navigate('WebMyListings' as any); } catch { /* no-op */ } };

  const displayedDays = perf?.windowDays ?? PERIOD_DAYS[period];
  const periodCapped = displayedDays < PERIOD_DAYS[period];
  const periodLabel = (name: string, original: string) =>
    periodCapped ? name + ' in the last ' + displayedDays + (displayedDays === 1 ? ' day' : ' days') : original;
  const viewSplit = perf ? splitHalves(perf.viewsByDay) : null;
  const inquirySplit = perf ? splitHalves(perf.inquiriesByDay) : null;
  const saveSplit = perf ? splitHalves(perf.savesByDay) : null;
  const viewTrend = viewSplit ? formatPctTrend(viewSplit.recent, viewSplit.prior) : null;
  const inquiryTrend = inquirySplit ? formatPctTrend(inquirySplit.recent, inquirySplit.prior) : null;
  const saveTrend = saveSplit ? formatPctTrend(saveSplit.recent, saveSplit.prior) : null;
  const respQ = responseQuality(perf?.avgResponseTimeHours ?? null);

  const headerTitle = listing?.title || 'Listing performance';
  const headerSub = listing ? [listing.neighborhood, listing.city].filter(Boolean).join(', ') || listing.address || '' : '';
  const headerPrice = listing
    ? `$${Number(listing.rent || 0).toLocaleString()}/mo · ${listing.bedrooms ?? '—'} BR / ${listing.bathrooms ?? '—'} BA`
    : '';

  return (
    <HostShell activeKey="WebListingPerformance" noPadding>
      <View style={s.layout}>
        <Pressable onPress={back}><Text style={s.back}>← Back</Text></Pressable>
        <Text style={s.pageTitle}>Listing Performance</Text>

        {!routeListingId && myListings.length > 1 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 16 }}>
            {myListings.map((l) => {
              const active = selectedId === l.id;
              return (
                <Pressable
                  key={l.id}
                  onPress={() => setSelectedId(l.id)}
                  style={[s.periodBtn, active && { backgroundColor: H.primary, borderColor: H.primary }]}
                >
                  <Text style={[s.periodText, active && { color: '#fff' }]} numberOfLines={1}>
                    {l.title || 'Untitled listing'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {!routeListingId && !loading && myListings.length === 0 ? (
          <Card style={{ padding: 32, alignItems: 'center' }}>
            <Text style={{ fontWeight: '700', color: H.ink, fontSize: 15 }}>No listings yet</Text>
            <Text style={{ marginTop: 4, color: H.ink2, fontSize: 13, textAlign: 'center' }}>
              Create a listing to start tracking performance.
            </Text>
          </Card>
        ) : null}

        {listingId ? (
        <>
        <View style={s.listingHeader}>
          <View
            style={[
              s.listingThumb,
              Platform.OS === 'web'
                ? ({ backgroundImage: `linear-gradient(135deg, ${H.secondary}, ${H.info})` } as any)
                : { backgroundColor: H.secondary },
            ]}
          />
          <View style={{ flex: 1 }}>
            <Text style={s.listingTitle} numberOfLines={1}>{headerTitle}</Text>
            {headerSub ? <Text style={s.listingAddr}>{headerSub}</Text> : null}
            {headerPrice ? <Text style={[s.listingPrice, { color: H.primary }]}>{headerPrice}</Text> : null}
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 6, marginBottom: 20 }}>
          {([['7d', '7 days'], ['30d', '30 days'], ['90d', '90 days']] as const).map(([key, label]) => {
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

        {loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={H.primary} /></View>
        ) : err ? (
          <Card style={{ padding: 18, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}>
            <Text style={{ color: '#B91C1C', fontWeight: '700' }}>{err}</Text>
            {listingId ? (
              <Pressable onPress={load} style={[s.periodBtn, { marginTop: 10, alignSelf: 'flex-start' }]}>
                <Text style={s.periodText}>Retry</Text>
              </Pressable>
            ) : null}
          </Card>
        ) : perf ? (
          <>
            <View style={s.statsGrid}>
              <StatCard iconColor={BLUE} value={perf.totalViews.toLocaleString()} label={periodLabel('Views', 'Views in this period')} trend={viewTrend} days={displayedDays} />
              <StatCard iconColor={PI_ACCENT} value={perf.uniqueViews.toLocaleString()} label={periodLabel('Unique viewers', 'Unique viewers in this period')} trend={null} days={displayedDays} />
              <StatCard iconColor={AMBER} value={perf.totalSaves.toLocaleString()} label={periodLabel('Saves', 'Saves')} trend={saveTrend} days={displayedDays} />
              <StatCard iconColor={GREEN} value={perf.totalInquiries.toLocaleString()} label={periodLabel('Inquiries', 'Inquiries')} trend={inquiryTrend} days={displayedDays} />
            </View>

            <Section iconColor={BLUE} title="Views Over Time">
              <ChartCard bars={viewSplit?.bars || []} barColor={BLUE} labels={viewSplit?.labels || []} />
            </Section>

            <Section iconColor={GREEN} title="Inquiries Over Time">
              <ChartCard bars={inquirySplit?.bars || []} barColor={GREEN} labels={inquirySplit?.labels || []} />
            </Section>

            <Section iconColor={GREEN} title="Response Time">
              <Card style={{ padding: 16 }}>
                <Text style={s.responseValue}>
                  {perf.avgResponseTimeHours != null ? `${perf.avgResponseTimeHours} hours` : '—'}
                </Text>
                <View style={s.responseBarBg}>
                  <View style={[s.responseBarFill, { width: `${respQ.pct}%`, backgroundColor: respQ.color }]} />
                </View>
                <Text style={[s.responseLabel, { color: respQ.color }]}>{respQ.label}</Text>
              </Card>
            </Section>

            {perf.boostImpact ? (
              <Section iconColor={PI_ACCENT} title="Boost Impact">
                <Card style={{ padding: 16 }}>
                  <View style={s.boostRow}>
                    <Text style={s.boostLabel}>Views during boost</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text style={s.boostValue}>{perf.boostImpact.viewsDuringBoost.toLocaleString()}</Text>
                      {perf.boostImpact.liftPercentage !== 0 ? (
                        <Trend kind={perf.boostImpact.liftPercentage > 0 ? 'up' : 'down'} text={`${perf.boostImpact.liftPercentage > 0 ? '+' : ''}${perf.boostImpact.liftPercentage}%`} />
                      ) : null}
                    </View>
                  </View>
                  <View style={s.boostRow}>
                    <Text style={s.boostLabel}>Views before boost</Text>
                    <Text style={s.boostValueMuted}>{perf.boostImpact.viewsBeforeBoost.toLocaleString()}</Text>
                  </View>
                  <View style={[s.boostRow, { marginTop: 8 }]}>
                    <Text style={s.boostLabel}>Inquiries during boost</Text>
                    <Text style={s.boostValue}>{perf.boostImpact.inquiriesDuringBoost.toLocaleString()}</Text>
                  </View>
                  <View style={s.boostRow}>
                    <Text style={s.boostLabel}>Inquiries before boost</Text>
                    <Text style={s.boostValueMuted}>{perf.boostImpact.inquiriesBeforeBoost.toLocaleString()}</Text>
                  </View>
                </Card>
              </Section>
            ) : null}

<Text testID="boost-explainer" style={{ fontSize: 14, lineHeight: 20, fontWeight: '400', color: '#4B5563', marginTop: 6, marginBottom: 8 }}>{LegalBoostExplainer}</Text>
            <Pressable
              onPress={() => { try { navigation.navigate('WebListingBoost' as any, { listingId }); } catch { notify('Opening boost'); } }}
              style={[
                s.ctaBtn,
                Platform.OS === 'web'
                  ? ({ backgroundImage: `linear-gradient(90deg, ${H.primary}, #FF8A7A)` } as any)
                  : { backgroundColor: H.primary },
              ]}
            >
              <Text style={[s.ctaText, { color: '#fff' }]}>Boost this listing</Text>
            </Pressable>
            <Pressable
              onPress={() => { try { navigation.navigate('WebComparativeInsights' as any, { listingId }); } catch { notify('Opening comparison'); } }}
              style={[s.ctaBtn, { backgroundColor: H.bg, borderWidth: 1.5, borderColor: AMBER_PI }]}
            >
              <Text style={[s.ctaText, { color: AMBER_PI }]}>Compare to Area</Text>
            </Pressable>
          </>
        ) : null}
        </>
        ) : null}
      </View>
    </HostShell>
  );
}

function Section({ iconColor, title, children }: { iconColor: string; title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: iconColor }} />
        <Text style={s.sectionTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

function StatCard({ iconColor, value, label, trend, days }: {
  iconColor: string; value: string; label: string; trend: { kind: 'up' | 'down'; text: string } | null; days: number;
}) {
  return (
    <View style={s.statCard}>
      <View style={{ width: 32, height: 4, borderRadius: 2, backgroundColor: iconColor, marginBottom: 8 }} />
      <Text style={s.statValue}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
      {trend ? (
        <View style={{ marginTop: 6, alignSelf: 'center' }}>
          <Trend kind={trend.kind} text={trend.text} days={days} />
        </View>
      ) : null}
    </View>
  );
}

function Trend({ kind, text, days }: { kind: 'up' | 'down'; text: string; days?: number }) {
  const up = kind === 'up';
  const absolute = Math.abs(Number.parseFloat(text)) || 0;
  const value = String(absolute) + '%';
  const change = absolute === 0 ? 'No change' : (up ? 'Up ' : 'Down ') + value;
  const label = days != null
    ? change + ' from the previous ' + days + ' days'
    : absolute === 0 ? 'No change' : change + ' compared with before the boost';
  return (
    <View style={[s.trendPill, { backgroundColor: up ? 'rgba(62,207,142,0.12)' : 'rgba(239,68,68,0.12)' }]}>
      <Text style={[s.trendText, { color: up ? GREEN : RED }]} accessibilityLabel={label}>
        {absolute === 0 ? value : (up ? '↑ ' : '↓ ') + value}
      </Text>
    </View>
  );
}

function ChartCard({ bars, barColor, labels }: { bars: number[]; barColor: string; labels: string[] }) {
  const max = Math.max(1, ...bars);
  const empty = bars.length === 0 || bars.every(b => b === 0);
  return (
    <Card style={{ padding: 16 }}>
      {empty ? (
        <Text style={{ fontSize: 12, color: H.ink3, textAlign: 'center', paddingVertical: 28 }}>No activity in this window yet</Text>
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 80 }}>
            {bars.map((h, i) => (
              <View
                key={i}
                style={{
                  flex: 1, minWidth: 8,
                  height: `${Math.max(4, Math.round((h / max) * 100))}%`,
                  backgroundColor: barColor, borderTopLeftRadius: 3, borderTopRightRadius: 3,
                }}
              />
            ))}
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
            {labels.map((l, i) => <Text key={i} style={{ fontSize: 10, color: H.ink3 }}>{l}</Text>)}
          </View>
        </>
      )}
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
