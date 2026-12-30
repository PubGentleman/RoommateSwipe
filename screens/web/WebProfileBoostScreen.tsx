import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, Platform } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import {
  createProfileBoostCheckout, getMyProfileBoost, NATIVE_BUY_NOTE, type MyProfileBoost,
} from '../../services/profileBoostService';
import { useMonetizationFlags, BETA_PAID_OFF_COPY } from '../../hooks/useMonetizationFlags';
import {
  PROFILE_BOOST_TIERS, PROFILE_BOOST_COPY, SUPER_INTEREST_PACKS, formatUsd,
  RENTER_DAY_PASS, RENTER_DAY_PASS_INCLUDES, MESSAGE_CREDIT_PACKS, MESSAGE_CREDIT_SUMMARY, ONE_TIME_CHARGE_LABEL,
  renterDayPassEnabled, messageCreditsEnabled,
} from '../../supabase/functions/_shared/renterMonetization.ts';
import {
  createDayPassCheckout, createMessageCreditCheckout, getMyRenterAddons, passTimeLeftLabel, type RenterAddons,
} from '../../services/renterAddonsService';
import { BOOST_TYPES, type BoostType } from '../../supabase/functions/_shared/boosts.ts';
import {
  createSuperInterestPackCheckout, getMySuperInterestBalance, superInterestBalanceLabel, type SuperInterestBalance,
} from '../../services/superInterestCreditsService';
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
  const siLive = monetization.superInterestLive;
  const native = Platform.OS !== 'web';

  const [pick, setPick] = useState<BoostType>('standard');
  const [mine, setMine] = useState<MyProfileBoost | null>(null);
  const [si, setSi] = useState<SuperInterestBalance | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [addons, setAddons] = useState<RenterAddons | null>(null);
  // Dec 24 2026: both default OFF for the beta; when off, the card (and its buy buttons) is not shown at all.
  const passLive = renterDayPassEnabled();
  const creditsLive = messageCreditsEnabled();

  const load = useCallback(async () => {
    if (!user?.id || !isRenter) return;
    const [b, s, a] = await Promise.all([getMyProfileBoost(), getMySuperInterestBalance(), getMyRenterAddons()]);
    setMine(b);
    setSi(s);
    setAddons(a);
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

  const buySi = async (packId: string) => {
    if (!user?.id || busy) return;
    if (!siLive) { notify('Super messages are coming soon.'); return; }
    if (native) { notify(NATIVE_BUY_NOTE); return; }
    const pack = SUPER_INTEREST_PACKS[packId];
    const ok = await confirmAction(`Buy ${pack.stripeName} for ${formatUsd(pack.cents)}? ${ONE_TIME_CHARGE_LABEL}. You'll be redirected to Stripe.`);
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

  const buyPass = async () => {
    if (!user?.id || busy) return;
    if (!passLive) { notify('The 24-Hour Pass is not on sale right now.'); return; }
    if (native) { notify(NATIVE_BUY_NOTE); return; }
    const ok = await confirmAction(
      `Buy the ${RENTER_DAY_PASS.stripeName} for ${formatUsd(RENTER_DAY_PASS.cents)}?\n\nIncludes, for ${RENTER_DAY_PASS.hours} hours from purchase:\n- ${RENTER_DAY_PASS_INCLUDES.join('\n- ')}\n\n${ONE_TIME_CHARGE_LABEL}. You'll be redirected to Stripe.`,
    );
    if (!ok) return;
    setBusy('pass');
    try {
      const url = await createDayPassCheckout(`${origin}/payment/success?kind=day_pass`, `${origin}/profile/boost?canceled=1`);
      window.location.href = url;
    } catch (e: any) {
      notify(`Could not start checkout: ${e?.message || 'unknown error'}`);
      setBusy(null);
    }
  };

  const buyCredits = async (packId: string) => {
    if (!user?.id || busy) return;
    if (!creditsLive) { notify('Message credits are not on sale right now.'); return; }
    if (native) { notify(NATIVE_BUY_NOTE); return; }
    const pack = MESSAGE_CREDIT_PACKS[packId];
    const ok = await confirmAction(`Buy ${pack.stripeName} for ${formatUsd(pack.cents)}?\n\n${MESSAGE_CREDIT_SUMMARY}\n\n${ONE_TIME_CHARGE_LABEL}. You'll be redirected to Stripe.`);
    if (!ok) return;
    setBusy(packId);
    try {
      const url = await createMessageCreditCheckout(packId,
        `${origin}/payment/success?kind=message_credit&packId=${encodeURIComponent(packId)}`,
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
                  <Button label={busy === 'boost' ? 'Opening checkout…' : `Boost my profile · ${formatUsd(PROFILE_BOOST_TIERS[pick].cents)}`} full onPress={buyBoost} disabled={!!busy} style={{ marginTop: 18 }} />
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

            <Card style={{ marginTop: 28 }}>
              <H3>Super messages</H3>
              <Sub style={{ marginTop: 6 }}>
                Super messages are free during beta: every renter and host can send up to 5 a day (2 a day during the first 24 hours of a new account). Planned paid options — Free during beta · Coming soon: Plus $14.99/mo (3 a week), Elite $29.99/mo (7 a week), and packs of 3 for $2.99 or 10 for $7.99.
              </Sub>
              {si ? <Sub style={{ marginTop: 6 }}>You have: {superInterestBalanceLabel(si)}{addons?.passActive && addons.passSuperInterestsLeft > 0 ? ` + ${addons.passSuperInterestsLeft} from your 24-Hour Pass` : ''}</Sub> : null}
              {siLive ? (
                <>
                  <View style={{ flexDirection: 'row', gap: 14, flexWrap: 'wrap', marginTop: 14 }}>
                    {Object.values(SUPER_INTEREST_PACKS).map((p) => (
                      <View key={p.id} style={s.pack}>
                        <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink }}>{p.stripeName}</Text>
                        <Text style={{ fontSize: 24, fontWeight: '900', color: C.ink, marginTop: 8 }}>{formatUsd(p.cents)}</Text>
                        {!native ? (
                          <Button label={busy === p.id ? 'Opening…' : 'Buy'} size="sm" onPress={() => buySi(p.id)} disabled={!!busy} style={{ marginTop: 10 }} />
                        ) : (
                          <Button label="Not available in the app yet" size="sm" disabled onPress={() => {}} style={{ marginTop: 10 }} />
                        )}
                      </View>
                    ))}
                  </View>
                  <Text style={{ fontSize: 11, color: C.ink3, textAlign: 'center', marginTop: 10 }}>{ONE_TIME_CHARGE_LABEL}</Text>
                </>
              ) : (
                <Sub style={{ marginTop: 10 }} testID="super-interest-beta-off">{BETA_PAID_OFF_COPY}</Sub>
              )}
            </Card>

            {passLive ? (
            <Card style={{ marginTop: 28 }}>
              <View testID="day-pass-card" />
              <H3>{RENTER_DAY_PASS.stripeName} · {formatUsd(RENTER_DAY_PASS.cents)}</H3>
              <Sub style={{ marginTop: 6 }}>For {RENTER_DAY_PASS.hours} hours from purchase you get:</Sub>
              {RENTER_DAY_PASS_INCLUDES.map((line) => (
                <View key={line} style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                  <Feather name="check" size={14} color={C.success} style={{ marginTop: 3 }} />
                  <Text style={{ fontSize: 13, color: C.ink2, flex: 1 }}>{line}</Text>
                </View>
              ))}
              <Sub style={{ marginTop: 6, fontSize: 12 }}>Block and report rules still apply. A pass bought while one is active adds another {RENTER_DAY_PASS.hours} hours.</Sub>
              {addons?.passActive ? (
                <Sub style={{ marginTop: 10, color: C.ink }} testID="day-pass-status">
                  Your pass: {passTimeLeftLabel(addons.passSecondsLeft)} · {addons.passSuperInterestsLeft} Super messages · {addons.passConversationsLeft} new conversations left
                </Sub>
              ) : null}
              {passLive && !native ? (
                <Button label={busy === 'pass' ? 'Opening checkout…' : `Get the 24-Hour Pass · ${formatUsd(RENTER_DAY_PASS.cents)}`} full onPress={buyPass} disabled={!!busy} style={{ marginTop: 14 }} />
              ) : (
                <Button label={passLive ? 'Not available in the app yet' : 'Not on sale right now'} full disabled onPress={() => {}} style={{ marginTop: 14 }} />
              )}
              <Text style={{ fontSize: 11, color: C.ink3, textAlign: 'center', marginTop: 8 }}>{ONE_TIME_CHARGE_LABEL}</Text>
            </Card>
            ) : null}

            {creditsLive ? (
            <Card style={{ marginTop: 28 }}>
              <View testID="message-credits-card" />
              <H3>Message credits</H3>
              <Sub style={{ marginTop: 6 }}>{MESSAGE_CREDIT_SUMMARY}</Sub>
              {addons ? <Sub style={{ marginTop: 6 }} testID="message-credit-balance">You have: {addons.messageCredits} message credit{addons.messageCredits === 1 ? '' : 's'}</Sub> : null}
              <View style={{ flexDirection: 'row', gap: 14, flexWrap: 'wrap', marginTop: 14 }}>
                {Object.values(MESSAGE_CREDIT_PACKS).map((p) => (
                  <View key={p.id} style={s.pack}>
                    <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink }}>{p.stripeName}</Text>
                    <Text style={{ fontSize: 24, fontWeight: '900', color: C.ink, marginTop: 8 }}>{formatUsd(p.cents)}</Text>
                    {creditsLive && !native ? (
                      <Button label={busy === p.id ? 'Opening…' : 'Buy'} size="sm" onPress={() => buyCredits(p.id)} disabled={!!busy} style={{ marginTop: 10 }} />
                    ) : (
                      <Button label={creditsLive ? 'Not available in the app yet' : 'Not on sale right now'} size="sm" disabled onPress={() => {}} style={{ marginTop: 10 }} />
                    )}
                  </View>
                ))}
              </View>
              <Text style={{ fontSize: 11, color: C.ink3, textAlign: 'center', marginTop: 10 }}>{ONE_TIME_CHARGE_LABEL}</Text>
            </Card>
            ) : null}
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
