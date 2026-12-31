import { audienceForHostType, BoostSuperExplainers, BoostSuperPlanLines, isBoostOrSuperFeature } from '../../components/boost/BoostSuperPlanInfo';
import { B3 } from './marketing/_batch3';
import { resolveAccountPlan, resolvePlanId } from '../../supabase/functions/_shared/pricing.ts';
import { BetaPlanNotice } from '../../components/superMessage/SuperMessagePlanChart';
import { BETA_MODE } from '../../constants/betaConfig';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, View, Text, ScrollView, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { H2, Sub, WebPage, Button } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { isHostSide, resolveAppRole } from '../../utils/roleAccess';
import WebPricingScreen from './marketing/WebPricingScreen';
import { PublicBatch3Shell } from './marketing/_publicBatch3Shell';
import { SuperMessagePlanChart } from '../../components/superMessage/SuperMessagePlanChart';
import { useMonetizationFlags } from '../../hooks/useMonetizationFlags';
import { useEntitlements } from '../../hooks/useEntitlements';
import { getSubscription, BillingCycle } from '../../services/subscriptionService';
import {
  HostType,
  HostPlanTier,
  HOST_TYPE_LABELS,
  HOST_DISPLAY_BY_TYPE,
  PLAN_ORDER,
  getHostPlans,
  openEnterpriseSalesContact,
} from '../../constants/hostPlansByType';

function priceFor(plan: HostPlanTier, cycle: BillingCycle) {
  if (plan.isContactSales) return { display: 'Custom', sub: '' };
  if (plan.monthlyPrice === 0) return { display: '$0', sub: 'forever' };
  if (cycle === 'annual') {
    const savePct = plan.annualPrice > 0
      ? Math.round(((plan.monthlyPrice * 12 - plan.annualPrice) / (plan.monthlyPrice * 12)) * 100)
      : 0;
    return { display: `${plan.annualPrice.toFixed(0)}`, sub: savePct > 0 ? `/yr · save ${savePct}%` : '/yr' };
  }
  if (cycle === '3month') {
    const savePct = plan.threeMonthPrice > 0
      ? Math.round(((plan.monthlyPrice * 3 - plan.threeMonthPrice) / (plan.monthlyPrice * 3)) * 100)
      : 0;
    return { display: `${plan.threeMonthPrice.toFixed(0)}`, sub: savePct > 0 ? `/3 mo · save ${savePct}%` : '/3 mo' };
  }
  return { display: `$${plan.monthlyPrice}`, sub: '/mo' };
}

function planOrder(id: string) {
  return PLAN_ORDER[id] ?? 0;
}

// Redesign Batch 3 (P03): every host, agent and company sees the redesigned pricing.
// The previous screen stays reachable from Manage subscription because it offers billing-cycle
// selection, enterprise Contact Sales, and (after beta) plan checkout.
export default function WebHostPricingScreen({ route }: { route?: { params?: { legacyManagement?: boolean } } }) {
  if (Platform.OS === 'web' && !route?.params?.legacyManagement) {
    return <HostPricingRedesign />;
  }
  return <HostPricingManagementScreen />;
}

function HostPricingRedesign() {
  const { user } = useAuth();
  const type = (user?.hostType as HostType) ?? 'individual';
  const accountType = type === 'agent' || type === 'company' ? type : 'host';
  const [currentPlanId, setCurrentPlanId] = useState<string | null | undefined>(undefined);
  const agentPlan = (user as any)?.agentPlan as string | undefined;

  useEffect(() => {
    let live = true;
    setCurrentPlanId(undefined);
    if (!user?.id) { setCurrentPlanId(null); return; }
    getSubscription(user.id)
      .then((sub) => {
        if (!live) return;
        if (accountType === 'agent') {
          const raw = agentPlan || (sub?.plan as string | undefined);
          if (!raw) { setCurrentPlanId('agent_free'); return; }
          const id = String(raw).startsWith('agent_') || raw === 'free' || raw === 'none' ? String(raw) : 'agent_' + raw;
          setCurrentPlanId(resolvePlanId(id, 'agent'));
        } else {
          setCurrentPlanId(resolveAccountPlan({
            role: 'host',
            hostType: accountType === 'company' ? 'company' : 'individual',
            subscriptionPlan: (sub?.plan as string | undefined) || undefined,
          }));
        }
      })
      .catch(() => { if (live) setCurrentPlanId(null); });
    return () => { live = false; };
  }, [user?.id, accountType, agentPlan]);

  if (currentPlanId === undefined) {
    return <PublicBatch3Shell active="WebPricing"><View style={{ padding: 64, alignItems: 'center' }}><ActivityIndicator color="#111111" /></View></PublicBatch3Shell>;
  }
  return <WebPricingScreen initialTab={!!user && isHostSide(resolveAppRole(user as any)) ? 'hosts' : 'renters'} hostContext={!!user && isHostSide(resolveAppRole(user as any)) ? { accountType, currentPlanId } : undefined} />;
}

