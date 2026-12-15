/**
 * Tiered listing analytics for individual hosts (phone and web).
 * Free: per-listing views, saves, inquiries for 7 days. Starter: up to 90 days, daily chart, weekly email.
 * Pro/Business: trends, similar-listing comparison, response time, funnel, revenue, CSV, rollup.
 * The server decides tier and window; locked sections show an in-app plans prompt only.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator, Platform, Share } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { loadHostAnalytics } from '../services/hostAnalyticsService';
import {
  RANGES, TIER_LABEL, hasFeature, lockedPrompt, collectingNote, pctChange, rollup, rate, fmtHours, fmtMoney, fmtDay, toCsv,
  type AnalyticsFeature, type AnalyticsTier, type HostAnalyticsPayload, type ListingStats,
} from '../utils/hostAnalyticsTiers';

export interface AnalyticsColors { bg: string; card: string; ink: string; muted: string; line: string; accent: string; good: string; bad: string }

export default function HostTieredAnalytics({ colors: c, onUpgrade, initialTier = 'free' }: { colors: AnalyticsColors; onUpgrade: () => void; initialTier?: AnalyticsTier }) {
  const [days, setDays] = useState(7);
  const [data, setData] = useState<HostAnalyticsPayload | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const tier: AnalyticsTier = data?.tier || initialTier;

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    try { setData(await loadHostAnalytics(days)); } catch (e: any) { setErr(e?.message || 'Could not load analytics.'); }
    setLoading(false);
  }, [days]);
  useEffect(() => { load(); }, [load]);

  const card = { backgroundColor: c.card, borderRadius: 14, borderWidth: 1, borderColor: c.line, padding: 14, gap: 8 } as const;
  const h = { color: c.ink, fontWeight: '800' as const, fontSize: 15 };
  const sub = { color: c.muted, fontSize: 12 };

  const Locked = ({ f }: { f: AnalyticsFeature }) => {
    const p = lockedPrompt(f);
    return (
      <View testID={'locked-' + f} style={[card, { flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
        <Feather name="lock" size={16} color={c.muted} />
        <View style={{ flex: 1 }}><Text style={{ color: c.ink, fontWeight: '700' }}>{p.title}</Text><Text style={sub}>{p.body}</Text></View>
        <Pressable onPress={onUpgrade} accessibilityRole="button" accessibilityLabel={p.cta + ' for ' + p.title} hitSlop={6}>
          <Text style={{ color: c.accent, fontWeight: '700' }}>{p.cta}</Text>
        </Pressable>
      </View>
    );
  };

  const exportCsv = async () => {
    if (!data) return;
    const csv = toCsv(data);
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      const a = document.createElement('a'); a.href = url; a.download = 'rhome-listing-analytics-' + data.to + '.csv'; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } else {
      await Share.share({ title: 'Listing analytics', message: csv });
    }
  };

  const note = data ? collectingNote(data) : null;
  const listings = data?.listings || [];
  const pro = data?.pro;

  return (
    <View style={{ gap: 12 }} testID="host-tiered-analytics">
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <Text style={sub}>{TIER_LABEL[tier]}{data ? ' · ' + fmtDay(data.from) + ' to ' + fmtDay(data.to) : ''}</Text>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {RANGES.map((r) => {
            const locked = r > 7 && !hasFeature(tier, 'history');
            const on = days === r;
            return (
              <Pressable key={r} testID={'range-' + r} onPress={() => (locked ? onUpgrade() : setDays(r))} accessibilityRole="button"
                accessibilityLabel={r + ' days' + (locked ? ', locked' : '')}
                style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: on ? c.accent : c.line, backgroundColor: on ? c.accent : 'transparent', flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                {locked ? <Feather name="lock" size={11} color={c.muted} /> : null}
                <Text style={{ color: on ? '#fff' : locked ? c.muted : c.ink, fontWeight: '700', fontSize: 12 }}>{r}d</Text>
              </Pressable>
            );
          })}
          {hasFeature(tier, 'csv') && data ? (
            <Pressable testID="export-csv" onPress={exportCsv} accessibilityRole="button" style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: c.line, flexDirection: 'row', gap: 4, alignItems: 'center' }}>
              <Feather name="download" size={12} color={c.ink} /><Text style={{ color: c.ink, fontWeight: '700', fontSize: 12 }}>CSV</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {loading && !data ? <ActivityIndicator color={c.accent} /> : null}
      {err ? (
        <View style={card}><Text style={{ color: c.bad }}>{err}</Text><Pressable onPress={load}><Text style={{ color: c.accent, fontWeight: '700' }}>Try again</Text></Pressable></View>
      ) : null}
      {note ? <View testID="collecting-note" style={[card, { flexDirection: 'row', gap: 8 }]}><Feather name="clock" size={14} color={c.muted} /><Text style={[sub, { flex: 1 }]}>{note}</Text></View> : null}

      {data && pro && hasFeature(tier, 'rollup') ? (
        <View style={card} testID="rollup">
          <Text style={h}>All listings</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
            {(['views', 'saves', 'inquiries', 'matches'] as const).map((k) => {
              const ch = pctChange(pro.totals[k], pro.previous[k]);
              return (
                <View key={k} style={{ minWidth: 90 }}>
                  <Text style={sub}>{k[0].toUpperCase() + k.slice(1)}</Text>
                  <Text style={{ color: c.ink, fontWeight: '800', fontSize: 20 }}>{pro.totals[k]}</Text>
                  <Text style={{ color: ch == null ? c.muted : ch >= 0 ? c.good : c.bad, fontSize: 11 }}>{ch == null ? 'No earlier data' : (ch >= 0 ? '+' : '') + ch + '% vs previous ' + data.days + 'd'}</Text>
                </View>
              );
            })}
          </View>
        </View>
      ) : null}

      {data ? (
        <View style={card} testID="listing-table">
          <Text style={h}>Listings</Text>
          {listings.length === 0 ? <Text style={sub}>You have no listings yet.</Text> : null}
          {listings.map((l) => <ListingRow key={l.id} l={l} c={c} showDaily={hasFeature(tier, 'daily')} compare={pro?.compare.find((x) => x.id === l.id)} />)}
        </View>
      ) : null}

      {data && !hasFeature(tier, 'daily') ? <Locked f="daily" /> : null}
      {data ? (hasFeature(tier, 'weekly_email')
        ? <View style={card}><Text style={h}>Weekly email summary</Text><Text style={sub}>Included with your plan. Weekly summaries start once email delivery is switched on.</Text></View>
        : <Locked f="weekly_email" />) : null}

      {data && pro ? (
        <>
          <View style={card} testID="funnel">
            <Text style={h}>View to match funnel</Text>
            <Text style={sub}>Unique renters in this period</Text>
            {([['Viewed', pro.funnel.viewers], ['Saved', pro.funnel.savers], ['Inquired', pro.funnel.inquirers], ['Matched', pro.funnel.matched]] as const).map(([lab, n]) => (
              <View key={lab} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ color: c.ink, width: 70 }}>{lab}</Text>
                <View style={{ flex: 1, height: 10, borderRadius: 5, backgroundColor: c.line }}>
                  <View style={{ width: ((pro.funnel.viewers ? Math.min(100, (n / pro.funnel.viewers) * 100) : 0) + '%') as any, height: 10, borderRadius: 5, backgroundColor: c.accent }} />
                </View>
                <Text style={{ color: c.ink, width: 40, textAlign: 'right' }}>{n}</Text>
              </View>
            ))}
          </View>
          <View style={card} testID="response">
            <Text style={h}>Response time</Text>
            <Text style={{ color: c.ink }}>Median first reply: {fmtHours(pro.response.median_hours)}</Text>
            <Text style={sub}>{pro.response.answered} of {pro.response.inquiries} inquiries answered · {pro.response.within_24h} within 24 hours</Text>
          </View>
          <View style={card} testID="revenue">
            <Text style={h}>Revenue</Text>
            <Text style={{ color: c.ink }}>{fmtMoney(pro.revenue.monthly_rent)}/mo from {pro.revenue.rented_listings} rented listing{pro.revenue.rented_listings === 1 ? '' : 's'}</Text>
            <Text style={sub}>{pro.revenue.rented_in_window} rented in this period. Based on listed rent of listings marked rented.</Text>
          </View>
          <View style={card}><Text style={sub}>Similar-listing comparison uses anonymous medians of at least 5 listings in the same city with the same bedrooms and type and rent within 25%. Shown under each listing.</Text></View>
        </>
      ) : data ? (
        <>
          <Locked f="trends" /><Locked f="funnel" /><Locked f="response" /><Locked f="compare" /><Locked f="revenue" /><Locked f="csv" />
        </>
      ) : null}
    </View>
  );
}

function ListingRow({ l, c, showDaily, compare }: { l: ListingStats; c: AnalyticsColors; showDaily: boolean; compare?: { peers: number; peer_median_views?: number; peer_median_saves?: number; peer_median_inquiries?: number } }) {
  const max = Math.max(1, ...(l.daily || []).map((d) => d.views));
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: c.line, paddingTop: 8, gap: 4 }} testID={'listing-' + l.id}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <Text style={{ color: c.ink, fontWeight: '700', flex: 1 }} numberOfLines={1}>{l.title}</Text>
        <Text style={{ color: c.muted, fontSize: 12 }}>{l.status}</Text>
      </View>
      <Text style={{ color: c.ink, fontSize: 13 }}>
        {l.views} views · {l.saves} saves · {l.inquiries} inquiries{l.matches != null ? ' · ' + l.matches + ' matches' : ''}
        <Text style={{ color: c.muted }}>{'  '}save {rate(l.saves, l.views)} · inquiry {rate(l.inquiries, l.views)}</Text>
      </Text>
      {compare ? (
        <Text style={{ color: c.muted, fontSize: 12 }}>
          {compare.peer_median_views != null
            ? 'Similar listings (median of ' + compare.peers + '): ' + compare.peer_median_views + ' views · ' + compare.peer_median_saves + ' saves · ' + compare.peer_median_inquiries + ' inquiries'
            : 'Not enough similar listings to compare yet.'}
        </Text>
      ) : null}
      {showDaily && l.daily?.length ? (
        <View accessibilityLabel={'Daily views for ' + l.title} style={{ flexDirection: 'row', alignItems: 'flex-end', height: 40, gap: 1 }}>
          {l.daily.map((d) => <View key={d.day} style={{ flex: 1, height: Math.max(2, (d.views / max) * 40), backgroundColor: d.views ? c.accent : c.line, borderRadius: 1 }} />)}
        </View>
      ) : null}
    </View>
  );
}
