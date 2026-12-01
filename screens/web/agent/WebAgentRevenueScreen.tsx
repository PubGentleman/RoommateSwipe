import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { A, R, AgentShell, Card, Btn, H1, H3, H4, Small } from './_shell';
import { useAuth } from '../../../contexts/AuthContext';
import { getCompletedGroups, type AgentGroupCompletionWithDetails } from '../../../services/agentMatchmakerService';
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

function fmtMoneyExact(cents: number) {
  return `$${Math.round(cents / 100).toLocaleString()}`;
}
function shortDate(iso: string) {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

// No placement/commission fees on any plan (Errol, Nov 30 2026): flat subscription + fixed top-ups only.
const PLAN_INFO: Record<string, { label: string; priceCents: number; perks: string[]; nextLabel?: string }> = {
  pay_per_use: { label: 'Free', priceCents: 0, perks: ['Up to 5 active groups', 'Basic AI suggestions'], nextLabel: 'Upgrade to Starter' },
  starter: { label: 'Starter', priceCents: 4900, perks: ['Up to 10 active groups', 'Basic AI suggestions'], nextLabel: 'Upgrade to Pro' },
  pro: { label: 'Pro', priceCents: 9900, perks: ['AI group suggestions', '25 active groups', 'Priority matching'], nextLabel: 'Upgrade to Business' },
  business: { label: 'Business', priceCents: 14900, perks: ['Unlimited groups', 'Top of search', 'Dedicated support'] },
  agent_starter: { label: 'Starter', priceCents: 4900, perks: ['Up to 10 active groups', 'Basic AI suggestions'], nextLabel: 'Upgrade to Pro' },
  agent_pro: { label: 'Pro', priceCents: 9900, perks: ['AI group suggestions', '25 active groups', 'Priority matching'], nextLabel: 'Upgrade to Business' },
  agent_business: { label: 'Business', priceCents: 14900, perks: ['Unlimited groups', 'Top of search', 'Dedicated support'] },
};

export default function WebAgentRevenueScreen() {
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const [period, setPeriod] = useState<PeriodKey>('month');
  const [completed, setCompleted] = useState<AgentGroupCompletionWithDetails[]>([]);
  const [allCompleted, setAllCompleted] = useState<AgentGroupCompletionWithDetails[] | null>(null);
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
        getCompletedGroups(user.id, periodStartISO(period)),
        getCompletedGroups(user.id, sinceForTrend.toISOString()),
        getSubscription(user.id).catch(() => null),
      ]);
      if (reqId !== reqRef.current) return;
      setCompleted(scoped);
      setAllCompleted(full);
      setPlanRow(sub);
    } catch (e: any) {
      if (reqId === reqRef.current) setErr(e?.message || 'Could not load activity');
    } finally {
      if (reqId === reqRef.current) setLoading(false);
    }
  }, [user?.id, period]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const trend = useMemo(() => {
    const out: { month: string; value: number }[] = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const next = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
      const count = (allCompleted || []).filter(p => {
        const t = new Date(p.completedAt).getTime();
        return t >= d.getTime() && t < next.getTime();
      }).length;
      out.push({ month: d.toLocaleDateString([], { month: 'short' }), value: count });
    }
    return out;
  }, [allCompleted]);

  const planKey: string = (planRow?.plan as string) || 'pay_per_use';
  const planInfo = PLAN_INFO[planKey] || PLAN_INFO['pay_per_use'];

  const max = Math.max(1, ...trend.map(t => t.value));
  const CHART_H = 168;

  return (
    <AgentShell activeKey="WebAgentRevenue">
      <View style={s.headerRow}>
        <H1>Activity & Plan</H1>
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

      {loading && completed.length === 0 ? (
        <View style={{ padding: 60, alignItems: 'center' }}><ActivityIndicator color={A.primary} /></View>
      ) : (
        <>
          <View style={s.kpiRow}>
            <KpiCard label="GROUPS COMPLETED" value={String(completed.length)} />
            <KpiCard label="LAST 6 MONTHS" value={String((allCompleted || []).length)} />
          </View>

          <Card style={{ marginBottom: 24 }}>
            <H3 style={{ marginBottom: 20 }}>Completed groups, last 6 months</H3>
            <View style={s.chartFrame}>
              {trend.map((t, i) => {
                const h = Math.max(4, Math.round((t.value / max) * CHART_H));
                return (
                  <View key={`${t.month}-${i}`} style={{ flex: 1, alignItems: 'center' }}>
                    <View style={{ flex: 1, justifyContent: 'flex-end', width: '70%' }}>
                      <View style={{ width: '100%', height: h, backgroundColor: '#3b82f6', borderRadius: 4 }} />
                    </View>
                    <Text style={{ fontSize: 12, color: A.ink3, marginTop: 6 }}>{t.month}</Text>
                    <Text style={{ fontSize: 10, color: A.ink4 }}>{t.value}</Text>
                  </View>
                );
              })}
            </View>
          </Card>

          <Card style={{ marginBottom: 24 }}>
            <H3 style={{ marginBottom: 16 }}>Recently completed</H3>
            {completed.length === 0 ? (
              <View style={{ padding: 24, alignItems: 'center', gap: 8 }}>
                <Feather name="users" size={26} color={A.ink4} />
                <Small style={{ textAlign: 'center' }}>No completed groups in this period yet.</Small>
              </View>
            ) : completed.map((p, i) => (
              <View key={p.id} style={[s.txRow, i < completed.length - 1 && { borderBottomWidth: 1, borderBottomColor: A.line }]}>
                <View style={{ width: 32, height: 32, borderRadius: 999, backgroundColor: 'rgba(34,197,94,0.12)', alignItems: 'center', justifyContent: 'center' }}>
                  <Feather name="check-circle" size={16} color={A.success} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: A.ink }}>{p.groupName || 'Group'}</Text>
                  <Small style={{ marginTop: 2 }}>
                    {shortDate(p.completedAt)}{p.listingTitle ? ` · ${p.listingTitle}` : ''}{p.listingCity ? ` · ${p.listingCity}` : ''}
                  </Small>
                </View>
              </View>
            ))}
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
                {' · No placement or per-match fees'}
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

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 },
  tabs: { flexDirection: 'row', gap: 4, padding: 4, backgroundColor: A.bg, borderRadius: R.md, borderWidth: 1, borderColor: A.line, alignSelf: 'flex-start', marginBottom: 24 },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: R.sm },
  tabActive: { backgroundColor: A.primaryLight },
  kpiRow: { flexDirection: 'row', gap: 16, marginBottom: 24 },
  chartFrame: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 220, backgroundColor: A.bg2, borderRadius: R.md, padding: 16 },
  txRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 16 },
});
