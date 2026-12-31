import { SubscriptionBoostSuperLines, SubscriptionBoostSuperSections } from '../../components/boost/BoostSuperPlanInfo';
import { WAVE2_D3 } from '../../theme/wave2D3';
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ActivityIndicator, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Badge, Button, H1, H2, H3, Sub, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getSubscription, cancelSubscription, reactivateSubscription } from '../../services/subscriptionService';

export default function WebManageSubscriptionScreen() {
  const nav = useNavigation<any>();
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [sub, setSub] = useState<any>(null);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    setLoading(true);
    try {
      const s = await getSubscription(user.id);
      setSub(s);
    } catch (e: any) {
      notify(e?.message || 'Could not load subscription');
    }
    setLoading(false);
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const onCancel = async () => {
    if (!user?.id) return;
    if (!(await confirmAction('Cancel your subscription? It will remain active until the end of the billing period.'))) return;
    setBusy(true);
    try {
      await cancelSubscription(user.id);
      notify('Subscription cancelled. Access continues until the period ends.');
      await load();
    } catch (e: any) {
      notify(e?.message || 'Failed to cancel');
    }
    setBusy(false);
  };

  const onReactivate = async () => {
    if (!user?.id) return;
    setBusy(true);
    try {
      await reactivateSubscription(user.id);
      notify('Subscription reactivated.');
      await load();
    } catch (e: any) {
      notify(e?.message || 'Failed to reactivate');
    }
    setBusy(false);
  };

  if (!user) {
    return (
      <WebPage bg={WAVE2_D3.canvas}>
        <View style={{ padding: 40, alignItems: 'center' }}>
          <H2>Sign in to manage billing</H2>
          <Sub style={{ marginTop: 8 }}>Log in to view and manage your subscription.</Sub>
          <View style={{ marginTop: 16 }}>
            <Button label="Sign in" onPress={() => nav.navigate('Login' as any)} />
          </View>
        </View>
      </WebPage>
    );
  }

  if (loading) {
    return (
      <WebPage bg={WAVE2_D3.canvas}>
        <View style={{ padding: 60, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
      </WebPage>
    );
  }

  const rawPlan = sub?.plan;
  const isFreePlan = !sub?.stripe_subscription_id && (!rawPlan || rawPlan === 'free' || rawPlan === 'basic');
  const plan = isFreePlan ? 'Free' : String(rawPlan);
  const cycle = sub?.billing_cycle || 'monthly';
  const status = sub?.status || 'active';
  const cancelled = !!sub?.cancel_at_period_end;
  const renewsOn = sub?.current_period_end ? new Date(sub.current_period_end).toLocaleDateString() : '—';

  return (
    <WebPage bg={WAVE2_D3.canvas}>
      <View style={{ maxWidth: 880, alignSelf: 'center', width: '100%', padding: 24, gap: 16 }}>
        <H1>Manage subscription</H1>
        <Sub>Update, pause, or cancel your Rhome plan.</Sub>

        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
            <View>
              <H3 style={{ textTransform: 'capitalize' }}>{plan} plan</H3>
              <Sub style={{ marginTop: 4, textTransform: 'capitalize' }}>{isFreePlan ? 'No charge' : `Billed ${cycle}`}</Sub>
            </View>
            <Badge variant={cancelled ? 'warning' : status === 'active' ? 'success' : 'default'}>
              {cancelled ? 'Cancels at period end' : status}
            </Badge>
          </View>
          <View style={{ height: 1, backgroundColor: C.line, marginVertical: 16 }} />
          <Row label="Next renewal" value={cancelled ? `Ends ${renewsOn}` : renewsOn} />
          <Row label="Status" value={status} />
          <Row label="Plan tier" value={plan} />
          <SubscriptionBoostSuperLines plan={isFreePlan ? 'free' : String(rawPlan)} />
        </Card>

        <SubscriptionBoostSuperSections plan={isFreePlan ? 'free' : String(rawPlan)} />

        <Card>
          <H3>Plan changes</H3>
          <Sub style={{ marginTop: 4, marginBottom: 12 }}>Switch tier or billing cycle anytime.</Sub>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Button label="Change plan" icon="arrow-up-right" onPress={() => nav.navigate('WebPlans' as any)} />
            <Button label="Compare plans" variant="outline" onPress={() => nav.navigate('WebPlanComparison' as any)} />
            {/* TODO(Batch 8): move the remaining Host pricing actions into Settings › Plans & billing › Manage subscription (S17). */}
            {user?.hostType || (user as any)?.role === 'host' ? (
              <Button label="Billing cycles and plan options" variant="outline" onPress={() => nav.navigate('WebHostPricing' as any, { legacyManagement: true } as any)} />
            ) : null}
          </View>
        </Card>

        {!isFreePlan ? (
        <Card>
          <H3>Billing actions</H3>
          <Sub style={{ marginTop: 4, marginBottom: 12 }}>
            {cancelled
              ? 'Your subscription is set to end at the next renewal date. Reactivate to keep your benefits.'
              : 'You can cancel anytime; your benefits stay active until the end of the billing period.'}
          </Sub>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {cancelled ? (
              <Button label={busy ? 'Reactivating…' : 'Reactivate subscription'} icon="refresh-ccw" onPress={onReactivate} disabled={busy} />
            ) : (
              <Button label={busy ? 'Cancelling…' : 'Cancel subscription'} variant="outline" icon="x" onPress={onCancel} disabled={busy} />
            )}
            <Button label="Payment methods" variant="outline" icon="credit-card" onPress={() => nav.navigate('WebPaymentMethods' as any)} />
          </View>
        </Card>
        ) : null}
      </View>
    </WebPage>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 }}>
      <Text style={{ fontSize: 14, color: C.ink3 }}>{label}</Text>
      <Text style={{ fontSize: 14, fontWeight: '600', color: C.ink, textTransform: 'capitalize' }}>{value}</Text>
    </View>
  );
}
