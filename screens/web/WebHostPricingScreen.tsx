import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, H2, Sub, WebPage, Button } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getSubscription, BillingCycle } from '../../services/subscriptionService';

type HostPlan = {
  id: 'free' | 'starter' | 'pro' | 'business';
  name: string;
  monthly: number;
  popular?: boolean;
  tagline: string;
  features: string[];
};

const PLANS: HostPlan[] = [
  {
    id: 'free',
    name: 'Free',
    monthly: 0,
    tagline: 'Post your first listing',
    features: ['1 active listing', 'Basic inquiry management', 'Standard search placement'],
  },
  {
    id: 'starter',
    name: 'Starter',
    monthly: 19.99,
    tagline: 'For individual landlords',
    features: ['Up to 5 listings', 'Proactive outreach (3 groups/day)', 'Priority placement', 'Verified badge', '1 free 12h boost / month'],
  },
  {
    id: 'pro',
    name: 'Pro',
    monthly: 49.99,
    popular: true,
    tagline: 'For active hosts',
    features: ['Unlimited listings', 'Outreach (5 groups/day)', 'Top placement', 'Basic analytics', '3 simultaneous boosts'],
  },
  {
    id: 'business',
    name: 'Business',
    monthly: 99.99,
    tagline: 'For property managers',
    features: ['Unlimited listings', 'Outreach (10 groups/day)', 'Featured listing badge', 'Advanced analytics', '2 free 24h boosts/month', '10 simultaneous boosts', 'Company branding', 'Dedicated support'],
  },
];

function priceFor(plan: HostPlan, cycle: BillingCycle) {
  if (plan.monthly === 0) return { display: '$0', sub: 'forever' };
  if (cycle === 'annual') return { display: `$${Math.round(plan.monthly * 12 * 0.8)}`, sub: '/yr · save 20%' };
  if (cycle === '3month') return { display: `$${Math.round(plan.monthly * 3 * 0.9)}`, sub: '/3 mo · save 10%' };
  return { display: `$${plan.monthly}`, sub: '/mo' };
}

export default function WebHostPricingScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [selected, setSelected] = useState<HostPlan['id']>('pro');
  const [currentPlan, setCurrentPlan] = useState<string>('free');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    try {
      const sub = await getSubscription(user.id);
      const plan = (sub?.plan as HostPlan['id']) || 'free';
      if (['free', 'starter', 'pro', 'business'].includes(plan)) {
        setCurrentPlan(plan);
        if (plan !== 'free') setSelected(plan as HostPlan['id']);
      }
      if (sub?.billing_cycle) setCycle(sub.billing_cycle as BillingCycle);
    } finally { setLoading(false); }
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const onContinue = () => {
    if (!user) { notify('Please log in'); return; }
    if (selected === currentPlan && cycle === 'monthly') { notify("You're already on this plan."); return; }
    if (selected === 'free') { notify('To downgrade, go to Subscription settings.'); return; }
    try { navigation.navigate('WebPayment' as any, { plan: selected, billingCycle: cycle, isHost: true }); }
    catch (e: any) { notify(e?.message || 'Could not open checkout'); }
  };

  const cycleTabs: { id: BillingCycle; label: string }[] = useMemo(() => ([
    { id: 'monthly', label: 'Monthly' },
    { id: '3month', label: '3 months · save 10%' },
    { id: 'annual', label: 'Yearly · save 20%' },
  ]), []);

  return (
    <WebPage bg={C.bg}>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 1080, width: '100%', alignSelf: 'center' }}>
        <View style={{ alignItems: 'center', marginBottom: 24 }}>
          <H2>Host plans</H2>
          <Sub style={{ marginTop: 4 }}>Pick a plan that fits your portfolio · cancel anytime</Sub>
          {currentPlan !== 'free' ? (
            <Text style={{ marginTop: 8, fontSize: 13, color: C.success, fontWeight: '700' }}>
              Current: {currentPlan.toUpperCase()}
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
          <View style={{ paddingVertical: 64, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : (
          <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap', justifyContent: 'center' }}>
            {PLANS.map((p) => {
              const isSelected = selected === p.id;
              const isCurrent = currentPlan === p.id;
              const pr = priceFor(p, cycle);
              return (
                <Pressable key={p.id} onPress={() => setSelected(p.id)} style={[s.plan, isSelected && s.planActive]}>
                  {p.popular ? <View style={s.popular}><Text style={{ fontSize: 11, fontWeight: '800', color: '#fff' }}>MOST POPULAR</Text></View> : null}
                  {isCurrent ? <View style={[s.popular, { right: 24, left: undefined as any, backgroundColor: C.success }]}><Text style={{ fontSize: 11, fontWeight: '800', color: '#fff' }}>CURRENT</Text></View> : null}
                  <Text style={{ fontSize: 18, fontWeight: '800', color: C.ink }}>{p.name}</Text>
                  <Sub style={{ marginTop: 2 }}>{p.tagline}</Sub>
                  <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginTop: 12, marginBottom: 16 }}>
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
          <Button label={selected === currentPlan ? 'Manage subscription' : 'Continue to checkout'}
            onPress={selected === currentPlan
              ? () => { try { navigation.navigate('WebHostSubscription' as any); } catch {} }
              : onContinue}
          />
          <Text style={{ fontSize: 12, color: C.ink3, marginTop: 12 }}>Secure payment via Stripe · Cancel anytime in Settings</Text>
        </View>
      </ScrollView>
    </WebPage>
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
