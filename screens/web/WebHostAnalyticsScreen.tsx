import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform, ActivityIndicator } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { getMyListings } from '../../services/listingService';
import { getOutreachLogForHost } from '../../services/hostOutreachService';
import { C, R, Card, Badge, Button, H2, H3, Sub } from './_shell';
import { HostShell } from './host/_shell';
import { notify } from './_actions';
import { useNavigation } from '@react-navigation/native';
import HostTieredAnalytics from '../../components/HostTieredAnalytics';
import { clientAnalyticsTier } from '../../utils/hostAnalyticsTiers';
import { canAccessAnalytics } from '../../utils/planGates';

/**
 * Web analytics, gated exactly like the app: individual hosts get the tiered screen,
 * agents and companies keep the existing screen behind canAccessAnalytics.
 */
export default function WebHostAnalyticsScreen() {
  const { user, getHostPlan } = useAuth();
  const nav = useNavigation<any>();
  const tier = clientAnalyticsTier(user as any);
  if (tier) {
    return (
      <HostShell activeKey="WebHostAnalytics" noPadding>
        <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, gap: 12 }}>
          <View><H2>Analytics</H2><Sub>Views, saves and inquiries for your listings</Sub></View>
          <HostTieredAnalytics initialTier={tier} onUpgrade={() => nav.navigate('WebManageSubscription')}
            colors={{ bg: C.bg2, card: C.bg, ink: C.ink, muted: C.ink3, line: C.line, accent: C.primary, good: C.success, bad: C.error }} />
        </ScrollView>
      </HostShell>
    );
  }
  if (!canAccessAnalytics(getHostPlan())) {
    return (
      <HostShell activeKey="WebHostAnalytics" noPadding>
        <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, gap: 12 }}>
          <H2>Analytics</H2>
          <Card style={{ gap: 8 }}>
            <H3>Listing Analytics</H3>
            <Sub>Track views, inquiries, and engagement for all your listings. Included with Pro and above.</Sub>
            <Button label="See plans" onPress={() => nav.navigate('WebManageSubscription')} />
          </Card>
        </ScrollView>
      </HostShell>
    );
  }
  return <LegacyWebHostAnalytics />;
}

type RangeKey = '7d' | '30d' | '90d' | '1y';
const RANGE_DAYS: Record<RangeKey, number> = { '7d': 7, '30d': 30, '90d': 90, '1y': 365 };
const RANGE_LABEL: Record<RangeKey, string> = {
  '7d': 'Last 7 days', '30d': 'Last 30 days', '90d': 'Last 90 days', '1y': 'Last year',
};

type ListingLite = { id: string; title: string; rent?: number; is_rented?: boolean };
type DayBucket = { date: string; views: number; inquiries: number };
type TopRow = { id: string; title: string; views: number; inquiries: number; conv: number };