export function SignedInWebPricingScreen() {
  const { user } = useAuth();
  if (user && isHostSide(resolveAppRole(user as any))) return <HostPricingRedesign />;
  return <WebPricingScreen initialTab="renters" />;
}

function HostPricingManagementScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const monFlags = useMonetizationFlags();
  const { subscriptionSource, renterTier } = useEntitlements();
  const hostType = (user?.hostType as HostType) ?? 'individual';
  const plans = useMemo(() => getHostPlans(hostType), [hostType]);
  const display = HOST_DISPLAY_BY_TYPE[hostType] ?? HOST_DISPLAY_BY_TYPE.individual;

  const defaultSelected = plans.find(p => p.recommended)?.id ?? plans[1]?.id ?? plans[0]?.id ?? 'pro';
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [selected, setSelected] = useState<string>(defaultSelected);
  const [currentPlan, setCurrentPlan] = useState<string>('free');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    try {
      const sub = await getSubscription(user.id);
      const plan = (sub?.plan as string) || 'free';
      if (plans.some(p => p.id === plan)) {
        setCurrentPlan(plan);
        if (plan !== 'free') setSelected(plan);
      } else {
        setCurrentPlan('free');
      }
      if (sub?.billing_cycle) setCycle(sub.billing_cycle as BillingCycle);
    } finally { setLoading(false); }
  }, [user?.id, plans]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!plans.some(p => p.id === selected)) setSelected(defaultSelected);
  }, [hostType]);

  const onContinue = (plan: HostPlanTier) => {
    if (!user) { notify('Please log in'); return; }
    if (plan.isContactSales) { openEnterpriseSalesContact(); return; }
    if (plan.id === currentPlan) {
      try { navigation.navigate('WebHostSubscription' as any); } catch {}
      return;
    }
    if (BETA_MODE && plan.id !== 'free') return;
    if (plan.id === 'free' && currentPlan !== 'free') {
      notify('To downgrade, manage your subscription in Settings.');
      try { navigation.navigate('WebHostSubscription' as any); } catch {}
      return;
    }
    try {
      navigation.navigate('WebPayment' as any, { plan: plan.id, billingCycle: cycle, isHost: true });
    } catch (e: any) { notify(e?.message || 'Could not open checkout'); }
  };

  const ctaLabel = (plan: HostPlanTier) => {
    if (plan.isContactSales) return 'Contact Sales';
    if (plan.id === currentPlan) return 'Manage';
    if (plan.id === 'free') return 'Downgrade';
    return planOrder(plan.id) > planOrder(currentPlan)
      ? `Upgrade · ${cycle === 'annual' ? 'Yearly' : cycle === '3month' ? '3 mo' : 'Monthly'}`
      : `Switch to ${plan.name}`;
  };

  const cycleTabs: { id: BillingCycle; label: string }[] = useMemo(() => {
    const sample = plans.find((p) => !p.isContactSales && p.monthlyPrice > 0);
    const save3 = sample && sample.threeMonthPrice > 0
      ? Math.round(((sample.monthlyPrice * 3 - sample.threeMonthPrice) / (sample.monthlyPrice * 3)) * 100)
      : 0;
    const saveYr = sample && sample.annualPrice > 0
      ? Math.round(((sample.monthlyPrice * 12 - sample.annualPrice) / (sample.monthlyPrice * 12)) * 100)
      : 0;
    return [
      { id: 'monthly', label: 'Monthly' },
      { id: '3month', label: save3 > 0 ? `3 months · save ${save3}%` : '3 months' },
      { id: 'annual', label: saveYr > 0 ? `Yearly · save ${saveYr}%` : 'Yearly' },
    ];
  }, [plans]);

  const showRenterBundleBanner = subscriptionSource === 'renter' && renterTier !== 'free';

  return (
    <WebPage bg={B3.canvas}>
      <ScrollView style={{ flex: 1, backgroundColor: B3.canvas }} contentContainerStyle={{ padding: 24, maxWidth: 1080, width: '100%', alignSelf: 'center' }}>
        <View style={{ alignItems: 'center', marginBottom: 24 }}>
          <H2 style={{ color: B3.ink }}>Host plans</H2>
          <Sub style={{ marginTop: 4, fontSize: 14, color: B3.ink2 }}>Plans for {HOST_TYPE_LABELS[hostType] ?? 'Hosts'} · cancel anytime</Sub>
          {currentPlan !== 'free' ? (
            <Text style={{ marginTop: 8, fontSize: 14, color: B3.ink, fontWeight: '700' }}>
              Current: {currentPlan.toUpperCase().replace(/_/g, ' ')}
            </Text>
          ) : null}

          <View style={{ flexDirection: 'row', gap: 6, marginTop: 16, padding: 4, backgroundColor: B3.segBg, borderRadius: 16, flexWrap: 'wrap', justifyContent: 'center' }}>
            {cycleTabs.map((b) => (
              <Pressable key={b.id} onPress={() => setCycle(b.id)} style={[s.toggle, cycle === b.id && s.toggleActive]}>
                <Text style={[s.toggleText, cycle === b.id && s.toggleTextActive]}>{b.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        {showRenterBundleBanner ? (
          <View style={s.bundleBanner}>
            <Feather name="info" size={16} color={B3.link} />
            <Text style={s.bundleBannerText}>
              Your Renter {renterTier === 'elite' ? 'Elite' : 'Plus'} subscription will be cancelled automatically when your host plan activates. All renter features are included in every host plan.
            </Text>
          </View>
        ) : null}

        {loading ? (
          <View style={{ paddingVertical: 64, alignItems: 'center' }}><ActivityIndicator color={B3.coral} /></View>
        ) : (
          <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap', justifyContent: 'center' }}>
            <BoostSuperExplainers listing style={{ marginVertical: 0 }} />
            {plans.map((p) => {
              const isSelected = selected === p.id;
              const isCurrent = currentPlan === p.id;
              const pr = priceFor(p, cycle);
              const meta = display.find(d => d.id === p.id);
              const includedCount = p.features.filter(f => f.included).length;
              return (
                <Pressable key={p.id} onPress={() => setSelected(p.id)} style={[s.plan, isSelected && s.planActive, p.recommended && !isSelected && s.planRec]}>
                  {meta?.isPopular || p.recommended ? (
                    <View style={s.popular}><Text style={s.popularText}>MOST POPULAR</Text></View>
                  ) : null}
                  {isCurrent ? (
                    <View style={[s.popular, { right: 24, left: 'auto', backgroundColor: B3.tint }]}>
                      <Text style={s.popularText}>CURRENT</Text>
                    </View>
                  ) : null}

                  {meta ? (
                    <View style={[s.badge, { backgroundColor: B3.canvas, borderColor: B3.line }]}>
                      <Feather name={meta.icon as any} size={14} color={B3.link} />
                      <Text style={[s.badgeText, { color: B3.ink }]}>{meta.badge}</Text>
                    </View>
                  ) : null}

                  <Text style={s.planName}>{p.name}</Text>
                  <Sub style={{ marginTop: 2, fontSize: 14, color: B3.ink2 }}>{meta?.subtitle || p.monthlyNote}</Sub>

                  <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginTop: 12, marginBottom: 6 }}>
                    <Text style={s.priceMain}>{pr.display}</Text>
                    <Text style={s.pricePer}>{pr.sub}</Text>
                  </View>
                  <Text style={s.priceNote}>{p.monthlyNote}</Text>

                  <View style={{ height: 1, backgroundColor: B3.line, marginVertical: 14 }} />

                  <Text style={s.featuresLabel}>{meta?.featuresLabel || "What's included"}</Text>
                  {p.features.filter((f) => !isBoostOrSuperFeature(f.label)).slice(0, 7).map((f) => (
                    <View key={f.label} style={{ flexDirection: 'row', gap: 8, marginBottom: 6 }}>
                      <Feather
                        name={f.included ? 'check' : 'x'}
                        size={14}
                        color={f.included ? B3.ink : B3.ink2}
                        style={{ marginTop: 3 }}
                      />
                      <Text style={[s.featureText, !f.included && { color: B3.ink2, textDecorationLine: 'line-through' }]}>{f.label}</Text>
                    </View>
                  ))}
                  {p.features.filter((f) => !isBoostOrSuperFeature(f.label)).length > 7 ? (
                    <Text style={s.moreFeatures}>+ {p.features.filter((f) => !isBoostOrSuperFeature(f.label)).length - 7} more</Text>
                  ) : null}

                  <BoostSuperPlanLines audience={audienceForHostType(hostType)} planId={p.id} style={{ marginTop: 12 }} />

                  {BETA_MODE && !p.isContactSales && p.id !== currentPlan && p.id !== 'free' ? (
                    <View style={{ marginTop: 16 }}><BetaPlanNotice /></View>
                  ) : (
                  <Button
                    label={ctaLabel(p)}
                    variant={isCurrent ? 'outline' : (p.recommended || isSelected) ? 'primary' : 'outline'}
                    onPress={() => onContinue(p)}
                    full
                    style={{ marginTop: 16 }}
                  />
                  )}
                  <Text style={s.featureCount}>{includedCount} features included</Text>
                </Pressable>
              );
            })}
          </View>
        )}

        <SuperMessagePlanChart audience="host" chargingEnabled={monFlags.superMessageChargingEnabled} />
        <View style={{ alignItems: 'center', marginTop: 32 }}>
          <Text style={{ fontSize: 14, color: B3.ink2 }}>Secure payment via Stripe · Cancel anytime in Settings</Text>
        </View>
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  toggle: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  toggleActive: { backgroundColor: B3.surface },
  toggleText: { fontSize: 14, fontWeight: '600', color: B3.ink2 },
  toggleTextActive: { color: B3.ink },
  bundleBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: B3.tint,
    borderWidth: 1,
    borderColor: B3.coral,
    borderRadius: 14,
    padding: 14,
    marginBottom: 20,
    maxWidth: 720,
    alignSelf: 'center',
    width: '100%',
  },
  bundleBannerText: { flex: 1, fontSize: 14, lineHeight: 18, color: B3.ink2 },
  plan: {
    width: 280,
    maxWidth: '100%',
    padding: 24,
    borderRadius: 16,
    backgroundColor: B3.surface,
    borderWidth: 2,
    borderColor: B3.line,
    position: 'relative' as any,
  },
  planActive: { borderColor: B3.coral },
  planRec: { borderColor: B3.coral },
  popular: {
    position: 'absolute' as any,
    top: -10,
    left: 24,
    backgroundColor: B3.coral,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  popularText: { fontSize: 14, fontWeight: '800', color: B3.ink },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    marginBottom: 10,
  },
  badgeText: { fontSize: 14, fontWeight: '800', letterSpacing: 0.4 },
  planName: { fontSize: 18, fontWeight: '800', color: B3.ink },
  priceMain: { fontSize: 36, fontWeight: '900', color: B3.ink },
  pricePer: { fontSize: 14, color: B3.ink2, marginBottom: 6, marginLeft: 4 },
  priceNote: { fontSize: 14, color: B3.ink2, marginTop: 2 },
  featuresLabel: { fontSize: 14, fontWeight: '700', color: B3.ink2, marginBottom: 8, textTransform: 'uppercase' as any, letterSpacing: 0.4 },
  featureText: { fontSize: 14, color: B3.ink2, flex: 1 },
  moreFeatures: { fontSize: 14, color: B3.link, fontWeight: '700', marginTop: 4 },
  featureCount: { fontSize: 14, color: B3.ink2, textAlign: 'center', marginTop: 8 },
});
