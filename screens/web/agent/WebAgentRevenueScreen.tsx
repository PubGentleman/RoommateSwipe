import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { A, R, AgentShell, Card, Btn, H1, H3, H4, Small, Avatar, ProgressBar } from './_shell';
import { useAuth } from '../../../contexts/AuthContext';
import { getAgentPlacements, AgentPlacementWithDetails } from '../../../services/agentMatchmakerService';
import { getSubscription } from '../../../services/subscriptionService';

type PeriodKey = 'month' | '30d' | '90d' | 'ytd';
const PERIODS: Array<{ id: PeriodKey; label: string }> = [
  { id: 'month', label: 'This Month' },
  { id: '30d', label: 'Last 30 Days' },
  { id: '90d', label: 'Last 90 Days' },
  { id: 'ytd', label: 'Year to Date' },
];

function periodStartISO(p: PeriodKey): string {
  const now = new Date();
  if (p === 'month') return new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  if (p === '30d') return new Date(now.getTime() - 30 * 86400000).toISOString();
  if (p === '90d') return new Date(now.getTime() - 90 * 86400000).toISOString();
  return new Date(now.getFullYear(), 0, 1).toISOString();
}

function fmtMoney(cents: number) {
  const n = Math.round(cents / 100);
  return n >= 1000 ? `$${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}k` : `$${n.toLocaleString()}`;
}
function fmtMoneyExact(cents: number) {
  return `$${Math.round(cents / 100).toLocaleString()}`;
}
function shortDate(iso: string) {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

const PLAN_INFO: Record<string, { label: string; priceCents: number; perks: string[]; nextLabel?: string }> = {
  pay_per_use: { label: 'Pay-per-use', priceCents: 0, perks: ['$199 per placement', 'Up to 5 active groups', 'Basic AI suggestions'], nextLabel: 'Upgrade to Starter' },
  starter: { label: 'Starter', priceCents: 4900, perks: ['$149 placement fee', 'Up to 10 active groups', 'Basic AI suggestions'], nextLabel: 'Upgrade to Pro' },
  pro: { label: 'Pro', priceCents: 9900, perks: ['$99 placement fee', 'AI group suggestions', '25 active groups', 'Priority matching'], nextLabel: 'Upgrade to Business' },
  business: { label: 'Business', priceCents: 14900, perks: ['$0 placement fee', 'Unlimited groups', 'Top of search', 'Dedicated support'] },
  agent_starter: { label: 'Starter', priceCents: 4900, perks: ['$149 placement fee', 'Up to 10 active groups', 'Basic AI suggestions'], nextLabel: 'Upgrade to Pro' },
  agent_pro: { label: 'Pro', priceCents: 9900, perks: ['$99 placement fee', 'AI group suggestions', '25 active groups', 'Priority matching'], nextLabel: 'Upgrade to Business' },
  agent_business: { label: 'Business', priceCents: 14900, perks: ['$0 placement fee', 'Unlimited groups', 'Top of search', 'Dedicated support'] },
};

export default function WebAgentRevenueScreen() {
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const [period, setPeriod] = useState<PeriodKey>('month');
  const [placements, setPlacements] = useState<AgentPlacementWithDetails[]>([]);
  const [allPlacements, setAllPlacements] = useState<AgentPlacementWithDetails[] | null>(null);
  const [planRow, setPlanRow] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const reqRef = useRef(0);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const reqId = ++reqRef.current;
    setLoading(true);
    setErr(null);
    try {
      const sinceForTrend = new Date(); sinceForTrend.setMonth(sinceForTrend.getMonth() - 6); sinceForTrend.setDate(1);
      const [scoped, full, sub] = await Promise.all([
        getAgentPlacements(user.id, periodStartISO(period)),
        getAgentPlacements(user.id, sinceForTrend.toISOString()),
        getSubscription(user.id).catch(() => null),
      ]);
      if (reqId !== reqRef.current) return;
      setPlacements(scoped);
      setAllPlacements(full);
      setPlanRow(sub);
    } catch (e: any) {
      if (reqId === reqRef.current) setErr(e?.message || 'Could not load revenue data');
    } finally {
      if (reqId === reqRef.current) setLoading(false);
    }
  }, [user?.id, period]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const kpis = useMemo(() => {
    const charged = placements.filter(p => p.billingStatus === 'charged');
    const pending = placements.filter(p => p.billingStatus === 'pending');
    const totalEarnedCents = charged.reduce((s, p) => s + (p.placementFeeCents || 0), 0);
    const pendingCents = pending.reduce((s, p) => s + (p.placementFeeCents || 0), 0);
    const placementsCount = placements.length;
    const avg = placementsCount > 0 ? Math.round((totalEarnedCents + pendingCents) / placementsCount) : 0;
    return { totalEarnedCents, pendingCents, placementsCount, avgCents: avg };
  }, [placements]);

  const trend = useMemo(() => {
    const out: { month: string; value: number }[] = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const next = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
      const sumCents = (allPlacements || []).reduce((s, p) => {
        if (p.billingStatus === 'failed' || p.billingStatus === 'waived') return s;
        const t = new Date(p.placedAt).getTime();
        if (t >= d.getTime() && t < next.getTime()) return s + (p.placementFeeCents || 0);
        return s;
      }, 0);
      out.push({ month: d.toLocaleDateString([], { month: 'short' }), value: Math.round(sumCents / 100) });
    }
    return out;
  }, [allPlacements]);

  const planKey: string = (planRow?.plan as string) || 'pay_per_use';
  const planInfo = PLAN_INFO[planKey] || PLAN_INFO['pay_per_use'];

  const max = Math.max(1, ...trend.map(t => t.value));
  const CHART_H = 168;

  return (
    <AgentShell activeKey="WebAgentRevenue">
      <View style={s.headerRow}>
        <H1>Revenue & Commissions</H1>
      </View>

      <View style={s.tabs}>
        {PERIODS.map(p => (
          <Pressable key={p.id} onPress={() => setPeriod(p.id)} style={[s.tab, period === p.id && s.tabActive]}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: period === p.id ? A.primaryDark : A.ink2 }}>{p.label}</Text>
          </Pressable>
        ))}
      </View>

      {err ? (
        <Card style={{ marginBottom: 24, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Feather name="alert-circle" size={18} color="#B91C1C" />
            <Text style={{ flex: 1, color: '#B91C1C', fontWeight: '600' }}>{err}</Text>
            <Btn label="Try again" feather="refresh-cw" size="sm" onPress={load} />
          </View>
        </Card>
      ) : null}

      {loading && placements.length === 0 ? (
        <View style={{ padding: 60, alignItems: 'center' }}><ActivityIndicator color={A.primary} /></View>
      ) : (
        <>
          <View style={s.kpiRow}>
            <KpiCard label="TOTAL EARNED" value={fmtMoney(kpis.totalEarnedCents)} />
            <KpiCard label="PLACEMENTS" value={String(kpis.placementsCount)} />
            <KpiCard label="AVG COMMISSION" value={fmtMoney(kpis.avgCents)} />
            <KpiCard label="PENDING PAYOUTS" value={fmtMoney(kpis.pendingCents)} valueColor={kpis.pendingCents > 0 ? A.warning : A.ink} />
          </View>

          <Card style={{ marginBottom: 24 }}>
            <H3 style={{ marginBottom: 20 }}>Earnings & Spending Breakdown</H3>
            <View style={{ gap: 16 }}>
              <BreakdownRow
                label="Monthly Plan Cost"
                right={planInfo.priceCents > 0 ? `-${fmtMoneyExact(planInfo.priceCents)} · ${planInfo.label}` : `Free · ${planInfo.label}`}
                rightColor={A.ink2}
                pct={planInfo.priceCents > 0 ? Math.min(100, Math.round((planInfo.priceCents / Math.max(planInfo.priceCents + kpis.totalEarnedCents, 1)) * 100)) : 0}
                color="#FF6B6B"
              />
              <BreakdownRow
                label="Commission Earned"
                right={`+${fmtMoneyExact(kpis.totalEarnedCents)}`}
                rightColor={A.success}
                pct={kpis.totalEarnedCents > 0 ? 100 : 0}
                color={A.success}
              />
              <BreakdownRow
                label="Net Income"
                right={`${kpis.totalEarnedCents - planInfo.priceCents >= 0 ? '+' : '-'}${fmtMoneyExact(Math.abs(kpis.totalEarnedCents - planInfo.priceCents))}`}
                rightColor={kpis.totalEarnedCents - planInfo.priceCents >= 0 ? A.success : '#EF4444'}
                rightBold
                pct={Math.max(0, Math.min(100, Math.round(((kpis.totalEarnedCents - planInfo.priceCents) / Math.max(kpis.totalEarnedCents, 1)) * 100)))}
                color="#22c55e"
              />
            </View>
          </Card>

          <Card style={{ marginBottom: 24 }}>
            <H3 style={{ marginBottom: 20 }}>6-Month Commission Trend</H3>
            <View style={s.chartFrame}>
              {trend.map((t, i) => {
                const h = Math.max(4, Math.round((t.value / max) * CHART_H));
                return (
                  <View key={`${t.month}-${i}`} style={{ flex: 1, alignItems: 'center' }}>
                    <View style={{ flex: 1, justifyContent: 'flex-end', width: '70%' }}>
                      <View style={{ width: '100%', height: h, backgroundColor: '#3b82f6', borderRadius: 4 }} />
                    </View>
                    <Text style={{ fontSize: 12, color: A.ink3, marginTop: 6 }}>{t.month}</Text>
                    <Text style={{ fontSize: 10, color: A.ink4 }}>${t.value.toLocaleString()}</Text>
                  </View>
                );
              })}
            </View>
            {trend.every(t => t.value === 0) ? (
              <Small style={{ marginTop: 12, textAlign: 'center' }}>No commissions in the past 6 months yet.</Small>
            ) : null}
          </Card>

          <Card style={{ marginBottom: 24 }}>
            <H3 style={{ marginBottom: 16 }}>Recent Placements</H3>
            {placements.length === 0 ? (
              <View style={{ padding: 24, alignItems: 'center', gap: 8 }}>
                <Feather name="dollar-sign" size={26} color={A.ink4} />
                <Small style={{ textAlign: 'center' }}>No placements in this period yet.</Small>
              </View>
            ) : placements.map((p, i) => {
              const status = p.billingStatus;
              const isPending = status === 'pending';
              const isCharged = status === 'charged';
              const isFailed = status === 'failed';
              const isWaived = status === 'waived';
              const statusColor = isFailed ? '#EF4444' : isPending ? A.warning : isWaived ? A.ink3 : A.success;
              const statusBg = isFailed ? 'rgba(239,68,68,0.12)' : isPending ? 'rgba(255,193,7,0.12)' : isWaived ? 'rgba(100,116,139,0.12)' : 'rgba(34,197,94,0.12)';
              const statusLabel = isPending ? 'Pending' : isCharged ? 'Completed' : isFailed ? 'Failed' : 'Waived';
              const icon = isFailed ? 'x-circle' : isPending ? 'clock' : 'check-circle';
              return (
                <View key={p.id} style={[s.txRow, i < placements.length - 1 && { borderBottomWidth: 1, borderBottomColor: A.line }]}>
                  <View style={{ width: 32, height: 32, borderRadius: 999, backgroundColor: statusBg, alignItems: 'center', justifyContent: 'center' }}>
                    <Feather name={icon as any} size={16} color={statusColor} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: A.ink }}>
                      {(p.groupName || 'Group') + ' placement'}
                    </Text>
                    <Small style={{ marginTop: 2 }}>
                      {shortDate(p.placedAt)}{p.listingTitle ? ` · ${p.listingTitle}` : ''}{p.listingCity ? ` · ${p.listingCity}` : ''}
                    </Small>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: statusColor }}>+{fmtMoneyExact(p.placementFeeCents)}</Text>
                    <View style={[s.statusChip, { backgroundColor: statusBg }]}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: statusColor }}>{statusLabel}</Text>
                    </View>
                  </View>
                </View>
              );
            })}
          </Card>

          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <Feather name="info" size={16} color={A.info} />
              <H3>Your Current Plan</H3>
            </View>
            <View style={{ backgroundColor: A.bg2, borderRadius: R.md, padding: 20 }}>
              <H4 style={{ color: A.info, marginBottom: 4 }}>{planInfo.label}</H4>
              <Small style={{ marginBottom: 12 }}>
                {planInfo.priceCents > 0 ? `${fmtMoneyExact(planInfo.priceCents)}/month` : 'No monthly fee'}
                {planRow?.current_period_end ? ` · Renews ${shortDate(planRow.current_period_end)}` : ''}
              </Small>
              <View style={{ gap: 12, marginBottom: 16 }}>
                {planInfo.perks.map((p) => (
                  <View key={p} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Feather name="check" size={14} color={A.success} />
                    <Text style={{ fontSize: 13, color: A.ink2 }}>{p}</Text>
                  </View>
                ))}
              </View>
              {planInfo.nextLabel ? (
                <Btn
                  label={planInfo.nextLabel}
                  full
                  onPress={() => { try { navigation.navigate('WebHostPricing'); } catch { /* no-op */ } }}
                />
              ) : null}
            </View>
          </Card>
        </>
      )}
    </AgentShell>
  );
}

