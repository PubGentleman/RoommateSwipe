import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, H2, Sub, WebPage, Button } from './_shell';
import { HostShell } from './host/_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getSubscription, updateSubscription, BillingCycle } from '../../services/subscriptionService';

type Plan = {
  id: 'free' | 'plus' | 'elite';
  name: string;
  monthly: number;
  popular?: boolean;
  features: string[];
};

const PLANS: Plan[] = [
  {
    id: 'free',
    name: 'Free',
    monthly: 0,
    features: ['10 swipes per day', '1 active group', '5 Pi AI messages/day', 'Basic matching', 'Apartment preferences'],
  },
  {
    id: 'plus',
    name: 'Plus',
    monthly: 14.99,
    popular: true,
    features: ['Unlimited swipes', 'Advanced filters', 'See who liked you', 'Verified badge', 'Match compatibility breakdown', 'Up to 3 active groups', '50 Pi AI messages/day', 'AI group & apartment suggestions'],
  },
  {
    id: 'elite',
    name: 'Elite',
    monthly: 29.99,
    features: ['Everything in Plus', 'Profile boost', 'Priority in search', 'Read receipts', 'Unlimited groups', '200 Pi AI messages/day', 'Dedicated support'],
  },
];

function priceFor(plan: Plan, cycle: BillingCycle) {
  if (plan.monthly === 0) return { display: '$0', sub: 'forever' };
  if (cycle === 'annual') {
    const yr = Math.round(plan.monthly * 12 * 0.8);
    return { display: `$${yr}`, sub: '/yr · save 20%' };
  }
  if (cycle === '3month') {
    const q = Math.round(plan.monthly * 3 * 0.9);
    return { display: `$${q}`, sub: '/3 mo · save 10%' };
  }
  return { display: `$${plan.monthly}`, sub: '/mo' };
}

