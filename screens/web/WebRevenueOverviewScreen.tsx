import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { H, R, HostShell, Card } from './host/_shell';
import { useAuth } from '../../contexts/AuthContext';
import {
  getRevenueSummary,
  getSpendingBreakdown,
  getRecentTransactions,
  formatCents,
  type RevenueSummary,
  type SpendingBreakdown,
  type Transaction,
} from '../../services/revenueService';

import { palette } from '../../constants/tokens';
const AMBER_PI = palette.amber;
const GREEN = '#3ECF8E';
const AMBER = '#F59E0B';
const RED = '#EF4444';

type Period = '30d' | '90d' | 'all';
const PERIOD_DAYS: Record<Period, number> = { '30d': 30, '90d': 90, 'all': 365 * 5 };

function txIconBg(type: string): { bg: string; isRevenue: boolean } {
  if (type === 'booking_confirmed') return { bg: 'rgba(62,207,142,0.12)', isRevenue: true };
  if (type === 'subscription_payment') return { bg: 'rgba(108,92,231,0.12)', isRevenue: false };
  if (type === 'boost_purchase') return { bg: 'rgba(62,207,142,0.12)', isRevenue: false };
  return { bg: 'rgba(255,176,0,0.12)', isRevenue: false };
}

function fmtTxDate(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function describeTx(t: Transaction): string {
  if (t.description) return t.description;
  if (t.type === 'subscription_payment') return 'Subscription payment';
  if (t.type === 'boost_purchase') return 'Listing boost';
  if (t.type === 'booking_confirmed') return 'Booking revenue';
  return t.type.replace(/_/g, ' ');
}

export default function WebRevenueOverviewScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [period, setPeriod] = useState<Period>('30d');
  const [summary, setSummary] = useState<RevenueSummary | null>(null);
  const [breakdown, setBreakdown] = useState<SpendingBreakdown | null>(null);
  const [txs, setTxs] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    setLoading(true); setErr(null);
    try {
      const [s, b, t] = await Promise.all([
        getRevenueSummary(user.id, PERIOD_DAYS[period]),
        getSpendingBreakdown(user.id, period === '30d' ? 4 : period === '90d' ? 6 : 12),
        getRecentTransactions(user.id, 8),
      ]);
      setSummary(s); setBreakdown(b); setTxs(t);
    } catch (e: any) {
      setErr(e?.message || 'Could not load revenue data');
    } finally {
      setLoading(false);
    }
  }, [user?.id, period]);

  useEffect(() => { load(); }, [load]);

  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  const monthlyMax = breakdown
    ? Math.max(1, ...breakdown.monthlyTrend.map(m => m.subscription + m.boosts + m.other))
    : 1;

  return (
    <HostShell activeKey="WebRevenueOverview" noPadding>
      <View style={s.layout}>
        <Pressable onPress={back}><Text style={s.back}>← Back</Text></Pressable>
        <Text style={s.pageTitle}>Revenue & Spending</Text>

        <View style={{ flexDirection: 'row', gap: 6, marginBottom: 20 }}>
          {([['30d', '30 days'], ['90d', '90 days'], ['all', 'All Time']] as const).map(([key, label]) => {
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

        {!user ? (
          <Card style={{ padding: 18 }}><Text style={{ color: H.ink2 }}>Sign in to view revenue data.</Text></Card>
        ) : loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={H.primary} /></View>
        ) : err ? (
          <Card style={{ padding: 18, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}>
            <Text style={{ color: '#B91C1C', fontWeight: '700' }}>{err}</Text>
            <Pressable onPress={load} style={[s.periodBtn, { marginTop: 10, alignSelf: 'flex-start' }]}>
              <Text style={s.periodText}>Retry</Text>
            </Pressable>
          </Card>
        ) : summary ? (
          <>
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 20 }}>
              <Summary
                label="Total Spent"
                value={formatCents(summary.totalSpent)}
                trend={summary.spendTrend === 'up' ? 'up' : 'down'}
                trendText={
                  summary.spendTrend === 'flat'
                    ? 'No change vs last period'
                    : `${summary.spendTrendPercent > 0 ? '+' : ''}${summary.spendTrendPercent}% vs last period`
                }
                showTrend={summary.spendTrend !== 'flat' || summary.previousPeriodSpent > 0}
              />
              <Summary
                label="Booking Revenue"
                value={formatCents(summary.bookingRevenue)}
                trend="up"
                trendText={`${summary.transactionCount} txn${summary.transactionCount === 1 ? '' : 's'}`}
                showTrend={summary.bookingRevenue > 0 || summary.transactionCount > 0}
              />
            </View>

            <Section title="Spending Breakdown">
              <Card style={{ padding: 16 }}>
                {breakdown && breakdown.categories.length > 0 ? (
                  breakdown.categories.map((b, idx) => (
                    <View key={b.label} style={{ marginBottom: idx === breakdown.categories.length - 1 ? 0 : 12 }}>
                      <View style={s.bdHeader}>
                        <View style={[s.bdDot, { backgroundColor: b.color }]} />
                        <Text style={s.bdLabel}>{b.label}</Text>
                        <Text style={s.bdAmount}>{formatCents(b.amountCents)}</Text>
                        <Text style={s.bdPct}>{b.percentage}%</Text>
                      </View>
                      <View style={[s.bdBarBg, { backgroundColor: H.bg2 }]}>
                        <View style={[s.bdBar, { width: `${b.percentage}%`, backgroundColor: b.color }]} />
                      </View>
                    </View>
                  ))
                ) : (
                  <Text style={{ fontSize: 13, color: H.ink3, textAlign: 'center', paddingVertical: 18 }}>No spending in this window yet</Text>
                )}
              </Card>
            </Section>

            <Section title="Monthly Spending">
              <Card style={{ padding: 16 }}>
                {breakdown && breakdown.monthlyTrend.length > 0 ? (
                  <>
                    <View style={s.stackedBars}>
                      {breakdown.monthlyTrend.slice(-6).map((m) => {
                        const total = m.subscription + m.boosts + m.other;
                        const colHeight = Math.max(4, Math.round((total / monthlyMax) * 140));
                        const sub = total > 0 ? Math.round((m.subscription / total) * colHeight) : 0;
                        const boosts = total > 0 ? Math.round((m.boosts / total) * colHeight) : 0;
                        const other = colHeight - sub - boosts;
                        return (
                          <View key={m.month} style={s.stackedCol}>
                            <View style={s.stackedBar}>
                              <View style={{ height: other, backgroundColor: AMBER }} />
                              <View style={{ height: boosts, backgroundColor: GREEN }} />
                              <View style={{ height: sub, backgroundColor: AMBER_PI, borderTopLeftRadius: 3, borderTopRightRadius: 3 }} />
                            </View>
                            <Text style={s.barLabel}>{m.month}</Text>
                          </View>
                        );
                      })}
                    </View>
                    <View style={s.legendRow}>
                      <Legend color={AMBER_PI} text="Sub" />
                      <Legend color={GREEN} text="Boosts" />
                      <Legend color={AMBER} text="Other" />
                    </View>
                  </>
                ) : (
                  <Text style={{ fontSize: 13, color: H.ink3, textAlign: 'center', paddingVertical: 28 }}>No monthly history yet</Text>
                )}
              </Card>
            </Section>

            <Section title="ROI Metrics">
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Roi value={summary.costPerInquiry != null ? formatCents(summary.costPerInquiry) : '—'} label="per inquiry" />
                <Roi value={summary.costPerBooking != null ? formatCents(summary.costPerBooking) : '—'} label="per booking" />
              </View>
            </Section>

            <Section title="Recent Activity">
              <Card style={{ padding: 16 }}>
                {txs.length === 0 ? (
                  <Text style={{ fontSize: 13, color: H.ink3, textAlign: 'center', paddingVertical: 18 }}>No transactions yet</Text>
                ) : (
                  txs.map((t, idx) => {
                    const meta = txIconBg(t.type);
                    const sign = meta.isRevenue ? '+' : '-';
                    const amount = `${sign}${formatCents(Math.abs(t.amountCents))}`;
                    return (
                      <View
                        key={t.id}
                        style={[s.txRow, idx !== txs.length - 1 && { borderBottomWidth: 1, borderBottomColor: H.line }]}
                      >
                        <View style={[s.txIcon, { backgroundColor: meta.bg }]}>
                          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: meta.isRevenue ? GREEN : AMBER_PI }} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={s.txLabel} numberOfLines={1}>{describeTx(t)}</Text>
                          <Text style={s.txDate}>{fmtTxDate(t.createdAt)}</Text>
                        </View>
                        <Text style={[s.txAmount, { color: meta.isRevenue ? GREEN : H.ink }]}>{amount}</Text>
                      </View>
                    );
                  })
                )}
              </Card>
            </Section>
          </>
        ) : null}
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

function Summary({ label, value, trend, trendText, showTrend }: {
  label: string; value: string; trend: 'up' | 'down'; trendText: string; showTrend: boolean;
}) {
  const up = trend === 'up';
  return (
    <View style={s.summaryCard}>
      <Text style={s.summaryLabel}>{label}</Text>
      <Text style={s.summaryValue}>{value}</Text>
      {showTrend ? (
        <View style={[s.trendPill, { backgroundColor: up ? 'rgba(62,207,142,0.12)' : 'rgba(239,68,68,0.12)' }]}>
          <Text style={[s.trendText, { color: up ? GREEN : RED }]}>{up ? '↑' : '↓'} {trendText}</Text>
        </View>
      ) : null}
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
