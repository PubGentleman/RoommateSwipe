import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, Platform } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import {
  createProfileBoostCheckout, getMyProfileBoost, isProfileBoostLive, isSuperInterestLive, NATIVE_BUY_NOTE, type MyProfileBoost,
} from '../../services/profileBoostService';
import {
  PROFILE_BOOST_TIERS, PROFILE_BOOST_COPY, SUPER_INTEREST_PACKS, formatUsd,
} from '../../supabase/functions/_shared/renterMonetization.ts';
import { BOOST_TYPES, type BoostType } from '../../supabase/functions/_shared/boosts.ts';
import {
  createSuperInterestPackCheckout, getMySuperInterestBalance, superInterestBalanceLabel, type SuperInterestBalance,
} from '../../services/superInterestCreditsService';
import { C, R, Card, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';

/**
 * Renter "Boost your profile" (Errol, Dec 7 2026). Web only buys through Stripe Checkout.
 * Flags: RENTER_PROFILE_BOOST_ENABLED / SUPER_INTEREST_ENABLED (production default ON). Off -> "Coming soon".
 */
export default function WebProfileBoostScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const isRenter = (user as any)?.role === 'renter';
  const boostLive = isProfileBoostLive();
  const siLive = isSuperInterestLive();
  const native = Platform.OS !== 'web';

  const [pick, setPick] = useState<BoostType>('standard');
  const [mine, setMine] = useState<MyProfileBoost | null>(null);
  const [si, setSi] = useState<SuperInterestBalance | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user?.id || !isRenter) return;
    const [b, s] = await Promise.all([getMyProfileBoost(), getMySuperInterestBalance()]);
    setMine(b);
    setSi(s);
  }, [user?.id, isRenter]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://rhomeapp.io';

  const buyBoost = async () => {
    if (!user?.id || busy) return;
    if (!boostLive) { notify('Profile boosts are coming soon.'); return; }
    if (native) { notify(NATIVE_BUY_NOTE); return; }
    const tier = PROFILE_BOOST_TIERS[pick];
    const ok = await confirmAction(`Buy a ${tier.durationText} profile boost for ${formatUsd(tier.cents)}? You'll be redirected to Stripe.`);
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

  const buySi = async (packId: string) => {
    if (!user?.id || busy) return;
    if (!siLive) { notify('Super Interests are coming soon.'); return; }
    if (native) { notify(NATIVE_BUY_NOTE); return; }
    const pack = SUPER_INTEREST_PACKS[packId];
    const ok = await confirmAction(`Buy ${pack.stripeName} for ${formatUsd(pack.cents)}? You'll be redirected to Stripe.`);
    if (!ok) return;
    setBusy(packId);
    try {
      const url = await createSuperInterestPackCheckout(packId,
        `${origin}/payment/success?kind=super_interest_pack&packId=${encodeURIComponent(packId)}`,
        `${origin}/profile/boost?canceled=1`);
      window.location.href = url;
    } catch (e: any) {
      notify(`Could not start checkout: ${e?.message || 'unknown error'}`);
      setBusy(null);
    }
  };

  const boostedUntil = mine?.isBoosted && mine.expiresAt ? new Date(mine.expiresAt) : null;

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 28, paddingBottom: 80, maxWidth: 920, width: '100%', alignSelf: 'center' }}>
        <H2>Boost your profile</H2>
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
                  <Feather name="zap" size={18} color={C.primary} />
                  <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink }}>Your profile is boosted</Text>
                </View>
                <Sub style={{ marginTop: 6 }}>Until {boostedUntil.toLocaleString()}. Buying again adds time to the end.</Sub>
              </Card>
            ) : null}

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
            {boostLive && !native ? (
              <Button label={busy === 'boost' ? 'Opening checkout…' : `Boost my profile · ${formatUsd(PROFILE_BOOST_TIERS[pick].cents)}`} full onPress={buyBoost} disabled={!!busy} style={{ marginTop: 18 }} />
            ) : (
              <Button label={boostLive ? 'Buy on rhomeapp.io' : 'Coming soon'} full disabled onPress={() => {}} style={{ marginTop: 18 }} />
            )}
            <Text style={{ fontSize: 11, color: C.ink3, textAlign: 'center', marginTop: 8 }}>Starts when payment goes through · One-time charge, not a subscription</Text>

            <Card style={{ marginTop: 28 }}>
              <H3>Super Interests</H3>
              <Sub style={{ marginTop: 6 }}>
                Every renter gets 1 free Super Interest per week. Plus includes 5 per month; Elite is unlimited.
              </Sub>
              {si ? <Sub style={{ marginTop: 6 }}>You have: {superInterestBalanceLabel(si)}</Sub> : null}
              <View style={{ flexDirection: 'row', gap: 14, flexWrap: 'wrap', marginTop: 14 }}>
                {Object.values(SUPER_INTEREST_PACKS).map((p) => (
                  <View key={p.id} style={s.pack}>
                    <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink }}>{p.stripeName}</Text>
                    <Text style={{ fontSize: 24, fontWeight: '900', color: C.ink, marginTop: 8 }}>{formatUsd(p.cents)}</Text>
                    {siLive && !native ? (
                      <Button label={busy === p.id ? 'Opening…' : 'Buy'} size="sm" onPress={() => buySi(p.id)} disabled={!!busy} style={{ marginTop: 10 }} />
                    ) : (
                      <Button label={siLive ? 'Buy on rhomeapp.io' : 'Coming soon'} size="sm" disabled onPress={() => {}} style={{ marginTop: 10 }} />
                    )}
                  </View>
                ))}
              </View>
            </Card>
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
