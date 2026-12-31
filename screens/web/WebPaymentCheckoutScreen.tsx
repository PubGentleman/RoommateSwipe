import { WAVE2_D3 } from '../../theme/wave2D3';
import { BetaPlanNotice } from '../../components/superMessage/SuperMessagePlanChart';
import { BETA_MODE } from '../../constants/betaConfig';
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, Platform, Pressable } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { PLANS, resolvePlanId, OWNER_ATTESTATION_TEXT, type PlanDef } from '../../supabase/functions/_shared/pricing.ts';
import { createCheckoutSession, CheckoutBillingCycle, CheckoutPlanType } from '../../services/paymentService';

// Prices come from the single source of truth (pricing.ts). Renter payments stay off: no renter checkout.
function canonicalPlan(plan: string): PlanDef | null {
  const raw = (plan || '').trim().toLowerCase();
  if (!raw) return null;
  return PLANS[resolvePlanId(raw)] ?? null;
}
const PLAN_LABEL = (plan: string) => canonicalPlan(plan)?.label ?? plan;

function totalFor(plan: string, cycle: CheckoutBillingCycle): number {
  const d = canonicalPlan(plan);
  if (!d || d.monthlyCents == null) return 0;
  if (cycle === 'annual') return (d.annualCents ?? d.monthlyCents * 10) / 100;
  if (cycle === '3month') return Math.round(d.monthlyCents * 3 * 0.9) / 100;   // same 10% off as create-checkout-session
  return d.monthlyCents / 100;
}

function cycleLabel(cycle: CheckoutBillingCycle): string {
  if (cycle === 'annual') return 'Yearly';
  if (cycle === '3month') return '3 months';
  return 'Monthly';
}

function getOrigin(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'https://rhomeapp.io';
}

function readQueryParam(name: string): string | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  try {
    return new URLSearchParams(window.location.search).get(name);
  } catch {
    return null;
  }
}

