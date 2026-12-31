import { BOOST_EXPLAINER_PROFILE as LegalBoostExplainer } from '../../constants/boostVsSuperCopy';
import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, Platform } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import {
  createProfileBoostCheckout, getMyProfileBoost, NATIVE_BUY_NOTE, type MyProfileBoost,
} from '../../services/profileBoostService';
import { useMonetizationFlags, BETA_PAID_OFF_COPY } from '../../hooks/useMonetizationFlags';
import { PROFILE_BOOST_TIERS, PROFILE_BOOST_COPY, formatUsd, ONE_TIME_CHARGE_LABEL } from '../../supabase/functions/_shared/renterMonetization.ts';
import { BOOST_TYPES, type BoostType } from '../../supabase/functions/_shared/boosts.ts';
import { C, R, Card, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';
import { EliteBoostCard } from '../../components/renterPaywall/EliteBoostCard';
import { BoostScreenBody } from '../../components/boost/BoostScreenBody';
import { BoostWebFrame } from './BoostWebFrame';
import { BOOST_COPY } from '../../constants/boostDraftStrings';

/**
 * Renter "Boost your profile" (Errol, Dec 7 2026). Web only buys through Stripe Checkout.
 * Flags: RENTER_PROFILE_BOOST_ENABLED / SUPER_INTEREST_ENABLED (production default ON). Off -> "Coming soon".
 */
export default function WebProfileBoostScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const isRenter = (() => {
    const u = user as any;
    if (!u) return false;
    if (u.hostType === 'agent' || u.hostType === 'company' || u.role === 'agent' || u.role === 'company') return false;
    return u.role === 'renter' || u.activeMode === 'renter';
  })();
  const monetization = useMonetizationFlags();
  const boostLive = monetization.profileBoostLive;
  const native = Platform.OS !== 'web';

  const [pick, setPick] = useState<BoostType>('standard');
  const [mine, setMine] = useState<MyProfileBoost | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user?.id || !isRenter) return;
    setMine(await getMyProfileBoost());
  }, [user?.id, isRenter]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://rhomeapp.io';

  const buyBoost = async () => {
    if (!user?.id || busy) return;
    if (!boostLive) { notify('Profile boosts are coming soon.'); return; }
    if (native) { notify(NATIVE_BUY_NOTE); return; }
    const tier = PROFILE_BOOST_TIERS[pick];
    const ok = await confirmAction(`Buy a ${tier.durationText} profile boost for ${formatUsd(tier.cents)}? ${ONE_TIME_CHARGE_LABEL}. You'll be redirected to Stripe.`);
    if (!ok) return;
    setBusy('boost');
    try {
      const url = await createProfileBoostCheckout(pick,
        `${origin}/payment/success?kind=profile_boost`,
        `${origin}/profile/boost?canceled=1`);
      window.location.href = url;
    } catch (e: any) {
      notify(`Could not start checkout: ${e?.message || 'unknown error'}`);
      setBusy(null);
    }
  };

  const boostedUntil = mine?.isBoosted && mine.expiresAt ? new Date(mine.expiresAt) : null;

  // CTO-66: renters get the free/earned boost screen from Designer's 10-boost spec. The paid tier picker,
  // "Boost my profile · $x" checkout and the "Not available in the app yet" boost button are removed (paid boosts: Coming soon).
  if (isRenter) {
    return (
      <BoostWebFrame title={BOOST_COPY.screenTitle} testID="boost-screen">
        <BoostScreenBody />
      </BoostWebFrame>
    );
  }

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 28, paddingBottom: 80, maxWidth: 920, width: '100%', alignSelf: 'center' }}>
        <H2>Boost your profile</H2>
<Text testID="boost-explainer" style={{ fontSize: 14, lineHeight: 20, fontWeight: '400', color: '#4B5563', marginTop: 6, marginBottom: 8 }}>{LegalBoostExplainer}</Text>
        <Sub style={{ marginTop: 6 }}>{PROFILE_BOOST_COPY}</Sub>

        {!isRenter ? (
          <Card style={{ marginTop: 18 }}>
            <H3>Profile boosts are for renter accounts</H3>
            <Sub style={{ marginTop: 6 }}>Hosts boost their listings from My Listings.</Sub>
          </Card>
        ) : (
          <>
            {boostedUntil ? (
              <Card style={{ marginTop: 18, borderColor: C.primary, borderWidth: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Feather name="trending-up" size={18} color={C.ink} />
                  <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink }}>Your profile is boosted</Text>
                </View>
                <Sub style={{ marginTop: 6 }}>Until {boostedUntil.toLocaleString()}. Buying again adds time to the end.</Sub>
              </Card>
            ) : null}

            {/* Paid renter plans: Elite's free boost each month (nothing renders while the switch is OFF). */}
            <EliteBoostCard onClaimed={load} />

            {boostLive ? (
              <>
                <View style={{ flexDirection: 'row', gap: 14, flexWrap: 'wrap', marginTop: 18 }}>
                  {BOOST_TYPES.map((t) => {
                    const tier = PROFILE_BOOST_TIERS[t];
                    const active = pick === t;
                    return (
                      <Pressable key={t} onPress={() => setPick(t)} style={[s.pack, active && s.packActive]} accessibilityRole="button" accessibilityState={{ selected: active }}>
                        <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink }}>{tier.durationText}</Text>
                        <Text style={{ fontSize: 28, fontWeight: '900', color: C.ink, marginTop: 10 }}>{formatUsd(tier.cents)}</Text>
                        <Text style={{ fontSize: 12, color: C.ink3, marginTop: 4 }}>One-time</Text>
                      </Pressable>
                    );
                  })}
                </View>
                {!native ? (
                  <Button label={busy === 'boost' ? 'Opening checkout…' : `Boost your profile · ${formatUsd(PROFILE_BOOST_TIERS[pick].cents)}`} full onPress={buyBoost} disabled={!!busy} style={{ marginTop: 18 }} />
                ) : (
                  <Button label="Not available in the app yet" full disabled onPress={() => {}} style={{ marginTop: 18 }} />
                )}
                <Text style={{ fontSize: 11, color: C.ink3, textAlign: 'center', marginTop: 8 }}>Starts when payment goes through · One-time charge, not a subscription</Text>
              </>
            ) : (
              <Card style={{ marginTop: 18 }}>
                <View testID="profile-boost-beta-off"><Sub>{BETA_PAID_OFF_COPY}</Sub></View>
              </Card>
            )}

          </>
        )}
        <View style={{ flexDirection: 'row', marginTop: 20 }}>
          <Button label="Back to profile" variant="outline" size="sm" onPress={() => { try { navigation.navigate('WebProfile' as any); } catch { /* no-op */ } }} />
        </View>
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  pack: { flex: 1, minWidth: 200, padding: 18, borderRadius: R.lg, backgroundColor: C.bg, borderWidth: 2, borderColor: C.lineLight },
  packActive: { borderColor: C.primary },
});
