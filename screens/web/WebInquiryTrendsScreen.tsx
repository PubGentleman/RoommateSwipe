import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { H, R, HostShell, Card } from './host/_shell';
import { useAuth } from '../../contexts/AuthContext';
import { getPlanLimits, type HostPlan } from '../../constants/planLimits';
import {
  getConversionFunnel,
  getInquiryTrends,
  type FunnelData,
  type InquiryTrendData,
} from '../../services/listingAnalyticsService';

import { palette } from '../../constants/tokens';
const BLUE = '#3B82F6';
const AMBER_PI = palette.amber;
const AMBER = '#F59E0B';
const GREEN = '#22C55E';
const TEAL_GREEN = '#10B981';
const GOOD = '#3ECF8E';
const RED = '#EF4444';
const GRAY = '#9CA3AF';
const GOLD = '#FACC15';

type Period = '7d' | '30d' | '90d';
const DAYS_FOR: Record<Period, number> = { '7d': 7, '30d': 30, '90d': 90 };

const FUNNEL_STEPS = [
  { key: 'views', label: 'Views', color: BLUE },
  { key: 'saves', label: 'Saves', color: AMBER_PI },
  { key: 'inquiries', label: 'Inquiries', color: AMBER },
  { key: 'accepted', label: 'Accepted', color: GREEN },
  { key: 'booked', label: 'Booked', color: TEAL_GREEN },
] as const;

const STATUS_META: Record<string, { color: string }> = {
  Pending: { color: AMBER },
  Accepted: { color: GREEN },
  Passed: { color: RED },
  Expired: { color: GRAY },
};

function fmtNum(n: number) {
  if (!isFinite(n)) return '0';
  return Math.round(n).toLocaleString();
}
function fmtPct(n: number) {
  if (!isFinite(n)) return '0%';
  return `${Math.round(n * 10) / 10}%`;
}