export default function WebPlansScreen() {
  const navigation = useNavigation<any>();
  const { user, activeMode } = useAuth();
  const isHost = activeMode === 'host'
    || user?.role === 'host'
    || (user as any)?.role === 'agent'
    || (user as any)?.role === 'company'
    || !!(user as any)?.hostType;
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [selected, setSelected] = useState<Plan['id']>('plus');
  const [currentPlan, setCurrentPlan] = useState<string>('free');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    setLoading(true);
    try {
      const withTimeout = <T,>(p: Promise<T>, ms = 10000): Promise<T> =>
        Promise.race([
          p,
          new Promise<T>((_, reject) => setTimeout(() => reject(new Error('Request timed out')), ms)),
        ]);
      const sub = await withTimeout(getSubscription(user.id)).catch((e) => {
        console.warn('[WebPlans] subscription', e); return null as any;
      });
      const plan = (sub?.plan as Plan['id']) || 'free';
      setCurrentPlan(plan);
      if (plan !== 'free') setSelected(plan);
      if (sub?.billing_cycle) setCycle(sub.billing_cycle as BillingCycle);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const onContinue = async () => {
    if (!user) { notify('Please log in to continue'); return; }
    if (selected === currentPlan && cycle === 'monthly') {
      notify('You\'re already on this plan.');
      return;
    }
    if (selected === 'free') {
      notify('Switching to Free is handled in Settings → Subscription');
      return;
    }
    setSubmitting(true);
    try {
      navigation.navigate('WebPayment' as any, { plan: selected, billingCycle: cycle });
    } catch (e: any) {
      notify(e?.message || 'Could not open checkout. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const cycleTabs: { id: BillingCycle; label: string }[] = useMemo(() => ([
    { id: 'monthly', label: 'Monthly' },
    { id: '3month', label: '3 months · save 10%' },
    { id: 'annual', label: 'Yearly · save 20%' },
  ]), []);

  const Shell: any = isHost ? HostShell : WebPage;
  const shellProps: any = isHost ? { activeKey: 'WebPlans', noPadding: true } : { bg: C.bg };

  return (
    <Shell {...shellProps}>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 1080, width: '100%', alignSelf: 'center' }}>
        <View style={{ alignItems: 'center', marginBottom: 24 }}>
          <H2>Choose your plan</H2>
          <Sub>Cancel anytime · 7-day free trial on paid plans</Sub>
          {currentPlan && currentPlan !== 'free' ? (
            <Text style={{ marginTop: 8, fontSize: 13, color: C.success, fontWeight: '700' }}>
              Current plan: {currentPlan.toUpperCase()}
            </Text>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 16, padding: 4, backgroundColor: C.bg2, borderRadius: 999, flexWrap: 'wrap' }}>
            {cycleTabs.map((b) => (
              <Pressable key={b.id} onPress={() => setCycle(b.id)} style={[s.toggle, cycle === b.id && s.toggleActive]}>
                <Text style={[s.toggleText, cycle === b.id && s.toggleTextActive]}>{b.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        {loading ? (
          <View style={{ paddingVertical: 64, alignItems: 'center' }}>
            <ActivityIndicator color={C.primary} />
          </View>
        ) : (
          <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap', justifyContent: 'center' }}>
            {PLANS.map((p) => {
              const isSelected = selected === p.id;
              const isCurrent = currentPlan === p.id;
              const pr = priceFor(p, cycle);
              return (
                <Pressable key={p.id} onPress={() => setSelected(p.id)} style={[s.plan, isSelected && s.planActive]}>
                  {p.popular ? <View style={s.popular}><Text style={{ fontSize: 11, fontWeight: '800', color: '#fff' }}>MOST POPULAR</Text></View> : null}
                  {isCurrent ? <View style={[s.popular, { right: 24, left: undefined, backgroundColor: C.success }]}><Text style={{ fontSize: 11, fontWeight: '800', color: '#fff' }}>CURRENT</Text></View> : null}
                  <Text style={{ fontSize: 18, fontWeight: '800', color: C.ink }}>{p.name}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginTop: 8, marginBottom: 16 }}>
                    <Text style={{ fontSize: 36, fontWeight: '900', color: C.ink }}>{pr.display}</Text>
                    <Text style={{ fontSize: 13, color: C.ink3, marginBottom: 6, marginLeft: 4 }}>{pr.sub}</Text>
                  </View>
                  {p.features.map((f) => (
                    <View key={f} style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                      <Feather name="check" size={14} color={C.success} style={{ marginTop: 3 }} />
                      <Text style={{ fontSize: 13, color: C.ink2, flex: 1 }}>{f}</Text>
                    </View>
                  ))}
                  <Button
                    label={isCurrent ? 'Current' : isSelected ? 'Selected' : 'Choose'}
                    variant={isSelected ? 'primary' : 'outline'}
                    onPress={() => setSelected(p.id)}
                    full
                    style={{ marginTop: 16 }}
                  />
                </Pressable>
              );
            })}
          </View>
        )}

        <View style={{ alignItems: 'center', marginTop: 32 }}>
          <Button label={submitting ? 'Loading…' : selected === currentPlan ? 'Already on this plan' : 'Continue to checkout'} onPress={onContinue} />
          <Text style={{ fontSize: 12, color: C.ink3, marginTop: 12 }}>Secure payment via Stripe · Cancel anytime in Settings</Text>
        </View>
      </ScrollView>
    </Shell>
  );
}

const s = StyleSheet.create({
  toggle: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  toggleActive: { backgroundColor: C.bg },
  toggleText: { fontSize: 13, fontWeight: '600', color: C.ink3 },
  toggleTextActive: { color: C.ink },
  plan: { width: 280, padding: 24, borderRadius: R.lg, backgroundColor: C.bg, borderWidth: 2, borderColor: C.lineLight, position: 'relative' as any },
  planActive: { borderColor: C.primary },
  popular: { position: 'absolute' as any, top: -10, left: 24, backgroundColor: C.primary, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
});
