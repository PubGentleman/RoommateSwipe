import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { BOOST_PACKS } from '../../utils/hostPricing';
import { createBoostPackCheckoutSession } from '../../services/paymentService';
import { C, R, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';

type BoostType = 'quick' | 'standard' | 'extended';

const TIERS: { id: BoostType; name: string; tagline: string; durationLabel: string; impressions: string }[] = [
  { id: 'quick',    name: 'Quick',    tagline: 'Top of search for 6 hours',                          durationLabel: '6 hours',  impressions: '+150%' },
  { id: 'standard', name: 'Standard', tagline: 'Featured badge + impression tracking for 12 hours',   durationLabel: '12 hours', impressions: '+250%' },
  { id: 'extended', name: 'Extended', tagline: 'Top Picks placement + analytics for 24 hours',        durationLabel: '24 hours', impressions: '+400%' },
];

export default function WebBoostPacksScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [busyPackId, setBusyPackId] = useState<string | null>(null);

  const onBuy = async (boostType: BoostType, pack: any) => {
    if (!user?.id) { notify('Please sign in to purchase'); return; }
    if (Platform.OS !== 'web') { notify('Open this on the web to complete checkout.'); return; }
    const ok = await confirmAction(`Buy ${pack.label} for $${pack.totalPrice.toFixed(2)}? You'll be redirected to Stripe.`);
    if (!ok) return;

    setBusyPackId(pack.id);
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://rhomeapp.io';
      const successUrl = `${origin}/payment/success?kind=boost_pack&packId=${encodeURIComponent(pack.id)}`;
      const cancelUrl = `${origin}/host/boosts/packs?canceled=1`;
      const { url } = await createBoostPackCheckoutSession({
        packId: pack.id,
        boostType,
        quantity: pack.quantity,
        totalCents: Math.round(pack.totalPrice * 100),
        label: pack.label,
        successUrl,
        cancelUrl,
      });
      if (typeof window !== 'undefined' && url) {
        window.location.href = url;
      } else {
        notify('Could not open checkout');
        setBusyPackId(null);
      }
    } catch (e: any) {
      console.warn('[WebBoostPacks] checkout failed', e?.message || e);
      notify(`Could not start checkout: ${e?.message || 'unknown error'}`);
      setBusyPackId(null);
    }
  };

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
        <H2>Buy boost credits</H2>
        <Sub>Stock up on credits, then apply them to any listing from the Boosts page.</Sub>

        <Card style={{ marginTop: 16 }}>
          <H3>How it works</H3>
          <Text style={{ fontSize: 14, color: C.ink2, lineHeight: 22, marginTop: 8 }}>
            Each credit boosts a single listing for the duration of its tier. Bigger packs unlock per-credit discounts. Credits never expire.
          </Text>
        </Card>

        {TIERS.map(tier => {
          const packs = BOOST_PACKS[tier.id];
          return (
            <View key={tier.id} style={{ marginTop: 28 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 12, marginBottom: 4 }}>
                <H3>{tier.name} boost</H3>
                <Badge variant="info">{tier.durationLabel}</Badge>
                <Badge variant="success">{tier.impressions} impressions</Badge>
              </View>
              <Sub>{tier.tagline}</Sub>

              <View style={{ flexDirection: 'row', gap: 14, flexWrap: 'wrap', marginTop: 12 }}>
                {packs.map((pack: any) => {
                  const busy = busyPackId === pack.id;
                  return (
                    <View key={pack.id} style={s.packCard}>
                      {pack.badge ? (
                        <View style={s.packBadge}><Text style={s.packBadgeText}>{pack.badge}</Text></View>
                      ) : null}
                      <Text style={s.packQty}>{pack.quantity}</Text>
                      <Text style={s.packQtyLabel}>credit{pack.quantity === 1 ? '' : 's'}</Text>
                      <View style={s.divider} />
                      <Text style={s.packPrice}>${pack.totalPrice.toFixed(2)}</Text>
                      <Text style={s.packUnit}>${pack.pricePerBoost.toFixed(2)} each</Text>
                      {pack.discount > 0 ? (
                        <View style={{ marginTop: 6 }}>
                          <Badge variant="success">Save {pack.discount}%</Badge>
                        </View>
                      ) : <View style={{ height: 26, marginTop: 6 }} />}
                      <Button
                        label={busy ? 'Opening Stripe…' : 'Buy'}
                        full
                        size="sm"
                        onPress={() => onBuy(tier.id, pack)}
                        disabled={busy}
                        style={{ marginTop: 12 }}
                      />
                    </View>
                  );
                })}
              </View>
            </View>
          );
        })}

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 32, padding: 14, backgroundColor: C.bg2, borderRadius: R.md }}>
          <Feather name="info" size={16} color={C.ink3} />
          <Text style={{ fontSize: 13, color: C.ink2, flex: 1 }}>
            After payment, credits land in your account automatically. Apply them from any listing's Boost button.
          </Text>
          <Pressable onPress={() => { try { navigation.navigate('WebBoostManagement' as any); } catch { /* no-op */ } }}>
            <Text style={{ fontSize: 13, color: C.primary, fontWeight: '600' }}>Back to Boosts</Text>
          </Pressable>
        </View>
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  packCard: {
    width: 190,
    padding: 18,
    borderRadius: R.md,
    borderWidth: 1,
    borderColor: C.lineLight,
    backgroundColor: C.bg,
    alignItems: 'center',
    position: 'relative',
  },
  packBadge: {
    position: 'absolute',
    top: -10,
    backgroundColor: C.primary,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  packBadgeText: { fontSize: 11, fontWeight: '700', color: '#fff', letterSpacing: 0.3 },
  packQty: { fontSize: 36, fontWeight: '900', color: C.ink, marginTop: 6 },
  packQtyLabel: { fontSize: 12, color: C.ink3, marginTop: -2 },
  divider: { width: '100%', height: 1, backgroundColor: C.lineLight, marginVertical: 12 },
  packPrice: { fontSize: 22, fontWeight: '800', color: C.ink },
  packUnit: { fontSize: 12, color: C.ink3, marginTop: 2 },
});
