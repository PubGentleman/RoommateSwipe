import { WAVE2_D3 } from '../../theme/wave2D3';
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator, Pressable, Platform } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';

import { palette } from '../../constants/tokens';
const C = {
  bg: WAVE2_D3.canvas, ink: '#111111', ink2: '#4B5563', ink3: '#4B5563',
  primary: palette.coral, primaryLight: '#FFE9E6', line: 'rgba(17,17,17,0.08)',
  success: '#166534', successLight: '#ECFDF5', successBorder: '#A7F3D0',
};

const PLAN_LABELS: Record<string, string> = {
  plus: 'Rhome Plus',
  pro: 'Rhome Pro',
  premium: 'Rhome Premium',
  basic: 'Host Basic',
  starter: 'Host Starter',
  growth: 'Host Growth',
};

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

  const planLabel = params.plan ? (PLAN_LABELS[params.plan] || params.plan) : null;
  const cycleLabel = params.cycle === 'yearly' ? 'Yearly billing' : params.cycle === 'monthly' ? 'Monthly billing' : null;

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
      if (params.kind === 'super_interest_pack') {
        navigation.navigate('WebSuperMessages' as any);
      } else if (params.kind === 'profile_boost') {
        navigation.navigate('WebProfileBoost' as any);
      } else if (params.kind === 'boost_pack' || params.kind === 'boost') {
        navigation.navigate('WebHostDashboard' as any);
      } else if (params.isHost) {
        navigation.navigate('WebHostSubscription' as any);
      } else {
        navigation.navigate('WebPlans' as any);
      }
    } catch {/* no-op */}
  };

  if (!hasCheckout) {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, alignItems: 'center', minHeight: '100vh' as any, justifyContent: 'center' }}>
        <View testID="payment-no-session" style={{ width: '100%' as any, maxWidth: 520, backgroundColor: '#fff', borderRadius: 20, padding: 32, borderWidth: 1, borderColor: C.line, alignItems: 'center' }}>
          <Text style={{ fontSize: 24, fontWeight: '800', color: C.ink, marginBottom: 8, textAlign: 'center' }}>No active checkout session found</Text>
          <Text style={{ fontSize: 15, color: C.ink2, lineHeight: 22, textAlign: 'center', marginBottom: 24 }}>
            This page only confirms a payment after checkout. Nothing was charged from opening it directly.
          </Text>
          <View style={{ flexDirection: 'row', gap: 12, width: '100%' }}>
            <Pressable
              onPress={() => { try { navigation.navigate('WebPlans' as any); } catch { /* no-op */ } }}
              style={{ flex: 1, paddingVertical: 14, borderRadius: 12, borderWidth: 1, borderColor: C.line, alignItems: 'center', backgroundColor: '#fff' }}
              accessibilityRole="button"
            >
              <Text style={{ color: C.ink, fontWeight: '700', fontSize: 14 }}>View plans</Text>
            </Pressable>
            <Pressable
              onPress={() => { try { navigation.navigate('WebExplore' as any); } catch { /* no-op */ } }}
              style={{ flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: 'center', backgroundColor: C.primary }}
              accessibilityRole="button"
            >
              <Text style={{ color: '#111111', fontWeight: '700', fontSize: 14 }}>Back to Explore</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, alignItems: 'center', minHeight: '100vh' as any, justifyContent: 'center' }}>
      <View style={{ width: '100%' as any, maxWidth: 520, backgroundColor: '#fff', borderRadius: 20, padding: 32, borderWidth: 1, borderColor: C.line, alignItems: 'center' }}>
        <View style={{ width: 80, height: 80, borderRadius: 40, backgroundColor: C.successLight, borderWidth: 2, borderColor: C.successBorder, alignItems: 'center', justifyContent: 'center', marginBottom: 20 }}>
          <Text style={{ fontSize: 38, color: '#166534', fontWeight: '900' }}>✓</Text>
        </View>

        <Text style={{ fontSize: 26, fontWeight: '800', color: C.ink, marginBottom: 8, textAlign: 'center' }}>
          {params.kind === 'profile_boost' ? 'Profile boost activated!' : params.kind === 'super_interest_pack' ? 'Super messages added!' : params.kind === 'boost' ? 'Boost activated!' : params.kind === 'boost_pack' ? 'Boost credits added!' : 'Payment received!'}
        </Text>
        <Text style={{ fontSize: 15, color: C.ink2, lineHeight: 22, textAlign: 'center', marginBottom: 24 }}>
          {params.kind === 'profile_boost'
            ? 'Your profile is first in hosts\' decks with a "Boosted" label for the time you chose.'
            : params.kind === 'super_interest_pack'
            ? 'Thanks for your purchase. Your Super messages are being added to your account.'
            : params.kind === 'boost'
            ? 'Your listing is now featured. Renters will see it at the top of search results.'
            : params.kind === 'boost_pack'
            ? 'Thanks for your purchase. Your boost credits are being added to your account.'
            : 'Thanks for your purchase. We\'re activating your subscription now.'}
        </Text>

        {(planLabel || cycleLabel || params.boostType) ? (
          <View style={{ width: '100%', backgroundColor: C.successLight, borderWidth: 1, borderColor: C.successBorder, borderRadius: 12, padding: 16, marginBottom: 20, gap: 6 }}>
            {planLabel ? <Text style={{ fontSize: 14, color: C.ink2 }}>Plan: <Text style={{ fontWeight: '700', color: C.ink }}>{planLabel}</Text></Text> : null}
            {cycleLabel ? <Text style={{ fontSize: 14, color: C.ink2 }}>{cycleLabel}</Text> : null}
            {params.boostType ? <Text style={{ fontSize: 14, color: C.ink2 }}>Boost: <Text style={{ fontWeight: '700', color: C.ink }}>{params.boostType}</Text></Text> : null}
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 24, minHeight: 24 }}>
          {polling ? (
            <>
              <ActivityIndicator size="small" color={C.primary} />
              <Text style={{ fontSize: 14, color: C.ink3 }}>Confirming with Stripe…</Text>
            </>
          ) : confirmed ? (
            <Text style={{ fontSize: 14, color: '#166534', fontWeight: '700' }}>Confirmed and active</Text>
          ) : (
            <Text style={{ fontSize: 14, color: C.ink3, textAlign: 'center' }}>
              Activation can take a moment. Refresh in a minute if you don't see it yet — your payment is safe.
            </Text>
          )}
        </View>

        <View style={{ flexDirection: 'row', gap: 12, width: '100%' }}>
          <Pressable
            onPress={goManage}
            style={{ flex: 1, paddingVertical: 14, borderRadius: 12, borderWidth: 1, borderColor: C.line, alignItems: 'center', backgroundColor: '#fff' }}
          >
            <Text style={{ color: C.ink, fontWeight: '700', fontSize: 14 }}>{params.kind === 'super_interest_pack' ? 'View Super messages' : params.kind === 'profile_boost' ? 'View Boosts' : params.kind === 'boost' ? 'View dashboard' : 'Manage subscription'}</Text>
          </Pressable>
          <Pressable
            onPress={goPrimary}
            style={{ flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: 'center', backgroundColor: C.primary }}
          >
            <Text style={{ color: '#111111', fontWeight: '700', fontSize: 14 }}>{params.kind === 'boost' ? 'Open listing' : params.kind === 'profile_boost' || params.kind === 'super_interest_pack' ? 'Back to roommates' : params.isHost ? 'Go to dashboard' : 'Start exploring'}</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}