function LegacyWebHostAnalytics() {
  const { user } = useAuth();
  const [range, setRange] = useState<RangeKey>('30d');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [listings, setListings] = useState<ListingLite[]>([]);
  const [buckets, setBuckets] = useState<DayBucket[]>([]);
  const [topListings, setTopListings] = useState<TopRow[]>([]);
  const [funnel, setFunnel] = useState({ views: 0, saves: 0, inquiries: 0, accepted: 0, booked: 0 });
  const [avgResponseHours, setAvgResponseHours] = useState<number | null>(null);
  const [priorViews, setPriorViews] = useState(0);
  const [priorInquiries, setPriorInquiries] = useState(0);
  const [outreachSent, setOutreachSent] = useState(0);
  const [outreachConvRate, setOutreachConvRate] = useState(0);
  const reqIdRef = useRef(0);

  const days = RANGE_DAYS[range];

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const myReq = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const rows = await getMyListings(user.id);
      const listingsLite: ListingLite[] = (rows || []).map((r: any) => ({
        id: r.id, title: r.title || 'Untitled', rent: r.rent, is_rented: r.is_rented,
      }));
      const ids = listingsLite.map(l => l.id);

      const since = new Date();
      since.setDate(since.getDate() - days);
      const sinceISO = since.toISOString();
      const priorSince = new Date();
      priorSince.setDate(priorSince.getDate() - days * 2);
      const priorSinceISO = priorSince.toISOString();

      let events: any[] = [];
      let priorEvents: any[] = [];
      let cards: any[] = [];
      if (ids.length > 0) {
        const [evRes, priorEvRes, cardRes] = await Promise.all([
          supabase.from('listing_events')
            .select('listing_id, event_type, created_at')
            .in('listing_id', ids)
            .gte('created_at', sinceISO),
          supabase.from('listing_events')
            .select('event_type, created_at')
            .in('listing_id', ids)
            .gte('created_at', priorSinceISO)
            .lt('created_at', sinceISO),
          supabase.from('interest_cards')
            .select('listing_id, status, created_at, responded_at')
            .in('listing_id', ids)
            .gte('created_at', sinceISO),
        ]);
        if (evRes.error) console.warn('[WebHostAnalytics] events failed', evRes.error.message);
        if (priorEvRes.error) console.warn('[WebHostAnalytics] prior events failed', priorEvRes.error.message);
        if (cardRes.error) console.warn('[WebHostAnalytics] interest_cards failed', cardRes.error.message);
        events = evRes.data || [];
        priorEvents = priorEvRes.data || [];
        cards = cardRes.data || [];
      }

      if (myReq !== reqIdRef.current) return;

      const dayMap: Record<string, DayBucket> = {};
      const cursor = new Date(sinceISO);
      const today = new Date();
      while (cursor <= today) {
        const k = cursor.toISOString().substring(0, 10);
        dayMap[k] = { date: k, views: 0, inquiries: 0 };
        cursor.setDate(cursor.getDate() + 1);
      }
      for (const e of events) {
        const k = (e.created_at || '').substring(0, 10);
        if (!dayMap[k]) continue;
        if (e.event_type === 'view') dayMap[k].views++;
        else if (e.event_type === 'inquiry') dayMap[k].inquiries++;
      }
      setBuckets(Object.values(dayMap));

      const viewsByListing: Record<string, number> = {};
      const inqByListing: Record<string, number> = {};
      let views = 0, saves = 0;
      for (const e of events) {
        if (e.event_type === 'view') { views++; viewsByListing[e.listing_id] = (viewsByListing[e.listing_id] || 0) + 1; }
        else if (e.event_type === 'save') { saves++; }
        else if (e.event_type === 'inquiry') { inqByListing[e.listing_id] = (inqByListing[e.listing_id] || 0) + 1; }
      }
      const inquiries = cards.length;
      const accepted = cards.filter(c => c.status === 'accepted').length;
      const booked = listingsLite.filter(l => l.is_rented).length;
      setFunnel({ views, saves, inquiries, accepted, booked });

      let pv = 0, pi = 0;
      for (const e of priorEvents) {
        if (e.event_type === 'view') pv++;
        else if (e.event_type === 'inquiry') pi++;
      }
      setPriorViews(pv);
      setPriorInquiries(pi);

      const responded = cards.filter(c => c.responded_at);
      if (responded.length > 0) {
        const totalMs = responded.reduce((s, c) => s + (new Date(c.responded_at).getTime() - new Date(c.created_at).getTime()), 0);
        setAvgResponseHours(Math.round((totalMs / responded.length / 3600000) * 10) / 10);
      } else {
        setAvgResponseHours(null);
      }

      try {
        const outreachRes = await getOutreachLogForHost(user.id);
        const outreachAll = (outreachRes && (outreachRes as any).success && (outreachRes as any).data) || [];
        const sinceMs = new Date(sinceISO).getTime();
        const inWindow = outreachAll.filter((o: any) => new Date(o.sentAt).getTime() >= sinceMs);
        const sentCount = inWindow.length;
        const convCount = cards.filter((c: any) => {
          const cardCreated = new Date(c.created_at).getTime();
          return inWindow.some((o: any) => o.listingId === c.listing_id && new Date(o.sentAt).getTime() <= cardCreated);
        }).length;
        const rate = sentCount > 0 ? Math.round((convCount / sentCount) * 100) : 0;
        if (myReq === reqIdRef.current) {
          setOutreachSent(sentCount);
          setOutreachConvRate(rate);
        }
      } catch (e: any) {
        console.warn('[WebHostAnalytics] outreach failed', e?.message || e);
        if (myReq === reqIdRef.current) { setOutreachSent(0); setOutreachConvRate(0); }
      }

      const top: TopRow[] = listingsLite
        .map(l => {
          const v = viewsByListing[l.id] || 0;
          const i = inqByListing[l.id] || 0;
          return { id: l.id, title: l.title, views: v, inquiries: i, conv: v > 0 ? (i / v) * 100 : 0 };
        })
        .sort((a, b) => b.views - a.views)
        .slice(0, 5);
      setTopListings(top);
      setListings(listingsLite);
    } catch (e: any) {
      console.warn('[WebHostAnalytics] load failed', e?.message || e);
      if (myReq === reqIdRef.current) setError(e?.message || 'Could not load analytics');
    } finally {
      if (myReq === reqIdRef.current) setLoading(false);
    }
  }, [user?.id, days]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const max = useMemo(() => Math.max(1, ...buckets.map(b => b.views)), [buckets]);
  const inquiriesMax = useMemo(() => Math.max(1, ...buckets.map(b => b.inquiries)), [buckets]);

  const conversionPct = funnel.views > 0 ? (funnel.inquiries / funnel.views) * 100 : 0;
  const monthlyRevenue = listings.filter(l => l.is_rented).reduce((s, l) => s + (l.rent || 0), 0);
  const viewsDelta = priorViews > 0 ? ((funnel.views - priorViews) / priorViews) * 100 : (funnel.views > 0 ? 100 : 0);
  const inqDelta = priorInquiries > 0 ? ((funnel.inquiries - priorInquiries) / priorInquiries) * 100 : (funnel.inquiries > 0 ? 100 : 0);

  const fmtDelta = (n: number) => `${n >= 0 ? '↑' : '↓'} ${Math.abs(Math.round(n * 10) / 10)}% vs prior`;

  return (
    <HostShell activeKey="WebHostAnalytics" noPadding>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32 }}>
        <View style={s.headerRow}>
          <View>
            <H2>Analytics</H2>
            <Sub>Performance across all your listings</Sub>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {(['7d', '30d', '90d', '1y'] as const).map(r => (
              <Pressable key={r} onPress={() => setRange(r)} style={[s.rangeBtn, range === r && s.rangeBtnActive]}>
                <Text style={[s.rangeBtnText, range === r && s.rangeBtnTextActive]}>{RANGE_LABEL[r]}</Text>
              </Pressable>
            ))}
            <Button label="Refresh" variant="outline" size="sm" onPress={() => load()} />
          </View>
        </View>

        {error ? (
          <Card style={{ marginBottom: 16, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}>
            <Text style={{ color: '#B91C1C', fontWeight: '600' }}>Couldn’t load analytics</Text>
            <Text style={{ color: '#B91C1C', marginTop: 4, fontSize: 13 }}>{error}</Text>
            <View style={{ flexDirection: 'row', marginTop: 12 }}>
              <Button label="Retry" variant="outline" size="sm" onPress={() => load()} />
            </View>
          </Card>
        ) : null}

        {loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}>
            <ActivityIndicator color={C.primary} />
          </View>
        ) : listings.length === 0 ? (
          <Card>
            <H3 style={{ marginBottom: 6 }}>No listings yet</H3>
            <Sub>Create your first listing to start collecting analytics.</Sub>
          </Card>
        ) : (
          <>
            <View style={s.kpiRow}>
              {[
                { l: 'TOTAL VIEWS', v: funnel.views.toLocaleString(), d: priorViews > 0 || funnel.views > 0 ? fmtDelta(viewsDelta) : 'No prior data', c: C.primary, icon: 'eye' as const },
                { l: 'INQUIRIES', v: funnel.inquiries.toLocaleString(), d: priorInquiries > 0 || funnel.inquiries > 0 ? fmtDelta(inqDelta) : 'No prior data', c: C.secondary, icon: 'message-circle' as const },
                { l: 'CONVERSION', v: `${conversionPct.toFixed(1)}%`, d: 'inquiries / views', c: C.info, icon: 'target' as const },
                { l: 'AVG RESPONSE', v: avgResponseHours != null ? `${avgResponseHours}h` : '—', d: avgResponseHours != null ? 'across replies' : 'no replies yet', c: C.success, icon: 'zap' as const },
                { l: 'BOOKED', v: funnel.booked.toString(), d: monthlyRevenue > 0 ? `$${monthlyRevenue.toLocaleString()} monthly` : 'No active rentals', c: C.warning, icon: 'check-circle' as const },
                { l: 'OUTREACH SENT', v: outreachSent.toString(), d: outreachSent > 0 ? `${outreachConvRate}% conv. rate` : 'No outreach in range', c: C.info, icon: 'send' as const },
              ].map(k => (
                <Card key={k.l} style={{ flex: 1 }} elevated>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
                    <Text style={s.kpiLabel}>{k.l}</Text>
                    <Feather name={k.icon} size={16} color={k.c} />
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
              {buckets.every(b => b.views === 0 && b.inquiries === 0) ? (
                <View style={{ height: 180, alignItems: 'center', justifyContent: 'center' }}>
                  <Sub>No activity in this range yet.</Sub>
                </View>
              ) : (
                <>
                  <View style={s.chart}>
                    {buckets.map((b, i) => (
                      <View key={i} style={s.barCol}>
                        <View style={{ flex: 1, justifyContent: 'flex-end', flexDirection: 'row', gap: 2, alignItems: 'flex-end' }}>
                          <View style={[s.bar, { height: `${(b.views / max) * 100}%` as any, backgroundColor: C.primary }]} />
                          <View style={[s.bar, { height: `${(b.inquiries / inquiriesMax) * 100}%` as any, backgroundColor: C.secondary, width: 4 }]} />
                        </View>
                      </View>
                    ))}
                  </View>
                  <View style={s.chartAxis}>
                    <Text style={s.axisText}>{labelDate(buckets[0]?.date)}</Text>
                    <Text style={s.axisText}>{labelDate(buckets[Math.floor(buckets.length / 2)]?.date)}</Text>
                    <Text style={s.axisText}>{labelDate(buckets[buckets.length - 1]?.date)}</Text>
                  </View>
                </>
              )}
            </Card>

            <View style={s.twoCol}>
              <Card style={{ flex: 1 }}>
                <View style={s.cardHead}>
                  <H3>Top performing listings</H3>
                </View>
                {topListings.length === 0 ? (
                  <Sub>No views yet in this range.</Sub>
                ) : (
                  topListings.map((p, i) => (
                    <View key={p.id} style={s.listRow}>
                      <View style={[s.thumb, { backgroundColor: C.primaryLight, alignItems: 'center', justifyContent: 'center' }]}>
                        <Feather name="home" size={20} color={C.primary} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontWeight: '700', color: C.ink, fontSize: 14 }} numberOfLines={1}>{p.title}</Text>
                        <Text style={{ fontSize: 12, color: C.ink3, marginTop: 2 }}>{p.views} views · {p.inquiries} inquiries</Text>
                      </View>
                      <Badge variant={i === 0 ? 'success' : i === 1 ? 'info' : 'neutral'}>{p.conv.toFixed(1)}%</Badge>
                    </View>
                  ))
                )}
              </Card>

              <Card style={{ flex: 1 }}>
                <H3 style={{ marginBottom: 16 }}>Conversion funnel</H3>
                {(() => {
                  const baseline = Math.max(funnel.views, 1);
                  const steps = [
                    { l: 'Views', v: funnel.views, c: C.primary },
                    { l: 'Saves', v: funnel.saves, c: C.secondary },
                    { l: 'Inquiries', v: funnel.inquiries, c: C.info },
                    { l: 'Accepted', v: funnel.accepted, c: C.warning },
                    { l: 'Booked', v: funnel.booked, c: C.success },
                  ];
                  return steps.map(step => (
                    <View key={step.l} style={s.funnelRow}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                        <Text style={{ fontSize: 13, color: C.ink2, fontWeight: '600' }}>{step.l}</Text>
                        <Text style={{ fontSize: 13, color: C.ink, fontWeight: '700' }}>{step.v.toLocaleString()}</Text>
                      </View>
                      <View style={s.funnelTrack}>
                        <View style={[s.funnelFill, { width: `${Math.max((step.v / baseline) * 100, step.v > 0 ? 4 : 0)}%` as any, backgroundColor: step.c }]} />
                      </View>
                    </View>
                  ));
                })()}
              </Card>
            </View>
          </>
        )}
      </ScrollView>
    </HostShell>
  );
}

const labelDate = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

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
  kpiRow: { flexDirection: 'row', gap: 14, marginBottom: 24, flexWrap: 'wrap' },
  kpiLabel: { fontSize: 11, color: C.ink3, fontWeight: '700', letterSpacing: 0.6 },
  kpiValue: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5, marginBottom: 4 },
  kpiDelta: { fontSize: 12, color: C.ink3 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
  chart: { height: 220, flexDirection: 'row', gap: 4, alignItems: 'flex-end' },
  barCol: { flex: 1, height: '100%' as any },
  bar: { width: 8, borderRadius: 2 },
  chartAxis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10, paddingHorizontal: 4 },
  axisText: { fontSize: 11, color: C.ink4, fontWeight: '600' },
  twoCol: { flexDirection: 'row', gap: 24, flexWrap: 'wrap' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.lineLight },
  thumb: { width: 48, height: 48, borderRadius: 10 },
  funnelRow: { marginBottom: 14 },
  funnelTrack: { height: 12, borderRadius: 6, backgroundColor: C.bg2, overflow: 'hidden' },
  funnelFill: { height: '100%' as any, borderRadius: 6 },
});
