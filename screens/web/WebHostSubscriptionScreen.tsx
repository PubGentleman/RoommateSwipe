import { audienceForHostType, BoostSuperPlanLines, SubscriptionBoostSuperSections, isBoostOrSuperFeature } from '../../components/boost/BoostSuperPlanInfo';
import { WAVE2_D3 } from '../../theme/wave2D3';
import { monthlyPriceLabel } from '../../utils/planPrice';
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import {
  getSubscription, cancelSubscription, reactivateSubscription, getPlanLimits,
} from '../../services/subscriptionService';
import { StorageService } from '../../utils/storage';
import { HOST_PLANS, calculateHostMonthlyCost, isFreePlan } from '../../utils/hostPricing';
import type { HostPlanType, HostSubscriptionData } from '../../types/models';

const PLAN_DISPLAY: Record<string, { name: string; price: string; tagline: string }> = {
  free: { name: 'Free', price: '$0', tagline: 'Post your first listing' },
  starter: { name: 'Starter', price: monthlyPriceLabel('starter', 'host'), tagline: 'For individual landlords' },
  pro: { name: 'Pro', price: monthlyPriceLabel('pro', 'host'), tagline: 'Active hosts with multiple listings' },
  business: { name: 'Business', price: monthlyPriceLabel('business', 'host'), tagline: 'Property management at scale' },
  basic: { name: 'Free', price: '$0', tagline: 'Free host plan' },
  // Renters are always free (pricing.ts RENTER_PAID_PLANS_ENABLED=false); legacy renter ids show Free.
  plus: { name: 'Free', price: '$0', tagline: 'Free host plan' },
  elite: { name: 'Free', price: '$0', tagline: 'Free host plan' },
};

function formatDate(s?: string | null): string {
  if (!s) return '—';
  try {
    const d = new Date(s);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  } catch { return '—'; }
}

