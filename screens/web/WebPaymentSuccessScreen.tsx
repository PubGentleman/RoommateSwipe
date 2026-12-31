import { BETA_MODE } from '../../constants/betaConfig';
import { PLANS, resolvePlanId } from '../../supabase/functions/_shared/pricing.ts';
import { B8, B8Page, B8Card, B8Text, B8Button, B8Notice, B8Pill, BETA_LINE, DISPLAY } from '../../components/batch8/b8ui';
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ActivityIndicator, Platform } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';

function readQueryParam(name: string): string | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  try { return new URL(window.location.href).searchParams.get(name); } catch { return null; }
}

type Kind = 'subscription' | 'boost' | 'boost_pack' | 'profile_boost' | 'super_interest_pack';

const POLL_INTERVAL_MS = 2000;
const POLL_TIMEOUT_MS = 30000;

export default function WebPaymentSuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();

  const params = useMemo(() => {
    const get = (k: string) => (route.params?.[k] as string) || readQueryParam(k) || undefined;
    return {
      kind: (get('kind') as Kind) || 'subscription',
      plan: get('plan'),
      cycle: get('cycle'),
      isHost: get('isHost') === '1' || get('isHost') === 'true',
      listingId: get('listingId'),
      boostType: get('boostType'),
      packId: get('packId'),
      sessionId: get('session_id'),
      paymentIntent: get('payment_intent'),
      renterPlan: get('renter_plan'),
    };
  }, [route.params]);

  // Pass 22: a direct visit has no checkout indicator. Never claim a payment was received.
  const hasCheckout = !!(params.sessionId || params.paymentIntent || params.renterPlan || readQueryParam('kind') || route.params?.kind || params.plan || params.packId || params.listingId);
  const [polling, setPolling] = useState(true);
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    if (!hasCheckout || !user?.id) { setPolling(false); return; }
    let cancelled = false;
    const start = Date.now();

    const checkOnce = async (): Promise<boolean> => {
      try {
        if (params.kind === 'subscription') {
          const { data } = await supabase
            .from('subscriptions')
            .select('plan, status, current_period_end')
            .eq('user_id', user.id)
            .maybeSingle();
          if (data && data.status === 'active') {
            if (!params.plan || data.plan === params.plan) return true;
          }
        } else if (params.kind === 'boost_pack') {
          const { data } = await supabase
            .from('host_subscriptions')
            .select('boost_credits')
            .eq('user_id', user.id)
            .maybeSingle();
          const credits = (data?.boost_credits as any) || {};
          const total = (credits.quick || 0) + (credits.standard || 0) + (credits.extended || 0);
          if (total > 0) return true;
        } else if (params.kind === 'profile_boost' || params.kind === 'super_interest_pack') {
          const table = params.kind === 'profile_boost' ? 'profile_boost_purchases' : 'super_interest_purchases';
          const { data } = await supabase
            .from(table)
            .select('id, created_at')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          if (data) {
            const ts = data.created_at ? Date.parse(data.created_at as any) : 0;
            if (ts && ts >= start - 5 * 60 * 1000) return true;
          }
        } else if (params.kind === 'boost' && params.listingId) {
          const { data } = await supabase
            .from('boost_history')
            .select('id, created_at')
            .eq('listing_id', params.listingId)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          if (data) {
            const ts = data.created_at ? Date.parse(data.created_at as any) : 0;
            if (ts && ts >= start - 5 * 60 * 1000) return true;
          }
        }
      } catch {/* swallow */}
      return false;
    };

    const tick = async () => {
      if (cancelled) return;
      const ok = await checkOnce();
      if (cancelled) return;
      if (ok) {
        setConfirmed(true);
        setPolling(false);
        return;
      }
      if (Date.now() - start > POLL_TIMEOUT_MS) {
        setPolling(false);
        return;
      }
      setTimeout(tick, POLL_INTERVAL_MS);
    };

    tick();
    return () => { cancelled = true; };
  }, [user?.id, params.kind, params.plan, params.listingId, hasCheckout]);

  const planLabel = params.plan ? (PLANS[resolvePlanId(params.plan, params.isHost ? 'host' : 'renter')]?.label || params.plan) : null;
  const cycleLabel = params.cycle === 'yearly' || params.cycle === 'annual' ? 'Annual billing' : params.cycle === '3month' ? '3-month billing' : params.cycle === 'monthly' ? 'Monthly billing' : null;

  const goPrimary = () => {
    try {
      if (params.kind === 'profile_boost' || params.kind === 'super_interest_pack') {
        navigation.navigate('WebRoommates' as any);
      } else if (params.kind === 'boost_pack') {
        navigation.navigate('WebBoostManagement' as any);
      } else if (params.kind === 'boost' && params.listingId) {
        navigation.navigate('WebHostListingDetail' as any, { listingId: params.listingId });
      } else if (params.isHost) {
        navigation.navigate('WebHostDashboard' as any);
      } else {
        navigation.navigate('WebExplore' as any);
      }
    } catch {/* no-op */}
  };

  const goManage = () => {
    try {
      if (params.kind === 'profile_boost' || params.kind === 'super_interest_pack') {
        navigation.navigate('WebProfileBoost' as any);
      } else if (params.kind === 'boost_pack' || params.kind === 'boost') {
        navigation.navigate('WebHostDashboard' as any);
      } else if (params.isHost) {
        navigation.navigate('WebManageSubscription' as any);
      } else {
        navigation.navigate('WebManageSubscription' as any);
      }
    } catch {/* no-op */}
  };

  const native = Platform.OS !== 'web';
  const viewPlans = () => { try { navigation.navigate(native ? 'Plans' : 'WebPlans'); } catch { /* no-op */ } };

  if (!hasCheckout) {
    return (
      <B8Page title="Payment" testID="payment-no-session">
        <B8Card title="No active checkout session found" style={{ maxWidth: 640, width: '100%' }}>
          {BETA_MODE ? <B8Notice>{BETA_LINE}</B8Notice> : null}
          <B8Text muted style={{ marginVertical: 12 }}>This page only confirms a payment after checkout. Nothing was charged from opening it directly.</B8Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <B8Button label="View plans" onPress={viewPlans} />
            <B8Button label="Manage subscription" variant="coral" onPress={() => navigation.navigate(native ? 'ManageSubscription' : 'WebManageSubscription')} />
          </View>
        </B8Card>
      </B8Page>
    );
  }

  const title = confirmed ? 'Confirmed and active' : polling ? 'Confirming your payment' : 'Waiting for confirmation';
  return (
    <B8Page title="Payment confirmation" testID="payment-success-b8">
      <B8Card style={{ maxWidth: 640, width: '100%', gap: 12 }}>
        <B8Pill label={confirmed ? 'Active' : polling ? 'Checking' : 'Pending'} tone={confirmed ? 'ok' : 'neutral'} />
        <Text accessibilityRole="header" style={[{ fontSize: 24, lineHeight: 30, fontWeight: '800', color: B8.ink }, DISPLAY]}>{title}</Text>
        {polling ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <ActivityIndicator size="small" color={B8.ink} />
            <B8Text muted>Confirming with the payment provider…</B8Text>
          </View>
        ) : (
          <B8Text muted>
            {confirmed
              ? 'The payment provider confirmed this purchase.'
              : "Activation can take a moment. Refresh in a minute if you don't see it yet."}
          </B8Text>
        )}
        {BETA_MODE ? <B8Notice>{BETA_LINE}</B8Notice> : null}
        {(planLabel || cycleLabel) ? (
          <View style={{ padding: 12, borderRadius: 12, backgroundColor: B8.canvas, gap: 4 }}>
            {planLabel ? <B8Text>{'Plan: ' + planLabel}</B8Text> : null}
            {cycleLabel ? <B8Text muted>{cycleLabel}</B8Text> : null}
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <B8Button label={native ? 'Manage subscription' : params.kind === 'profile_boost' || params.kind === 'super_interest_pack' ? 'View plans' : params.kind === 'boost' ? 'View dashboard' : 'Manage subscription'}
            onPress={native ? () => navigation.navigate('ManageSubscription') : params.kind === 'profile_boost' || params.kind === 'super_interest_pack' ? viewPlans : goManage} />
          <B8Button variant="coral" label={native ? 'View plans' : params.kind === 'boost' ? 'Open listing' : params.kind === 'profile_boost' || params.kind === 'super_interest_pack' ? 'Back to roommates' : params.isHost ? 'Go to dashboard' : 'Start exploring'}
            onPress={native ? viewPlans : goPrimary} />
        </View>
      </B8Card>
    </B8Page>
  );
}
