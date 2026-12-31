import { audienceForHostType, BoostSuperExplainers, BoostSuperPlanLines, isBoostOrSuperFeature } from '../../components/boost/BoostSuperPlanInfo';
import { WAVE2_D3 } from '../../theme/wave2D3';
import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, H2, Sub, WebPage, Button } from './_shell';
import { HostShell } from './host/_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { SuperMessagePlanChart } from '../../components/superMessage/SuperMessagePlanChart';
import { useMonetizationFlags } from '../../hooks/useMonetizationFlags';
import { BADGE_DISCLAIMER } from '../../constants/verification';
import { RENTER_PAYWALL_ENABLED } from '../../constants/renterPaywall';
import { RenterPlansPanel } from '../../components/renterPaywall/RenterPlansPanel';
import { getHostPlans, type HostType } from '../../constants/hostPlansByType';

/**
 * Renter "plans" page (web, also the web onboarding plan step).
 * Legal / pricing (Dec 2 2026): free to use for renters; optional paid renter upgrades are coming
 * and are not for sale yet. The old Plus $14.99 / Elite $29.99 cards, the "Verified badge" perk
 * and the checkout button stay hidden. Hosts, agents and companies are sent to the canonical host
 * pricing (WebHostPricing, generated from supabase/functions/_shared/pricing.ts).
 */
const RENTER_INCLUDES = [
  'Create a profile and get roommate matches',
  'Message your matches',
  'Form groups and search apartments together',
  'Optional ID check (identity only)',
];

export default function WebPlansScreen() {
  const navigation = useNavigation<any>();
  const { user, activeMode, completeOnboardingStep } = useAuth() as any;
  const isHost = (() => {
    const u = user as any;
    const role = u?.role;
    const hostType = u?.hostType;
    if (hostType === 'company' || role === 'company' || hostType === 'agent' || role === 'agent') return true;
    const mode = activeMode ?? u?.activeMode;
    if (role === 'host') return mode !== 'renter';
    return mode === 'host';
  })();
  const inOnboarding = user?.onboardingStep === 'plan';
  const [busy, setBusy] = useState(false);
  const monFlags = useMonetizationFlags();

  useEffect(() => {
    if (isHost && !inOnboarding) {
      try { navigation.navigate('WebHostPricing' as never); } catch { /* stay on this page */ }
    }
  }, [isHost, inOnboarding]);

  const onContinue = async () => {
    if (inOnboarding && completeOnboardingStep) {
      setBusy(true);
      try { await completeOnboardingStep('complete'); } catch (e: any) { notify(e?.message || 'Could not continue. Please try again.'); }
      finally { setBusy(false); }
      return;
    }
    try { navigation.navigate((isHost ? 'WebHostPricing' : 'WebRoommates') as never); } catch { /* no-op */ }
  };

  const Shell: any = isHost ? HostShell : WebPage;

  // Paid renter plans (RENTER_PAYWALL_ENABLED, default OFF): Plus / Elite via Stripe Checkout, with the auto-renew disclosures.
  if (RENTER_PAYWALL_ENABLED && !isHost) {
    return (
      <WebPage bg={WAVE2_D3.canvas}>
        <ScrollView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ paddingBottom: 32 }}>
          <RenterPlansPanel />
          <SuperMessagePlanChart audience="renter" chargingEnabled={monFlags.superMessageChargingEnabled} />
          <View style={{ alignItems: 'center', marginTop: 8 }}>
            <Button label={busy ? 'Loading…' : inOnboarding ? 'Continue with the free plan' : 'Browse apartments for free'}
              onPress={inOnboarding ? onContinue : () => { try { navigation.navigate('WebExplore' as never); } catch { /* no-op */ } }} />
          </View>
        </ScrollView>
      </WebPage>
    );
  }
  const shellProps: any = isHost ? { activeKey: 'WebPlans', noPadding: true } : { bg: C.bg };

  return (
    <Shell {...shellProps}>
      <ScrollView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ padding: 24, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <View style={{ alignItems: 'center', marginBottom: 24 }}>
          <H2>{isHost ? 'Host plans' : 'Rhome is free to use'}</H2>
          <Sub style={{ textAlign: 'center', marginTop: 6 }}>
            {isHost
              ? 'Host, agent and company plans are flat monthly subscriptions. Nothing is priced per match, per lease or per placement.'
              : 'During the free invite-only beta, paid plans and boosts are turned off. Super messages are free during beta: every renter and host can send up to 5 a day (2 a day during the first 24 hours of a new account). Planned paid options — Free during beta · Coming soon: Plus $14.99/mo (3 a week), Elite $29.99/mo (7 a week), and packs of 3 for $2.99 or 10 for $7.99.'}
          </Sub>
        </View>

        <BoostSuperExplainers listing={isHost} style={{ marginTop: 0 }} />

        {isHost ? (
          <View style={{ gap: 12 }} testID="onboarding-host-plans">
            {getHostPlans(((user?.hostType as HostType) || 'individual')).map((p) => (
              <View key={p.id} style={s.plan}>
                <Text style={{ fontSize: 18, fontWeight: '800', color: C.ink }}>{p.name}</Text>
                <Text style={{ fontSize: 28, fontWeight: '900', color: C.ink, marginTop: 6 }}>
                  {p.isContactSales ? 'Custom' : p.monthlyPrice === 0 ? 'Free' : `$${p.monthlyPrice}/mo`}
                </Text>
                {p.features.filter((f) => f.included && !isBoostOrSuperFeature(f.label)).slice(0, 5).map((f) => (
                  <View key={f.label} style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                    <Feather name="check" size={14} color="#166534" style={{ marginTop: 3 }} />
                    <Text style={{ fontSize: 14, color: C.ink2, flex: 1 }}>{f.label}</Text>
                  </View>
                ))}
                <BoostSuperPlanLines audience={audienceForHostType(user?.hostType)} planId={p.id} style={{ marginTop: 12 }} />
              </View>
            ))}
            <Sub style={{ textAlign: 'center' }}>You start on the free plan. You can upgrade any time from Host pricing.</Sub>
          </View>
        ) : null}

        {!isHost ? (
          <View style={s.plan}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: C.ink }}>Renter</Text>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginTop: 8, marginBottom: 16 }}>
              <Text style={{ fontSize: 36, fontWeight: '900', color: C.ink }}>Free</Text>
            </View>
            {RENTER_INCLUDES.map((f) => (
              <View key={f} style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                <Feather name="check" size={14} color="#166534" style={{ marginTop: 3 }} />
                <Text style={{ fontSize: 14, color: C.ink2, flex: 1 }}>{f}</Text>
              </View>
            ))}
            <BoostSuperPlanLines audience="renter" planId="free" />
            <Text style={{ fontSize: 14, color: C.ink3, marginTop: 8 }}>{BADGE_DISCLAIMER}</Text>
          </View>
        ) : null}

        <View style={{ alignItems: 'center', marginTop: 28 }}>
          <SuperMessagePlanChart audience={isHost ? 'host' : 'renter'} chargingEnabled={monFlags.superMessageChargingEnabled} />
          <Button
            label={busy ? 'Loading…' : inOnboarding ? 'Continue' : isHost ? 'See host plans' : 'Find roommates'}
            onPress={onContinue}
          />
        </View>
      </ScrollView>
    </Shell>
  );
}

const s = StyleSheet.create({
  plan: { padding: 24, borderRadius: R.lg, backgroundColor: C.bg, borderWidth: 2, borderColor: C.primary },
});