function KpiCard({ label, value, valueColor }: { label: string; value: string; valueColor?: string }) {
  return (
    <View style={{ flex: 1, padding: 20, backgroundColor: A.bg, borderRadius: R.lg, borderWidth: 1, borderColor: A.line }}>
      <Text style={{ fontSize: 11, fontWeight: '700', color: A.ink3, letterSpacing: 0.5, marginBottom: 8 }}>{label}</Text>
      <Text style={{ fontSize: 32, fontWeight: '800', color: valueColor || A.ink }}>{value}</Text>
    </View>
  );
}

function BreakdownRow({ label, right, rightColor, rightBold, pct, color }: { label: string; right: string; rightColor: string; rightBold?: boolean; pct: number; color: string }) {
  return (
    <View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
        <Text style={{ fontWeight: '700', fontSize: 14, color: A.ink }}>{label}</Text>
        <Text style={{ color: rightColor, fontSize: 14, fontWeight: rightBold ? '800' : '600' }}>{right}</Text>
      </View>
      <ProgressBar pct={pct} color={color} h={10} />
    </View>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 },
  tabs: { flexDirection: 'row', gap: 4, padding: 4, backgroundColor: A.bg, borderRadius: R.md, borderWidth: 1, borderColor: A.line, alignSelf: 'flex-start', marginBottom: 24 },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: R.sm },
  tabActive: { backgroundColor: A.primaryLight },
  kpiRow: { flexDirection: 'row', gap: 16, marginBottom: 24 },
  chartFrame: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 220, backgroundColor: A.bg2, borderRadius: R.md, padding: 16 },
  txRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 16 },
  statusChip: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: R.sm },
});