export default function WebPaymentScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();

  const queryPlan = readQueryParam('plan');
  const queryCycle = readQueryParam('billingCycle');
  const queryIsHost = readQueryParam('isHost');

  const plan = String(route.params?.plan || queryPlan || 'plus');
  const billingCycle = ((route.params?.billingCycle as CheckoutBillingCycle) ||
    (queryCycle as CheckoutBillingCycle) ||
    'monthly');
  const isHost = route.params?.isHost != null
    ? Boolean(route.params.isHost)
    : queryIsHost === '1' || queryIsHost === 'true';
  const planType: CheckoutPlanType = isHost ? 'host' : 'renter';
  // Individual (non-licensed) host plans need the owner/manager confirmation; the server records it.
  const needsOwnerAttestation = canonicalPlan(plan)?.accountType === 'host' && (canonicalPlan(plan)?.monthlyCents ?? 0) > 0;
  const [ownerAttested, setOwnerAttested] = useState(false);

  const total = useMemo(() => totalFor(plan, billingCycle), [plan, billingCycle]);
  const planName = PLAN_LABEL(plan);

  const [submitting, setSubmitting] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ kind: 'ok' | 'cancelled' | 'error'; msg: string } | null>(null);
  const [stripeUrl, setStripeUrl] = useState<string | null>(null);

  useEffect(() => {
    const status = readQueryParam('status');
    if (status === 'ok') {
      setStatusBanner({
        kind: 'ok',
        msg: 'Payment received! Your plan will activate momentarily — you can refresh subscription settings shortly.',
      });
    } else if (status === 'cancelled') {
      setStatusBanner({ kind: 'cancelled', msg: 'Checkout cancelled. No charges were made.' });
    }
  }, []);

  const onPay = async () => {
    if (BETA_MODE) return;
    if (!user) { notify('Please log in to continue'); return; }
    const def = canonicalPlan(plan);
    if (!def || def.accountType === 'renter') { notify('Rhome is free to use for renters. Super messages are free during beta: every renter and host can send up to 5 a day (2 a day during the first 24 hours of a new account). Planned paid options — Free during beta · Coming soon: Plus $14.99/mo (3 a week), Elite $29.99/mo (7 a week), and packs of 3 for $2.99 or 10 for $7.99.'); return; }
    if (def.monthlyCents == null) { notify('This plan is a custom contract. Please contact us.'); return; }
    if (!def.monthlyCents) { notify('This plan is free. There is nothing to pay.'); return; }
    if (Platform.OS !== 'web') { notify('Web checkout is web-only.'); return; }
    if (needsOwnerAttestation && !ownerAttested) { notify('Please confirm you own or manage the property before continuing.'); return; }

    setSubmitting(true);
    setStatusBanner(null);
    try {
      const origin = getOrigin();
      const successUrl = `${origin}/payment/success?kind=subscription&plan=${encodeURIComponent(plan)}&cycle=${encodeURIComponent(billingCycle)}${isHost ? '&isHost=1' : ''}`;
      const cancelUrl = `${origin}/payment?status=cancelled&plan=${encodeURIComponent(plan)}&billingCycle=${encodeURIComponent(billingCycle)}${isHost ? '&isHost=1' : ''}`;

      const { url } = await createCheckoutSession({
        plan,
        billingCycle,
        planType,
        ownerAttested: needsOwnerAttestation ? ownerAttested : undefined,
        successUrl,
        cancelUrl,
      });

      if (!url) throw new Error('Stripe did not return a checkout URL. Please try again.');

      if (typeof window !== 'undefined') {
        window.location.assign(url);
        setTimeout(() => {
          setStatusBanner({
            kind: 'error',
            msg: 'Redirect to Stripe was blocked. Tap the link to continue:',
          });
          setStripeUrl(url);
          setSubmitting(false);
        }, 4000);
        return;
      }
    } catch (e: any) {
      setStatusBanner({ kind: 'error', msg: e?.message || 'Could not start checkout. Please try again.' });
      setSubmitting(false);
    }
  };

  const onBack = () => {
    try { navigation.goBack(); } catch { /* no-op */ }
  };

  if (BETA_MODE) {
    return (
      <WebPage bg={WAVE2_D3.canvas}>
        <ScrollView contentContainerStyle={{ padding: 24, maxWidth: 980, width: '100%', alignSelf: 'center' }}>
          <H2>Checkout</H2>
          <BetaPlanNotice />
          <Button label="Back" onPress={onBack} variant="ghost" full style={{ marginTop: 8 }} />
        </ScrollView>
      </WebPage>
    );
  }

  return (
    <WebPage bg={WAVE2_D3.canvas}>
      <ScrollView
        style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }}
        contentContainerStyle={{ padding: 24, maxWidth: 980, width: '100%', alignSelf: 'center' }}
      >
        <H2>Checkout</H2>
        <Sub>Complete your subscription</Sub>

        {statusBanner ? (
          <View
            style={[
              s.banner,
              statusBanner.kind === 'ok'
                ? { backgroundColor: 'rgba(62,207,142,0.12)', borderColor: '#166534' }
                : statusBanner.kind === 'cancelled'
                  ? { backgroundColor: C.bg2, borderColor: C.line }
                  : { backgroundColor: '#FEE2E2', borderColor: '#F87171' },
            ]}
          >
            <Feather
              name={statusBanner.kind === 'ok' ? 'check-circle' : statusBanner.kind === 'cancelled' ? 'info' : 'alert-circle'}
              size={18}
              color={statusBanner.kind === 'ok' ? '#166534' : statusBanner.kind === 'error' ? '#B91C1C' : C.ink2}
            />
            <Text style={{ flex: 1, fontSize: 14, color: C.ink, fontWeight: '600' }}>{statusBanner.msg}</Text>
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 24, marginTop: 24, flexWrap: 'wrap' }}>
          <Card style={{ flex: 2, minWidth: 360 }}>
            <H3>Secure checkout</H3>
            <Sub style={{ marginTop: 6 }}>
              You'll be redirected to Stripe to enter card details. We never see or store your card information.
            </Sub>

            <View style={s.bulletRow}>
              <Feather name="lock" size={16} color="#166534" />
              <Text style={s.bulletText}>SSL-encrypted, PCI-DSS compliant</Text>
            </View>
            <View style={s.bulletRow}>
              <Feather name="credit-card" size={16} color={C.ink2} />
              <Text style={s.bulletText}>Visa, Mastercard, Amex, Apple Pay, Google Pay</Text>
            </View>
            <View style={s.bulletRow}>
              <Feather name="refresh-ccw" size={16} color={C.ink2} />
              <Text style={s.bulletText}>Cancel anytime from Subscription settings</Text>
            </View>
            <View style={s.bulletRow}>
              <Feather name="tag" size={16} color={C.ink2} />
              <Text style={s.bulletText}>Promo codes can be applied on the checkout page</Text>
            </View>
          </Card>

          <Card style={{ flex: 1, minWidth: 280 }}>
            <H3>Order summary</H3>
            <View style={{ marginTop: 12, gap: 10 }}>
              <Row label={`${planName} (${cycleLabel(billingCycle)})`} value={`$${total.toFixed(2)}`} />
              <View style={{ height: 1, backgroundColor: C.lineLight, marginVertical: 4 }} />
              <Row label="Total today" value={`$${total.toFixed(2)}`} bold />
              <Text style={{ fontSize: 14, color: C.ink3 }}>
                Renews automatically every {billingCycle === 'annual' ? 'year' : billingCycle === '3month' ? '3 months' : 'month'}.
              </Text>
            </View>

            {billingCycle !== 'monthly' ? (
              <View style={{ marginTop: 10 }}>
                <Badge variant="success">{billingCycle === 'annual' ? 'Save 20%' : 'Save 10%'}</Badge>
              </View>
            ) : null}

            {needsOwnerAttestation ? (
              <Pressable
                onPress={() => setOwnerAttested((v) => !v)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: ownerAttested }}
                testID="checkout-owner-attestation"
                style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 16 }}
              >
                <Feather name={ownerAttested ? 'check-square' : 'square'} size={18} color={ownerAttested ? C.primary : C.ink3} />
                <Text style={{ flex: 1, fontSize: 14, color: C.ink2 }}>{OWNER_ATTESTATION_TEXT}</Text>
              </Pressable>
            ) : null}

            <Button
              label={submitting ? 'Redirecting…' : 'Continue to Stripe'}
              onPress={onPay}
              disabled={submitting || !user || (needsOwnerAttestation && !ownerAttested)}
              full
              style={{ marginTop: 16 }}
            />
            {submitting ? (
              <View style={{ alignItems: 'center', marginTop: 10 }}>
                <ActivityIndicator color={C.primary} />
                <Text style={{ fontSize: 14, color: C.ink3, marginTop: 6 }}>This can take a few seconds…</Text>
              </View>
            ) : null}
            {stripeUrl && !submitting ? (
              <Pressable
                onPress={() => { if (typeof window !== 'undefined') window.open(stripeUrl, '_blank'); }}
                style={{ marginTop: 10, paddingVertical: 10, alignItems: 'center', borderRadius: 10, backgroundColor: C.bg2 }}
              >
                <Text style={{ fontSize: 14, color: '#C62F28', fontWeight: '700' }}>Open Stripe checkout</Text>
              </Pressable>
            ) : null}
            <Button label="Back" onPress={onBack} variant="ghost" full style={{ marginTop: 8 }} />
            <Text style={{ fontSize: 14, color: C.ink3, textAlign: 'center', marginTop: 10 }}>
              Powered by Stripe · Cancel anytime
            </Text>
          </Card>
        </View>
      </ScrollView>
    </WebPage>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={{ fontSize: 14, color: C.ink3, flex: 1, paddingRight: 8 }}>{label}</Text>
      <Text style={{ fontSize: bold ? 16 : 14, fontWeight: bold ? '800' : '600', color: C.ink }}>{value}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 16,
  },
  bulletRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
  bulletText: { fontSize: 14, color: C.ink2, fontWeight: '500' },
});
