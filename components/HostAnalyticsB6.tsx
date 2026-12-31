import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator, useWindowDimensions, Platform } from 'react-native';
import { loadHostAnalytics } from '../services/hostAnalyticsService';
import { fetchHostListingViewCounts, type HostListingViewCounts } from '../services/hostViewCounts';
import { getMyListings } from '../services/listingService';
import { useAuth } from '../contexts/AuthContext';
import { RANGES, type HostAnalyticsPayload } from '../utils/hostAnalyticsTiers';
import { B6, B6_DISPLAY, B6_BODY, bedsLabelB6, viewsAllTimeLabel, inquiriesLabel, deltaLabelB6 } from './host/batch6Tokens';

/**
 * Batch 6 host analytics (H09). Every number comes from get_host_analytics or
 * get_host_listing_view_counts. Nothing is estimated. A KPI with no real source is shown as "—".
 */
export default function HostAnalyticsB6() {
  const { width } = useWindowDimensions();
  const desktop = width >= 1024;
  const { user } = useAuth();
  const uid = user?.id;
  const [days, setDays] = useState<number>(30);
  const [payload, setPayload] = useState<HostAnalyticsPayload | null>(null);
  const [allTime, setAllTime] = useState<Map<string, HostListingViewCounts> | null>(null);
  const [period, setPeriod] = useState<Map<string, HostListingViewCounts> | null>(null);
  const [listings, setListings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [p, at] = await Promise.all([
        loadHostAnalytics(days).catch(() => null),
        fetchHostListingViewCounts(null, null),
      ]);
      const win = await fetchHostListingViewCounts(null, days);
      setPayload(p);
      setAllTime(at);
      setPeriod(win);
      if (!at && !p) setError('Could not load analytics.');
    } catch (e: any) {
      setError(e?.message || 'Could not load analytics.');
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (!uid) return;
        const rows = await getMyListings(uid);
        if (!cancelled) setListings(rows || []);
      } catch { /* listings are only used for beds labels */ }
    })();
    return () => { cancelled = true; };
  }, [uid]);

  const sum = (m: Map<string, HostListingViewCounts> | null, k: 'views' | 'saves' | 'inquiries') => {
    if (!m) return null;
    let t = 0;
    m.forEach((r) => { t += Number(r[k] || 0); });
    return t;
  };

  const viewsAll = sum(allTime, 'views');
  const viewsPeriod = sum(period, 'views');
  const savesPeriod = sum(period, 'saves');
  const inquiriesPeriod = sum(period, 'inquiries');

  const listingCount = allTime ? allTime.size : null;
  const windowUsed = period ? Array.from(period.values())[0]?.windowDays ?? null : null;

  // Portfolio unique viewers: only a portfolio-level distinct count is correct.
  // pro.funnel.viewers is that count. With a single listing, that listing's unique viewers is the same number.
  let uniqueViewers: number | null = null;
  if (payload?.pro && typeof payload.pro.funnel?.viewers === 'number' && (payload.days === days || payload.days === windowUsed)) {
    uniqueViewers = payload.pro.funnel.viewers;
  } else if (period && period.size === 1) {
    uniqueViewers = Array.from(period.values())[0].uniqueViewers;
  }

  const previousViews = payload?.pro && typeof payload.pro.previous?.views === 'number' && payload.days === (windowUsed ?? payload.days)
    ? payload.pro.previous.views
    : null;
  const delta = viewsPeriod != null && previousViews != null ? deltaLabelB6(viewsPeriod, previousViews) : null;

  const top = useMemo(() => {
    if (!allTime) return [];
    const byId = new Map(listings.map((l) => [l.id, l]));
    return Array.from(allTime.values())
      .map((r) => {
        const l = byId.get(r.listingId) || {};
        const inq = period?.get(r.listingId)?.inquiries ?? r.inquiries;
        return { id: r.listingId, title: l.title || 'Listing', beds: bedsLabelB6(l.bedrooms), views: r.views, inquiries: inq, archived: !!l.is_archived };
      })
      .filter((r) => !r.archived)
      .sort((a, b) => b.views - a.views)
      .slice(0, 5);
  }, [allTime, period, listings]);

  const funnelMax = Math.max(1, viewsPeriod || 0, savesPeriod || 0, inquiriesPeriod || 0);
  const fmt = (n: number | null) => (n == null ? '—' : n.toLocaleString());

  const kpi = (label: string, value: number | null, foot?: React.ReactNode, testID?: string) => (
    <View style={[an.card, desktop ? { flex: 1 } : null]} testID={testID}>
      <Text style={an.kpiLabel}>{label}</Text>
      <Text style={an.kpiValue}>{fmt(value)}</Text>
      {foot}
    </View>
  );

  return (
    <View style={{ gap: 14 }} testID="host-analytics-b6">
      <View style={an.ranges}>
        {RANGES.map((r) => {
          const on = days === r;
          return (
            <Pressable key={r} onPress={() => setDays(r)} accessibilityRole="tab" accessibilityState={{ selected: on }} testID={'analytics-range-' + r}
              style={[an.range, on && an.rangeOn]}>
              <Text style={[an.rangeText, on && an.rangeTextOn]}>{r} days</Text>
            </Pressable>
          );
        })}
      </View>
      {windowUsed != null && windowUsed !== days ? (
        <Text style={an.foot}>Showing the last {windowUsed} days available on your plan.</Text>
      ) : null}

      {loading && !allTime ? <ActivityIndicator color={B6.coral} /> : null}
      {error ? (
        <View style={an.card}>
          <Text style={an.h3}>Couldn't load analytics</Text>
          <Text style={an.foot}>{error}</Text>
          <Pressable onPress={() => void load()} accessibilityRole="button" style={[an.retry]}><Text style={an.retryText}>Retry</Text></Pressable>
        </View>
      ) : null}

      <View style={desktop ? an.kpiRow : { gap: 12 }}>
        {kpi('Views, all time', viewsAll, listingCount != null ? <Text style={an.foot}>Across {listingCount} {listingCount === 1 ? 'listing' : 'listings'}</Text> : null, 'kpi-views-all-time')}
        {kpi('Views in this period', viewsPeriod, delta ? (
          <View style={[an.delta, delta.startsWith('↓') ? an.deltaDown : an.deltaUp]}><Text style={[an.deltaText, delta.startsWith('↓') ? an.deltaDownText : an.deltaUpText]}>{delta}</Text></View>
        ) : null, 'kpi-views-period')}
        {kpi('Unique viewers in this period', uniqueViewers, uniqueViewers == null && period ? <Text style={an.foot}>Not available for all listings on your plan.</Text> : null, 'kpi-unique-viewers')}
      </View>

      <View style={desktop ? an.kpiRow : { gap: 12 }}>
        <View style={[an.card, desktop ? { flex: 1 } : null]} testID="analytics-funnel">
          <Text style={an.h3}>Conversion funnel</Text>
          {([['Views in this period', viewsPeriod], ['Saves', savesPeriod], ['Inquiries', inquiriesPeriod]] as const).map(([label, n]) => (
            <View key={label} style={{ gap: 6 }}>
              <View style={an.rowBetween}>
                <Text style={an.funnelLabel}>{label}</Text>
                <Text style={an.funnelValue}>{fmt(n)}</Text>
              </View>
              <View style={an.track}>
                <View style={[an.fill, { width: ((n ? Math.max(4, (n / funnelMax) * 100) : 0) + '%') as any }]} />
              </View>
            </View>
          ))}
        </View>
        <View style={[an.card, desktop ? { flex: 1 } : null]} testID="analytics-top-listings">
          <Text style={an.h3}>Top performing listings</Text>
          {top.length === 0 ? <Text style={an.foot}>{loading ? 'Loading…' : 'No listings yet.'}</Text> : null}
          {top.map((t, i) => (
            <View key={t.id} style={[an.topRow, i > 0 && an.topDivider]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={an.topTitle} numberOfLines={2}>{t.title}</Text>
                <Text style={an.foot}>{[t.beds, viewsAllTimeLabel(t.views)].filter(Boolean).join(' · ')}</Text>
              </View>
              <View style={an.inqBadge}><Text style={an.inqText}>{inquiriesLabel(t.inquiries)}</Text></View>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

const an = StyleSheet.create({
  ranges: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  range: { minHeight: 44, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: B6.lineStrong, backgroundColor: B6.card, justifyContent: 'center' },
  rangeOn: { backgroundColor: B6.ink, borderColor: B6.ink },
  rangeText: { ...B6_BODY, fontSize: 14, fontWeight: '600', color: B6.ink },
  rangeTextOn: { color: '#FFFFFF' },
  kpiRow: { flexDirection: 'row', gap: 14, alignItems: 'stretch' },
  card: { backgroundColor: B6.card, borderRadius: 16, borderWidth: 1, borderColor: B6.line, padding: 16, gap: 8 },
  kpiLabel: { ...B6_BODY, fontSize: 14, color: B6.muted },
  kpiValue: { ...B6_DISPLAY, fontSize: 28, lineHeight: 34, fontWeight: '800', color: B6.ink },
  foot: { ...B6_BODY, fontSize: 14, color: B6.secondary },
  delta: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  deltaDown: { backgroundColor: B6.tint },
  deltaUp: { backgroundColor: B6.okBg },
  deltaText: { ...B6_BODY, fontSize: 14, fontWeight: '700' },
  deltaDownText: { color: B6.link },
  deltaUpText: { color: B6.okInk },
  h3: { ...B6_DISPLAY, fontSize: 18, fontWeight: '700', color: B6.ink },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  funnelLabel: { ...B6_BODY, fontSize: 14, color: B6.secondary },
  funnelValue: { ...B6_BODY, fontSize: 14, fontWeight: '700', color: B6.ink },
  track: { height: 8, borderRadius: 4, backgroundColor: B6.canvas, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: B6.coral },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  topDivider: { borderTopWidth: 1, borderTopColor: B6.line },
  topTitle: { ...B6_BODY, fontSize: 15, fontWeight: '700', color: B6.ink },
  inqBadge: { backgroundColor: B6.canvas, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  inqText: { ...B6_BODY, fontSize: 14, fontWeight: '600', color: B6.ink },
  retry: { alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1.5, borderColor: B6.lineStrong, justifyContent: 'center' },
  retryText: { ...B6_BODY, fontSize: 15, fontWeight: '600', color: B6.ink },
});
