import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, H2, Sub, WebPage, Button } from './_shell';
import { HostShell } from './host/_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { BADGE_DISCLAIMER } from '../../constants/verification';

/**
 * Renter "plans" page (web, also the web onboarding plan step).
 * Legal / pricing (Nov 30 2026): renters are always free — the old Plus $14.99 / Elite $29.99 cards, the
 * "Verified badge" perk and the checkout button are gone. Hosts, agents and companies are sent to the
 * canonical host pricing (WebHostPricing, generated from supabase/functions/_shared/pricing.ts).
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
  const isHost = activeMode === 'host'
    || user?.role === 'host'
    || user?.role === 'agent'
    || user?.role === 'company'
    || !!user?.hostType;
  const inOnboarding = user?.onboardingStep === 'plan';
  const [busy, setBusy] = useState(false);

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
  const shellProps: any = isHost ? { activeKey: 'WebPlans', noPadding: true } : { bg: C.bg };

  return (
    <Shell {...shellProps}>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <View style={{ alignItems: 'center', marginBottom: 24 }}>
          <H2>{isHost ? 'Host plans' : 'Rhome is free for renters'}</H2>
          <Sub style={{ textAlign: 'center', marginTop: 6 }}>
            {isHost
              ? 'Host, agent and company plans are flat monthly subscriptions. Nothing is priced per match, per lease or per placement.'
              : 'There are no paid renter plans. You will not be charged.'}
          </Sub>
        </View>

        {!isHost ? (
          <View style={s.plan}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: C.ink }}>Renter</Text>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginTop: 8, marginBottom: 16 }}>
              <Text style={{ fontSize: 36, fontWeight: '900', color: C.ink }}>Free</Text>
              <Text style={{ fontSize: 13, color: C.ink3, marginBottom: 6, marginLeft: 6 }}>always</Text>
            </View>
            {RENTER_INCLUDES.map((f) => (
              <View key={f} style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                <Feather name="check" size={14} color={C.success} style={{ marginTop: 3 }} />
                <Text style={{ fontSize: 13, color: C.ink2, flex: 1 }}>{f}</Text>
              </View>
            ))}
            <Text style={{ fontSize: 12, color: C.ink3, marginTop: 8 }}>{BADGE_DISCLAIMER}</Text>
          </View>
        ) : null}

        <View style={{ alignItems: 'center', marginTop: 28 }}>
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
