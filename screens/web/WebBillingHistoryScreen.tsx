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
import { supabase } from '../../lib/supabase';

async function openStripePortal() {
  try {
    const returnUrl = typeof window !== 'undefined' ? window.location.href : 'https://rhomeapp.io/settings';
    const { data, error } = await supabase.functions.invoke('create-billing-portal-session', {
      body: { returnUrl },
    });
    if (error) throw error;
    const url = (data as any)?.url;
    if (!url) throw new Error('No portal URL returned');
    if (typeof window !== 'undefined') window.location.href = url;
  } catch (e: any) {
    notify(e?.message || 'Could not open Stripe portal');
  }
}

const GREEN = '#3ECF8E';
const BLUE = '#3B82F6';
const PURPLE = '#6C5CE7';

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

function planPrice(plan?: string, cycle?: string): string | null {
  if (!plan) return null;
  const monthly: Record<string, number> = { free: 0, plus: 14.99, pro: 49, premium: 49, elite: 99 };
  const base = monthly[plan.toLowerCase()];
  if (base == null) return null;
  if (base === 0) return 'Free';
  const isAnnual = (cycle || '').toLowerCase() === 'annual' || (cycle || '').toLowerCase() === 'yearly';
  return isAnnual ? `$${(base * 10).toFixed(2)}/yr` : `$${base.toFixed(2)}/month`;
}

export default function WebBillingHistoryScreen() {
  const navigation = useNavigation<any>();
  const { user, activeMode } = useAuth();
  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };
  const isHost = activeMode === 'host'
    || user?.role === 'host'
    || (user as any)?.role === 'agent'
    || (user as any)?.role === 'company'
    || !!(user as any)?.hostType;
  const isRenter = !isHost;

  const [sub, setSub] = useState<any>(null);
  const [txs, setTxs] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);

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

  const planName = (sub?.plan || 'Free').replace(/^./, (c: string) => c.toUpperCase());
  const price = planPrice(sub?.plan, sub?.billing_cycle);
  const next = fmtDate(sub?.current_period_end);
  const cancelled = sub?.cancel_at_period_end;

  const body = (
    <View style={s.layout}>
      <Pressable onPress={back}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 16 }}>
          <Feather name="arrow-left" size={14} color={H.ink2} />
          <Text style={s.back}>Back</Text>
        </View>
      </Pressable>
      <Text style={s.pageTitle}>Billing</Text>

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
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                <Pressable
                  onPress={() => { try { navigation.navigate('WebPlans' as any); } catch { /* no-op */ } }}
                  style={[s.planBtn, { backgroundColor: H.primary, borderColor: H.primary }]}
                >
                  <Text style={[s.planBtnText, { color: '#fff' }]}>{(sub?.plan || 'free').toLowerCase() === 'free' ? 'Upgrade' : 'Manage plan'}</Text>
                </Pressable>
                <Pressable
                  onPress={() => { try { navigation.navigate('WebPlans' as any); } catch { /* no-op */ } }}
                  style={[s.planBtn, { borderColor: 'rgba(59,130,246,0.3)' }]}
                >
                  <Text style={[s.planBtnText, { color: BLUE }]}>Compare plans</Text>
                </Pressable>
              </View>
            </Card>
          </Section>

          <Section title="PAYMENT HISTORY">
            {txs.length === 0 ? (
              <Card style={{ padding: 24, alignItems: 'center' }}>
                <Feather name="file-text" size={28} color={H.ink3} />
                <Text style={{ marginTop: 12, fontWeight: '700', color: H.ink, fontSize: 14 }}>No invoices yet</Text>
                <Text style={{ marginTop: 4, color: H.ink2, fontSize: 13, textAlign: 'center' }}>
                  Receipts for upgrades, boosts, and other charges will appear here.
                </Text>
                <Pressable
                  onPress={openStripePortal}
                  style={{ marginTop: 14 }}
                >
                  <Text style={{ color: BLUE, fontSize: 13, fontWeight: '700' }}>Open Stripe portal</Text>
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
                      <View style={[s.txDot, { backgroundColor: isRevenue ? GREEN : PURPLE }]} />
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
                  style={{ paddingVertical: 12, alignItems: 'center' }}
                >
                  <Text style={{ color: BLUE, fontSize: 13, fontWeight: '700' }}>Open Stripe portal</Text>
                </Pressable>
              </Card>
            )}
          </Section>
        </>
      )}
    </View>
  );

  if (isRenter) return <WebPage>{body}</WebPage>;
  return <HostShell activeKey="WebBillingHistory" noPadding>{body}</HostShell>;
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
  planNext: { fontSize: 12, color: H.ink3, marginTop: 4 },
  planBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, borderWidth: 1.5, borderColor: H.primary, alignItems: 'center', justifyContent: 'center' },
  planBtnText: { fontSize: 13, fontWeight: '700' },

  txRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 8 },
  txDot: { width: 10, height: 10, borderRadius: 5 },
  txLabel: { fontSize: 14, fontWeight: '700', color: H.ink },
  txDate: { fontSize: 12, color: H.ink3, marginTop: 1 },
  txAmount: { fontSize: 14, fontWeight: '800' },
});
