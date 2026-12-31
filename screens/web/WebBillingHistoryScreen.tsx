import { WAVE2_D3 } from '../../theme/wave2D3';
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { H, R, HostShell, Card } from './host/_shell';
import { WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getSubscription } from '../../services/subscriptionService';
import { getRecentTransactions, formatCents, type Transaction } from '../../services/revenueService';
import { openBillingPortal } from '../../services/billingPortalService';
import { HOST_PLANS } from '../../utils/hostPricing';
import { RENTER_PLAN_LIMITS, isRenterBillingOff } from '../../constants/renterPlanLimits';

import { palette } from '../../constants/tokens';
function formatPortalError(e: any): string {
  const msg = String(e?.message || '');
  if (/approved rhome domain/i.test(msg)) {
    return 'Stripe billing portal is available on rhomeapp.io (preview domains are not yet enabled in the billing edge function).';
  }
  return msg || 'Could not open Stripe portal';
}

const GREEN = '#166534';
const BLUE = '#C62F28';
const AMBER_PI = '#7A4B00';

function describeTx(t: Transaction): string {
  if (t.description) return t.description;
  if (t.type === 'subscription_payment') return 'Subscription payment';
  if (t.type === 'boost_purchase') return 'Listing boost';
  if (t.type === 'booking_confirmed') return 'Booking revenue';
  return t.type.replace(/_/g, ' ');
}