export default function WebHostSubscriptionScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [sub, setSub] = useState<any>(null);
  const [hostSub, setHostSub] = useState<HostSubscriptionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const [s, hs] = await Promise.all([
        getSubscription(user.id),
        StorageService.getHostSubscription(user.id).catch(() => null),
      ]);
      setSub(s);
      setHostSub(hs);
    } finally { setLoading(false); }
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const planId: string = sub?.plan || 'starter';
  const display = PLAN_DISPLAY[planId] || PLAN_DISPLAY.starter;
  const limits = getPlanLimits(planId) as any;
  const cycle: string = sub?.billing_cycle || 'monthly';
  const status: string = sub?.status || (planId === 'starter' || planId === 'basic' ? 'free' : 'active');
  const cancelAt = sub?.cancel_at_period_end ? sub?.current_period_end : null;

  const onCancel = async () => {
    if (!user || busy) return;
    if (!(await confirmAction('Cancel your plan? It will remain active until the end of your current billing period.'))) return;
    setBusy(true);
    try {
      await cancelSubscription(user.id);
      notify('Subscription will end at the period end.');
      await load();
    } catch (e: any) { notify(e?.message || 'Could not cancel'); }
    finally { setBusy(false); }
  };

  const onReactivate = async () => {
    if (!user || busy) return;
    setBusy(true);
    try {
      await reactivateSubscription(user.id);
      notify('Subscription reactivated.');
      await load();
    } catch (e: any) { notify(e?.message || 'Could not reactivate'); }
    finally { setBusy(false); }
  };

  if (loading) {
    return <WebPage bg={WAVE2_D3.canvas}><View style={s.centered}><ActivityIndicator color={C.primary} /></View></WebPage>;
  }

  return (
    <WebPage bg={WAVE2_D3.canvas}>
      <ScrollView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ padding: 24, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <H2>Subscription</H2>
        <Sub style={{ marginTop: 4, marginBottom: 20 }}>Manage your host plan and billing</Sub>

        {(() => {
          const hs = user?.hostSubscription;
          const subCancelling = !!sub?.cancel_at_period_end || sub?.status === 'cancelling';
          const subCancelled = sub?.status === 'cancelled';
          const isCancelled = subCancelled || hs?.status === 'cancelled';
          const isCancelling = !isCancelled && (subCancelling || hs?.status === 'cancelling');
          if (!isCancelling && !isCancelled) return null;
          const switchDate = sub?.current_period_end || hs?.scheduledChangeDate;
          const scheduledKey = hs?.scheduledPlan || 'free';
          const scheduledBaseKey = (scheduledKey || '').replace(/^(agent_|company_)/, '');
          const scheduledLabel =
            PLAN_DISPLAY[scheduledKey]?.name
            || PLAN_DISPLAY[scheduledBaseKey]?.name
            || (scheduledKey === 'free' ? 'Free' : scheduledKey);
          return (
            <Card style={{ marginBottom: 16, borderColor: '#FCD34D', backgroundColor: '#FFFBEB' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Feather name="alert-triangle" size={18} color="#B45309" />
                <Text style={{ fontSize: 16, fontWeight: '800', color: '#78350F' }}>
                  {isCancelled ? 'Subscription cancelled' : 'Cancellation scheduled'}
                </Text>
              </View>
              <Text style={{ marginTop: 6, fontSize: 14, color: '#78350F' }}>
                {switchDate
                  ? `Your plan will switch to ${scheduledLabel} on ${formatDate(switchDate)}.`
                  : 'Your paid features remain active until the end of the current period.'}
              </Text>
            </Card>
          );
        })()}

        <Card style={{ marginBottom: 16 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <View>
              <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink }}>{display.name}</Text>
              <Sub>{display.tagline}</Sub>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ fontSize: 24, fontWeight: '900', color: '#C62F28' }}>{display.price}</Text>
              <Sub>/{cycle === 'annual' ? 'yr' : cycle === '3month' ? '3 mo' : 'mo'}</Sub>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
            {status === 'active' ? <Badge variant="success">Active</Badge> : null}
            {status === 'free' ? <Badge>Free plan</Badge> : null}
            {status === 'past_due' ? <Badge variant="warning">Payment past due</Badge> : null}
            {cancelAt ? <Badge variant="warning">Ends {formatDate(cancelAt)}</Badge> : null}
          </View>
          <BoostSuperPlanLines audience={audienceForHostType(user?.hostType)} planId={sub?.plan || hostSub?.plan || 'free'} style={{ marginTop: 16 }} />
        </Card>

        <SubscriptionBoostSuperSections plan={audienceForHostType(user?.hostType) + '_' + String(sub?.plan || hostSub?.plan || 'free').replace(/^(host_|agent_|company_)/, '')} style={{ marginBottom: 16 }} />

        {(() => {
          const fullKey = (hostSub?.plan || planId) as HostPlanType;
          const baseKey = (fullKey || '').replace(/^(agent_|company_)/, '') as HostPlanType;
          if (isFreePlan(fullKey)) return null;
          const planMeta = HOST_PLANS[fullKey] ?? HOST_PLANS[baseKey];
          if (!planMeta) return null;
          const active = hostSub?.activeListingCount ?? 0;
          const included = planMeta.listingsIncluded;
          const overageCount = Math.max(0, active - included);
          const overageDollars = overageCount * planMeta.overagePerListing;
          const total = calculateHostMonthlyCost(fullKey, active);
          return (
            <Card style={{ marginBottom: 16 }}>
              <H3>Cost breakdown</H3>
              <View style={s.row}><Sub>{planMeta.label}</Sub><Text style={s.value}>${planMeta.price.toFixed(2)}/mo</Text></View>
              <View style={s.row}><Sub>Listings included</Sub><Text style={s.value}>{included === Infinity ? 'Unlimited' : `${active} / ${included}`}</Text></View>
              {overageCount > 0 ? (
                <View style={s.row}>
                  <Sub>Overage ({overageCount} extra · ${planMeta.overagePerListing.toFixed(2)} ea)</Sub>
                  <Text style={s.value}>+${overageDollars.toFixed(2)}/mo</Text>
                </View>
              ) : null}
              <View style={[s.row, { borderTopWidth: 1, borderTopColor: C.lineLight, marginTop: 6, paddingTop: 12 }]}>
                <Text style={{ fontSize: 14, fontWeight: '800', color: C.ink }}>Estimated monthly</Text>
                <Text style={{ fontSize: 16, fontWeight: '900', color: '#C62F28' }}>${total.toFixed(2)}/mo</Text>
              </View>
            </Card>
          );
        })()}

        {(() => {
          const fullKey = planId as HostPlanType;
          const baseKey = (planId || '').replace(/^(agent_|company_)/, '') as HostPlanType;
          const planMeta = HOST_PLANS[fullKey] ?? HOST_PLANS[baseKey];
          if (!planMeta || !planMeta.features?.included?.length) return null;
          return (
            <Card style={{ marginBottom: 16 }}>
              <H3>Plan benefits</H3>
              <View style={{ marginTop: 8, gap: 8 }}>
                {planMeta.features.included.filter((f) => !isBoostOrSuperFeature(f)).slice(0, 6).map((f, i) => (
                  <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Feather name="check" size={14} color={C.primary} />
                    <Text style={{ fontSize: 14, color: C.ink2, flex: 1 }}>{f}</Text>
                  </View>
                ))}
              </View>
            </Card>
          );
        })()}

        {sub?.current_period_end ? (
          <Card style={{ marginBottom: 16 }}>
            <H3>Billing</H3>
            <View style={s.row}><Sub>Renews on</Sub><Text style={s.value}>{formatDate(sub.current_period_end)}</Text></View>
            <View style={s.row}><Sub>Billing cycle</Sub><Text style={s.value}>{cycle === 'annual' ? 'Yearly' : cycle === '3month' ? 'Quarterly' : 'Monthly'}</Text></View>
            {sub?.last_payment_at ? <View style={s.row}><Sub>Last payment</Sub><Text style={s.value}>{formatDate(sub.last_payment_at)}</Text></View> : null}
          </Card>
        ) : null}

        {limits && (limits.activeListings != null || limits.inquiryResponsesPerMonth != null) ? (
          <Card style={{ marginBottom: 16 }}>
            <H3>Plan limits</H3>
            {limits.activeListings != null ? (
              <View style={s.row}>
                <Sub>Active listings</Sub>
                <Text style={s.value}>{limits.activeListings === Infinity ? 'Unlimited' : limits.activeListings}</Text>
              </View>
            ) : null}
            {limits.inquiryResponsesPerMonth != null ? (
              <View style={s.row}>
                <Sub>Inquiry responses / mo</Sub>
                <Text style={s.value}>{limits.inquiryResponsesPerMonth === Infinity ? 'Unlimited' : limits.inquiryResponsesPerMonth}</Text>
              </View>
            ) : null}
          </Card>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
          <Button label="Change plan" onPress={() => { try { navigation.navigate('WebHostPricing' as any); } catch {} }} style={{ flex: 1, minWidth: 160 }} />
          <Button label="Billing history" variant="outline" onPress={() => { try { navigation.navigate('WebBillingHistory' as any); } catch {} }} style={{ flex: 1, minWidth: 160 }} />
          {cancelAt ? (
            <Button label={busy ? 'Working…' : 'Reactivate'} onPress={onReactivate} disabled={busy} style={{ flex: 1, minWidth: 160 }} />
          ) : status === 'active' && !['free', 'basic', 'none', ''].includes(String(planId || '').toLowerCase()) ? (
            <Button label={busy ? 'Working…' : 'Cancel plan'} variant="outline" onPress={onCancel} disabled={busy} style={{ flex: 1, minWidth: 160 }} />
          ) : null}
        </View>

        <Sub style={{ marginTop: 24, fontSize: 14, textAlign: 'center' }}>
          Secure payments via Stripe · Need help? <Text style={{ color: '#C62F28' }}>Contact support</Text>
        </Sub>
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 64 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 },
  value: { fontSize: 14, fontWeight: '700', color: C.ink },
});