export default function WebInquiryTrendsScreen() {
  const navigation = useNavigation<any>();
  const { user, getHostPlan } = useAuth();
  const hostPlan = (getHostPlan?.() ?? 'free') as HostPlan;
  const planLimits = getPlanLimits(hostPlan);
  const canSeeCharts = planLimits.analyticsLevel === 'basic' || planLimits.analyticsLevel === 'advanced';
  const [period, setPeriod] = useState<Period>('30d');
  const [funnel, setFunnel] = useState<FunnelData | null>(null);
  const [trends, setTrends] = useState<InquiryTrendData | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const reqRef = useRef(0);

  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const reqId = ++reqRef.current;
    setLoading(true); setErr(null);
    try {
      const days = DAYS_FOR[period];
      const [f, t] = await Promise.all([
        getConversionFunnel(user.id, days),
        getInquiryTrends(user.id, days),
      ]);
      if (reqId !== reqRef.current) return;
      setFunnel(f);
      setTrends(t);
    } catch (e: any) {
      if (reqId === reqRef.current) setErr(e?.message || 'Could not load analytics');
    } finally {
      if (reqId === reqRef.current) setLoading(false);
    }
  }, [user?.id, period]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const funnelRows = useMemo(() => {
    if (!funnel) return [];
    const max = Math.max(funnel.views, 1);
    return FUNNEL_STEPS.map(step => {
      const count = (funnel as any)[step.key] as number;
      const widthPct = Math.max(8, Math.round((count / max) * 100));
      const sharePct = funnel.views > 0 ? (count / funnel.views) * 100 : 0;
      return { ...step, count, widthPct, sharePct };
    });
  }, [funnel]);

  const statusRows = useMemo(() => {
    if (!trends) return [];
    const total = trends.statusBreakdown.reduce((s, r) => s + r.count, 0);
    return trends.statusBreakdown.map(r => ({
      label: r.status,
      color: STATUS_META[r.status]?.color || r.color || GRAY,
      count: r.count,
      pct: total > 0 ? Math.round((r.count / total) * 100) : 0,
    }));
  }, [trends]);

  const avgResponseHours = useMemo(() => {
    if (!trends || trends.avgResponseTimeByDay.length === 0) return null;
    const tot = trends.avgResponseTimeByDay.reduce((s, d) => s + d.hours, 0);
    return Math.round((tot / trends.avgResponseTimeByDay.length) * 10) / 10;
  }, [trends]);

  const responseBadge = avgResponseHours == null
    ? { label: 'No data', color: GRAY }
    : avgResponseHours <= 4
      ? { label: 'Great', color: GOOD }
      : avgResponseHours <= 12
        ? { label: 'Good', color: AMBER }
        : { label: 'Slow', color: RED };

  const goListing = useCallback((listingId: string) => {
    try { navigation.navigate('WebListingPerformance', { listingId }); } catch { /* no-op */ }
  }, [navigation]);

  return (
    <HostShell activeKey="WebInquiryTrends" noPadding>
      <View style={s.layout}>
        <Pressable onPress={back}><Text style={s.back}>← Back</Text></Pressable>
        <Text style={s.pageTitle}>Inquiry Trends</Text>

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

        {loading && !funnel ? (
          <Card style={{ padding: 32, alignItems: 'center' }}><ActivityIndicator color={H.primary} /></Card>
        ) : err ? (
          <Card style={{ padding: 20 }}>
            <Text style={{ color: H.ink, fontWeight: '700', marginBottom: 6 }}>Couldn't load analytics</Text>
            <Text style={{ color: H.ink3, fontSize: 13, marginBottom: 12 }}>{err}</Text>
            <Pressable onPress={load} style={{ alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: H.primary }}>
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>Try again</Text>
            </Pressable>
          </Card>
        ) : (
          <>
            <Section icon="📊" iconColor={BLUE} title="Conversion Funnel">
              <Card style={{ padding: 20 }}>
                {funnelRows.length === 0 || (funnel?.views ?? 0) === 0 ? (
                  <Text style={{ color: H.ink3, fontSize: 13 }}>No activity in this period yet.</Text>
                ) : (
                  <>
                    {funnelRows.map((f, idx) => (
                      <View key={f.key} style={{ marginBottom: idx === funnelRows.length - 1 ? 0 : 14 }}>
                        <View style={s.funnelLabelRow}>
                          <Text style={s.funnelLabel}>{f.label}</Text>
                          <Text style={s.funnelCount}>{fmtNum(f.count)}</Text>
                        </View>
                        <View style={[s.funnelBarBg, { backgroundColor: H.bg2 }]}>
                          <View style={[s.funnelBar, { width: `${f.widthPct}%`, backgroundColor: f.color }]}>
                            <Text style={s.funnelPct}>{fmtPct(f.sharePct)}</Text>
                          </View>
                        </View>
                      </View>
                    ))}
                    <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
                      <Callout value={fmtPct(funnel!.conversionRates.viewToInquiry)} label="View to Inquiry" />
                      <Callout value={fmtPct(funnel!.conversionRates.inquiryToAccept)} label="Inquiry to Accept" />
                      <Callout value={fmtPct(funnel!.conversionRates.overallConversion)} label="Overall" />
                    </View>
                  </>
                )}
              </Card>
            </Section>

            <Section icon="📈" iconColor={AMBER} title="Inquiry Status">
              <Card style={{ padding: 16 }}>
                {statusRows.every(r => r.count === 0) ? (
                  <Text style={{ color: H.ink3, fontSize: 13 }}>No inquiries in this period.</Text>
                ) : statusRows.map((row) => (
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

            {canSeeCharts ? (
              <>
                <Section icon="📊" iconColor={GREEN} title="Daily Activity">
                  <Card style={{ padding: 16 }}>
                    {!trends || trends.dailyCounts.length === 0 ? (
                      <Text style={{ color: H.ink3, fontSize: 13 }}>No daily activity yet.</Text>
                    ) : (
                      <DailyStackedChart data={trends.dailyCounts} period={DAYS_FOR[period]} />
                    )}
                  </Card>
                </Section>

                <Section icon="⏱" iconColor={AMBER_PI} title="Response Time Trend">
                  <Card style={{ padding: 16 }}>
                    <View style={s.responseAvg}>
                      <Text style={s.responseAvgText}>
                        {avgResponseHours == null ? 'No responses yet' : `Average: ${avgResponseHours} hour${avgResponseHours === 1 ? '' : 's'}`}
                      </Text>
                      <View style={[s.responseBadge, { backgroundColor: responseBadge.color }]}>
                        <Text style={{ color: '#fff', fontSize: 12, fontWeight: '800' }}>{responseBadge.label}</Text>
                      </View>
                    </View>
                    {trends && trends.avgResponseTimeByDay.length > 1 ? (
                      <View style={{ marginTop: 14 }}>
                        <MiniBarChart data={trends.avgResponseTimeByDay.map(d => ({ label: d.date.substring(5), value: d.hours }))} color={AMBER_PI} />
                      </View>
                    ) : null}
                  </Card>
                </Section>
              </>
            ) : (
              <View style={s.lockedCard}>
                <Text style={{ fontSize: 22, marginBottom: 4 }}>🔒</Text>
                <Text style={s.lockedTitle}>Charts & Trends</Text>
                <Text style={s.lockedMsg}>Upgrade to Pro for daily activity charts and response-time trends.</Text>
                <Pressable
                  onPress={() => { try { navigation.navigate('WebManageSubscription' as any); } catch { /* no-op */ } }}
                  style={s.lockedBtn}
                >
                  <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>Upgrade plan</Text>
                </Pressable>
              </View>
            )}

            {trends && trends.superInterestRate > 0 ? (
              <View style={[s.superCallout, { backgroundColor: 'rgba(255,215,0,0.08)', borderColor: 'rgba(255,215,0,0.25)' }]}>
                <Text style={{ fontSize: 14, color: GOLD }}>⭐</Text>
                <Text style={s.superText}>{trends.superInterestRate}% of inquiries are Super messages</Text>
              </View>
            ) : null}

            <Section icon="🏆" iconColor={H.primary} title="Top Listings by Inquiries">
              <Card style={{ padding: 16 }}>
                {!trends || trends.topInquiryListings.length === 0 ? (
                  <Text style={{ color: H.ink3, fontSize: 13 }}>No listings have inquiries in this period yet.</Text>
                ) : trends.topInquiryListings.slice(0, 5).map((row, idx, arr) => (
                  <Pressable
                    key={row.listingId}
                    onPress={() => goListing(row.listingId)}
                    style={[
                      s.topRow,
                      idx !== arr.length - 1 && { borderBottomWidth: 1, borderBottomColor: H.line },
                    ]}
                  >
                    <Text style={s.topRank}>{idx + 1}.</Text>
                    <Text style={s.topTitle} numberOfLines={1}>{row.title}</Text>
                    <Text style={[s.topCount, { color: H.primary }]}>{row.count}</Text>
                    <Text style={{ color: H.ink3, fontSize: 16 }}>›</Text>
                  </Pressable>
                ))}
              </Card>
            </Section>
          </>
        )}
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

function DailyStackedChart({ data, period }: { data: InquiryTrendData['dailyCounts']; period: number }) {
  const aggregated = useMemo(() => {
    if (period <= 30) return data;
    const weeks: typeof data = [];
    for (let i = 0; i < data.length; i += 7) {
      const chunk = data.slice(i, i + 7);
      if (chunk.length === 0) continue;
      weeks.push({
        date: chunk[0].date,
        pending: chunk.reduce((s, d) => s + d.pending, 0),
        accepted: chunk.reduce((s, d) => s + d.accepted, 0),
        passed: chunk.reduce((s, d) => s + d.passed, 0),
        expired: chunk.reduce((s, d) => s + d.expired, 0),
      });
    }
    return weeks;
  }, [data, period]);

  const maxVal = Math.max(...aggregated.map(d => d.pending + d.accepted + d.passed + d.expired), 1);
  const showEveryN = aggregated.length > 14 ? Math.ceil(aggregated.length / 7) : aggregated.length > 7 ? 2 : 1;

  return (
    <View>
      <View style={s.chartBars}>
        {aggregated.map((d, i) => {
          const total = d.pending + d.accepted + d.passed + d.expired;
          const heightPct = Math.max(2, (total / maxVal) * 100);
          const segs = [
            { val: d.accepted, color: '#27AE60' },
            { val: d.pending, color: '#F39C12' },
            { val: d.passed, color: '#E74C3C' },
            { val: d.expired, color: '#95A5A6' },
          ];
          return (
            <View key={`${d.date}-${i}`} style={s.chartBarCol}>
              <View style={[s.chartBarOuter, { height: `${heightPct}%`, backgroundColor: total === 0 ? H.bg3 : 'transparent' }]}>
                {total > 0 ? segs.map((seg, si) => {
                  const segPct = (seg.val / total) * 100;
                  return segPct > 0 ? (
                    <View key={si} style={{ height: `${segPct}%`, backgroundColor: seg.color, width: '100%' }} />
                  ) : null;
                }) : null}
              </View>
              {i % showEveryN === 0 ? (
                <Text style={s.chartLabel} numberOfLines={1}>{d.date.substring(5)}</Text>
              ) : <Text style={s.chartLabel}> </Text>}
            </View>
          );
        })}
      </View>
      <View style={s.chartLegend}>
        {[
          { label: 'Accepted', color: '#27AE60' },
          { label: 'Pending', color: '#F39C12' },
          { label: 'Passed', color: '#E74C3C' },
          { label: 'Expired', color: '#95A5A6' },
        ].map(l => (
          <View key={l.label} style={s.legendItem}>
            <View style={[s.legendDot, { backgroundColor: l.color }]} />
            <Text style={s.legendText}>{l.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function MiniBarChart({ data, color }: { data: { label: string; value: number }[]; color: string }) {
  const maxVal = Math.max(...data.map(d => d.value), 1);
  return (
    <View>
      <View style={s.miniChartBars}>
        {data.map((d, i) => {
          const heightPct = Math.max(2, (d.value / maxVal) * 100);
          return (
            <View key={`${d.label}-${i}`} style={s.miniBarCol}>
              <View style={{ width: '100%', height: `${heightPct}%`, backgroundColor: color, borderRadius: 2 }} />
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
        <Text style={s.chartLabel}>{data[0]?.label}</Text>
        <Text style={s.chartLabel}>{data[data.length - 1]?.label}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  layout: { maxWidth: 620, width: '100%', alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 32 },
  back: { color: H.ink2, fontSize: 14, marginBottom: 16 },
  pageTitle: { fontSize: 20, fontWeight: '800', color: H.ink, marginBottom: 20 },
  periodBtn: { paddingVertical: 6, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: H.line, backgroundColor: H.bg },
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
  superCallout: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: R.md, borderWidth: 1, marginBottom: 20 },
  superText: { fontSize: 13, color: H.ink },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 },
  topRank: { fontSize: 14, fontWeight: '800', color: H.ink3, width: 24 },
  topTitle: { flex: 1, fontSize: 14, color: H.ink },
  topCount: { fontSize: 14, fontWeight: '800' },
  chartBars: { flexDirection: 'row', alignItems: 'flex-end', height: 120, gap: 2 },
  chartBarCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' },
  chartBarOuter: { width: '100%', borderRadius: 2, overflow: 'hidden', justifyContent: 'flex-end', minHeight: 2 },
  chartLabel: { fontSize: 9, color: H.ink3, marginTop: 4, height: 12 },
  chartLegend: { flexDirection: 'row', flexWrap: 'wrap' as any, gap: 12, justifyContent: 'center', marginTop: 14 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 11, color: H.ink2, fontWeight: '600' },
  miniChartBars: { flexDirection: 'row', alignItems: 'flex-end', height: 60, gap: 2 },
  miniBarCol: { flex: 1, justifyContent: 'flex-end', height: '100%' },
  lockedCard: {
    padding: 28, marginBottom: 20, borderRadius: R.lg, backgroundColor: H.bg,
    borderWidth: 1, borderColor: H.line, alignItems: 'center', gap: 6,
  },
  lockedTitle: { fontSize: 16, fontWeight: '800', color: H.ink },
  lockedMsg: { fontSize: 13, color: H.ink3, textAlign: 'center', maxWidth: 320, marginBottom: 8 },
  lockedBtn: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 22, backgroundColor: H.primary },
});