function fmtDate(v: any) {
  if (!v) return null;
  const d = new Date(v);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function monthlyPriceFor(plan: string): number | null {
  const key = plan.toLowerCase();
  const renter = (RENTER_PLAN_LIMITS as any)[key];
  if (renter?.price) {
    // Renter billing history still shows nothing charged while beta is on or payments are off.
    if ((key === 'plus' || key === 'elite') && isRenterBillingOff()) return 0;
    const m = String(renter.price).match(/\$([\d.]+)/);
    if (m) return parseFloat(m[1]);
  }
  const host = (HOST_PLANS as any)[key];
  if (host && typeof host.price === 'number') return host.price;
  return null;
}

function planPrice(plan?: string, cycle?: string): string | null {
  if (!plan) return null;
  const base = monthlyPriceFor(plan);
  if (base == null) return null;
  if (base === 0) return 'Free';
  const cyc = (cycle || '').toLowerCase();
  if (cyc === 'annual' || cyc === 'yearly') return `$${(base * 12 * 0.8).toFixed(2)}/yr`;
  if (cyc === '3month') return `$${(base * 3 * 0.9).toFixed(2)}/3 mo`;
  return `$${base.toFixed(2)}/month`;
}

export default function WebBillingHistoryScreen() {
  const navigation = useNavigation<any>();
  const { user, activeMode } = useAuth();
  const back = () => { try { if (navigation.canGoBack?.()) navigation.goBack(); else navigation.navigate((isHost ? 'WebHostDashboard' : 'WebSettings') as any); } catch { /* no-op */ } };
  const isHost = activeMode === 'host'
    || (activeMode !== 'renter' && (
      user?.role === 'host'
      || (user as any)?.role === 'agent'
      || (user as any)?.role === 'company'
      || !!(user as any)?.hostType
    ));
  const isRenter = !isHost;

  const [sub, setSub] = useState<any>(null);
  const [txs, setTxs] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [portalError, setPortalError] = useState<string | null>(null);
  const [portalLoading, setPortalLoading] = useState(false);

  const openStripePortal = useCallback(async () => {
    if (portalLoading) return;
    setPortalError(null);
    setPortalLoading(true);
    try {
      await openBillingPortal();
    } catch (e: any) {
      const msg = formatPortalError(e);
      setPortalError(msg);
      notify(msg);
    } finally {
      setPortalLoading(false);
    }
  }, [portalLoading]);

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const [s, t] = await Promise.all([
        getSubscription(user.id),
        getRecentTransactions(user.id, 20).catch(() => [] as Transaction[]),
      ]);
      setSub(s);
      setTxs(t);
    } catch (e: any) {
      notify(e?.message || 'Could not load subscription');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const hostPlanKey = (user as any)?.hostSubscription?.plan || (user as any)?.host_plan || 'none';
  const hostBillingCycle = (user as any)?.hostSubscription?.billingCycle || 'monthly';
  const hostPlanLabel = (HOST_PLANS as any)[hostPlanKey]?.label;
  const renterPlanKey = sub?.plan || 'free';
  const isRenterFree = String(renterPlanKey).toLowerCase() === 'free' || String(renterPlanKey).toLowerCase() === 'basic' || String(renterPlanKey).toLowerCase() === 'none';
  const renterPlanLabel = isRenterFree ? 'Free' : String(renterPlanKey).replace(/^./, (c: string) => c.toUpperCase());

  const planKey = isHost ? hostPlanKey : renterPlanKey;
  const planName = isHost
    ? (hostPlanLabel || (hostPlanKey === 'none' || hostPlanKey === 'free' ? 'Host Free' : hostPlanLabel))
    : renterPlanLabel;
  const price = isHost ? planPrice(hostPlanKey, hostBillingCycle) : planPrice(sub?.plan, sub?.billing_cycle);
  const next = isHost ? fmtDate((user as any)?.hostSubscription?.expiresAt) : fmtDate(sub?.current_period_end);
  const cancelled = isHost
    ? ((user as any)?.hostSubscription?.status === 'cancelling' || (user as any)?.hostSubscription?.status === 'cancelled')
    : sub?.cancel_at_period_end;
  const isFreePlan = String(planKey).toLowerCase() === 'free' || String(planKey).toLowerCase() === 'basic' || String(planKey).toLowerCase() === 'none';

  const body = (
    <View style={s.layout}>
      <Pressable onPress={back}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 16 }}>
          <Feather name="arrow-left" size={14} color={H.ink2} />
          <Text style={s.back}>Back</Text>
        </View>
      </Pressable>
      <Text style={s.pageTitle}>Billing</Text>

      {portalError ? (
        <View
          accessibilityRole="alert"
          testID="billing-portal-error"
          style={{ marginBottom: 16, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2', flexDirection: 'row', alignItems: 'center', gap: 10 }}
        >
          <Feather name="alert-circle" size={16} color="#B91C1C" />
          <Text style={{ flex: 1, color: '#B91C1C', fontSize: 14 }}>{portalError}</Text>
        </View>
      ) : null}

      {loading ? (
        <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={H.primary} /></View>
      ) : (
        <>
          <Section title="CURRENT PLAN">
            <Card style={{ padding: 20 }}>
              <View style={s.planTop}>
                <View>
                  <Text style={s.planName}>{planName}</Text>
                  {price ? <Text style={s.planCycle}>{price}</Text> : null}
                  {next ? <Text style={s.planNext}>{cancelled ? 'Ends' : 'Next billing'}: {next}</Text> : null}
                </View>
                <Feather name="credit-card" size={22} color={H.primary} />
              </View>
              {/* CTO-69: free renters have no plan to upgrade or compare (renter paid plans are off). */}
              {!(!isHost && isFreePlan) ? (
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                <Pressable
                  onPress={() => {
                    if (isFreePlan) {
                      try { navigation.navigate((isHost ? 'WebHostPricing' : 'WebPlans') as any); } catch { /* no-op */ }
                    } else {
                      openStripePortal();
                    }
                  }}
                  disabled={!isFreePlan && portalLoading}
                  style={[s.planBtn, { backgroundColor: H.primary, borderColor: H.primary }, !isFreePlan && portalLoading && { opacity: 0.7 }]}
                >
                  {!isFreePlan && portalLoading ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <ActivityIndicator size="small" color="#111111" />
                      <Text style={[s.planBtnText, { color: '#111111' }]}>Opening…</Text>
                    </View>
                  ) : (
                    <Text style={[s.planBtnText, { color: '#111111' }]}>{isFreePlan ? 'Upgrade' : 'Manage plan'}</Text>
                  )}
                </Pressable>
                <Pressable
                  onPress={() => { try { navigation.navigate((isHost ? 'WebHostPricing' : 'WebPlans') as any); } catch { /* no-op */ } }}
                  style={[s.planBtn, { borderColor: 'rgba(255,90,74,0.3)' }]}
                >
                  <Text style={[s.planBtnText, { color: BLUE }]}>Compare plans</Text>
                </Pressable>
              </View>
              ) : null}
            </Card>
          </Section>

          <Section title="PAYMENT HISTORY">
            {txs.length === 0 ? (
              <Card style={{ padding: 24, alignItems: 'center' }}>
                <Feather name="file-text" size={28} color={H.ink3} />
                <Text style={{ marginTop: 12, fontWeight: '700', color: H.ink, fontSize: 14 }}>No invoices yet</Text>
                <Text style={{ marginTop: 4, color: H.ink2, fontSize: 14, textAlign: 'center' }}>
                  Receipts for upgrades, boosts, and other charges will appear here.
                </Text>
                <Pressable
                  onPress={openStripePortal}
                  disabled={portalLoading}
                  style={{ marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 6, opacity: portalLoading ? 0.7 : 1 }}
                  testID="open-stripe-portal-empty"
                >
                  {portalLoading ? <ActivityIndicator size="small" color={BLUE} /> : null}
                  <Text style={{ color: BLUE, fontSize: 14, fontWeight: '700' }}>{portalLoading ? 'Opening Stripe portal…' : 'Open Stripe portal'}</Text>
                </Pressable>
              </Card>
            ) : (
              <Card style={{ padding: 8 }}>
                {txs.map((t, idx) => {
                  const isRevenue = t.type === 'booking_confirmed';
                  const sign = isRevenue ? '+' : '-';
                  return (
                    <View
                      key={t.id}
                      style={[s.txRow, idx !== txs.length - 1 && { borderBottomWidth: 1, borderBottomColor: H.line }]}
                    >
                      <View style={[s.txDot, { backgroundColor: isRevenue ? GREEN : AMBER_PI }]} />
                      <View style={{ flex: 1 }}>
                        <Text style={s.txLabel} numberOfLines={1}>{describeTx(t)}</Text>
                        <Text style={s.txDate}>{fmtDate(t.createdAt) || ''}</Text>
                      </View>
                      <Text style={[s.txAmount, { color: isRevenue ? GREEN : H.ink }]}>
                        {sign}{formatCents(Math.abs(t.amountCents))}
                      </Text>
                    </View>
                  );
                })}
                <Pressable
                  onPress={openStripePortal}
                  disabled={portalLoading}
                  style={{ paddingVertical: 12, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, opacity: portalLoading ? 0.7 : 1 }}
                  testID="open-stripe-portal-history"
                >
                  {portalLoading ? <ActivityIndicator size="small" color={BLUE} /> : null}
                  <Text style={{ color: BLUE, fontSize: 14, fontWeight: '700' }}>{portalLoading ? 'Opening Stripe portal…' : 'Open Stripe portal'}</Text>
                </Pressable>
              </Card>
            )}
          </Section>
        </>
      )}
    </View>
  );

  if (isRenter) return <WebPage bg={WAVE2_D3.canvas}>{body}</WebPage>;
  return <HostShell bg={WAVE2_D3.canvas} activeKey="WebBillingHistory" noPadding>{body}</HostShell>;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 24 }}>
      <Text style={s.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  layout: { maxWidth: 580, width: '100%', alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 32 },
  back: { color: H.ink2, fontSize: 14 },
  pageTitle: { fontSize: 20, fontWeight: '800', color: H.ink, marginBottom: 20, textAlign: 'center' },
  sectionTitle: { fontSize: 14, fontWeight: '800', color: H.ink, marginBottom: 10, letterSpacing: 0.5 },

  planTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  planName: { fontSize: 20, fontWeight: '800', color: H.ink },
  planCycle: { fontSize: 14, color: H.ink2, marginTop: 2 },
  planNext: { fontSize: 14, color: H.ink3, marginTop: 4 },
  planBtn: { minHeight: 44, flex: 1, paddingVertical: 10, borderRadius: 10, borderWidth: 1.5, borderColor: H.primary, alignItems: 'center', justifyContent: 'center' },
  planBtnText: { fontSize: 14, fontWeight: '700' },

  txRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 8 },
  txDot: { width: 10, height: 10, borderRadius: 5 },
  txLabel: { fontSize: 14, fontWeight: '700', color: H.ink },
  txDate: { fontSize: 14, color: H.ink3, marginTop: 1 },
  txAmount: { fontSize: 14, fontWeight: '800' },
});
