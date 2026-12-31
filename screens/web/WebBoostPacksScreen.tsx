import { BOOST_EXPLAINER_LISTING, PAID_BOOST_PACKS_NOTE } from '../../constants/boostVsSuperCopy';
import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { BOOST_PACKS } from '../../utils/hostPricing';
import { createBoostPackCheckoutSession } from '../../services/paymentService';
import { canPurchaseBoost } from '../../services/listingBoostService';
import { TOP_UPS_ENABLED } from '../../services/topUpService';
import { useMonetizationFlags } from '../../hooks/useMonetizationFlags';
import { BOOST_TIERS } from '../../supabase/functions/_shared/boosts.ts';
import { C, R, Button, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';

type BoostType = 'quick' | 'standard' | 'extended';

const TIERS: { id: BoostType; name: string; durationLabel: string; features: string; popular?: boolean }[] = [
  // Durations from the shared catalog: 24 hours / 3 days / 7 days (Errol, Dec 7 2026).
  { id: 'quick',    name: 'Quick',    durationLabel: BOOST_TIERS.quick.durationText, features: 'Top of renter search' },
  { id: 'standard', name: 'Standard', durationLabel: BOOST_TIERS.standard.durationText, features: 'Top of search + Featured badge', popular: true },
  { id: 'extended', name: 'Extended', durationLabel: BOOST_TIERS.extended.durationText, features: 'Top of search + Featured badge' },
];

const STEPS = [
  { num: '1', text: 'Pick a tier — choose how long your boost runs' },
  // Pass 12 style: while top-ups are off, step 2 must not tell hosts to buy credits.
  { num: '2', text: TOP_UPS_ENABLED ? 'Buy credits — bigger packs save you more per boost' : 'Boost packs: ' + PAID_BOOST_PACKS_NOTE },
  { num: '3', text: 'Apply to any listing — from the Boosts page when ready' },
];

export default function WebBoostPacksScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const monetization = useMonetizationFlags();
  const paidBoostLive = TOP_UPS_ENABLED && monetization.listingBoostLive;
  const [busyPackId, setBusyPackId] = useState<string | null>(null);
  const [activeTier, setActiveTier] = useState<BoostType>('quick');

  const onBuy = async (boostType: BoostType, pack: any) => {
    if (!paidBoostLive) { notify(PAID_BOOST_PACKS_NOTE); return; }
    if (!user?.id) { notify('Please sign in to purchase'); return; }
    if (!canPurchaseBoost(user as any)) { notify('Boosts are for host accounts.'); return; }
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

  const activePacks = BOOST_PACKS[activeTier];

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, paddingBottom: 80, maxWidth: 980, width: '100%', alignSelf: 'center' }}>
        {/* Page header */}
        <View style={{ marginBottom: 28 }}>
          <Text style={{ fontSize: 28, fontWeight: '800', color: C.ink, letterSpacing: -0.5 }}>Boost Credits</Text>
          <Text style={{ fontSize: 14, lineHeight: 20, fontWeight: '400', color: '#4B5563', marginTop: 8, marginBottom: 8 }}>{BOOST_EXPLAINER_LISTING}</Text>
          {!paidBoostLive ? <Text testID="paid-boost-packs-note" style={{ fontSize: 14, lineHeight: 20, fontWeight: '600', color: '#111111', marginTop: 4 }}>{PAID_BOOST_PACKS_NOTE}</Text> : null}
          <Text style={{ fontSize: 15, color: C.ink3, marginTop: 6, lineHeight: 22 }}>
            Stock up on credits, then apply them to any listing. Credits never expire.
          </Text>
        </View>

        {/* How it works strip */}
        <View style={s.howStrip}>
          {STEPS.map(step => (
            <View key={step.num} style={s.howStep}>
              <View style={s.stepNum}><Text style={s.stepNumText}>{step.num}</Text></View>
              <Text style={s.stepText}>{step.text}</Text>
            </View>
          ))}
        </View>

        {/* Tier tabs */}
        <View style={s.tierTabs}>
          {TIERS.map(tier => {
            const active = activeTier === tier.id;
            return (
              <Pressable
                key={tier.id}
                onPress={() => setActiveTier(tier.id)}
                style={[s.tierTab, active && s.tierTabActive]}
              >
                <Text style={[s.tierName, active && s.tierNameActive]}>{tier.name}</Text>
                <Text style={s.tierMeta}>{tier.durationLabel} · {tier.features}</Text>
                {tier.popular ? (
                  <View style={s.tierBadge}><Text style={s.tierBadgeText}>Most Popular</Text></View>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        {/* Pack grid */}
        <View style={s.packGrid}>
          {activePacks.map((pack: any) => {
            const busy = busyPackId === pack.id;
            const isPopular = pack.badge === 'Popular';
            const isBest = pack.badge === 'Best Value';
            const highlighted = isPopular || isBest;
            return (
              <View
                key={pack.id}
                style={[
                  s.packCard,
                  isPopular && s.packCardPopular,
                  isBest && s.packCardBest,
                ]}
              >
                {pack.badge ? (
                  <View style={[s.packBadge, isBest ? s.packBadgeBest : s.packBadgePopular]}>
                    <Text style={s.packBadgeText}>{pack.badge === 'Popular' ? 'Most Popular' : pack.badge}</Text>
                  </View>
                ) : null}
                <Text style={s.packQty}>{pack.quantity}</Text>
                <Text style={s.packQtyLabel}>credit{pack.quantity === 1 ? '' : 's'}</Text>
                <View style={s.packDivider} />
                {TOP_UPS_ENABLED ? (
                  <>
                    <Text style={s.packPrice}>${pack.totalPrice.toFixed(2)}</Text>
                    <Text style={s.packUnit}>${pack.pricePerBoost.toFixed(2)} / boost</Text>
                  </>
                ) : (
                  <Text style={{ fontSize: 14, lineHeight: 20, fontWeight: '600', color: '#4B5563' }}>{PAID_BOOST_PACKS_NOTE}</Text>
                )}
                {TOP_UPS_ENABLED && pack.discount > 0 ? (
                  <View style={s.packSave}>
                    <Text style={s.packSaveText}>Save {pack.discount}%</Text>
                  </View>
                ) : <View style={[s.packSave, { backgroundColor: 'transparent' }]}><Text style={[s.packSaveText, { color: 'transparent' }]}>—</Text></View>}
                <Button
                  label={!paidBoostLive ? 'Coming soon' : busy ? 'Opening Stripe…' : 'Buy'}
                  full
                  size="sm"
                  variant={highlighted ? 'primary' : 'outline'}
                  onPress={() => onBuy(activeTier, pack)}
                  disabled={!TOP_UPS_ENABLED || !paidBoostLive || busy}
                  style={{ marginTop: 14 }}
                />
              </View>
            );
          })}
        </View>

        {/* Comparison callout */}
        <View style={s.compareBar}>
          <View style={s.compareIcon}>
            <Feather name="trending-up" size={20} color={C.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 14, fontWeight: '600', color: C.ink }}>
              Longer boosts cost less per day
            </Text>
            <Text style={{ fontSize: 13, color: C.ink3, marginTop: 2, lineHeight: 18 }}>
              A 7-day Extended boost keeps your listing at the top of renter search for a full week.
            </Text>
          </View>
        </View>

        {/* Footer info bar */}
        <View style={s.footerInfo}>
          <Feather name="info" size={16} color={C.ink3} />
          <Text style={{ fontSize: 13, color: C.ink2, flex: 1 }}>
            {TOP_UPS_ENABLED ? "After payment, credits land in your account automatically. Apply them from any listing's Boost button." : PAID_BOOST_PACKS_NOTE + " Apply any credits you already have from a listing's Boost button."}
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
  // How it works
  howStrip: {
    flexDirection: 'row',
    gap: 16,
    marginBottom: 32,
    flexWrap: 'wrap',
  },
  howStep: {
    flex: 1,
    minWidth: 220,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 16,
    backgroundColor: C.bg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.lineLight,
  },
  stepNum: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255,107,107,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumText: { fontSize: 13, fontWeight: '700', color: C.primary },
  stepText: { flex: 1, fontSize: 13, color: C.ink2, lineHeight: 20 },

  // Tier tabs
  tierTabs: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 28,
    flexWrap: 'wrap',
  },
  tierTab: {
    flex: 1,
    minWidth: 180,
    padding: 16,
    backgroundColor: C.bg,
    borderWidth: 2,
    borderColor: C.lineLight,
    borderRadius: 14,
    alignItems: 'center',
    position: 'relative',
  },
  tierTabActive: {
    borderColor: C.primary,
    backgroundColor: 'rgba(255,107,107,0.04)',
  },
  tierName: { fontSize: 16, fontWeight: '700', color: C.ink },
  tierNameActive: { color: C.primary },
  tierMeta: { fontSize: 12, color: C.ink3, marginTop: 4, textAlign: 'center' },
  tierBadge: {
    marginTop: 8,
    backgroundColor: C.primary,
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 99,
  },
  tierBadgeText: { fontSize: 10, fontWeight: '700', color: '#fff', letterSpacing: 0.3 },

  // Pack grid (4-column on web)
  packGrid: {
    flexDirection: 'row',
    gap: 16,
    flexWrap: 'wrap',
  },
  packCard: {
    flex: 1,
    minWidth: 180,
    padding: 24,
    paddingTop: 28,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: C.lineLight,
    backgroundColor: C.bg,
    alignItems: 'center',
    position: 'relative',
  },
  packCardPopular: { borderColor: C.primary },
  packCardBest: { borderColor: '#3ECF8E' },
  packBadge: {
    position: 'absolute',
    top: -12,
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 99,
  },
  packBadgePopular: { backgroundColor: C.primary },
  packBadgeBest: { backgroundColor: '#3ECF8E' },
  packBadgeText: { fontSize: 11, fontWeight: '700', color: '#fff', letterSpacing: 0.3 },
  packQty: { fontSize: 42, fontWeight: '900', color: C.ink, lineHeight: 44 },
  packQtyLabel: { fontSize: 13, color: C.ink3, fontWeight: '500', marginTop: 2 },
  packDivider: { width: 40, height: 2, backgroundColor: C.lineLight, borderRadius: 2, marginVertical: 14 },
  packPrice: { fontSize: 26, fontWeight: '800', color: C.ink },
  packUnit: { fontSize: 12, color: C.ink3, marginTop: 2 },
  packSave: {
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 3,
    backgroundColor: 'rgba(62,207,142,0.1)',
    borderRadius: 99,
  },
  packSaveText: { fontSize: 12, fontWeight: '600', color: '#3ECF8E' },

  // Comparison callout
  compareBar: {
    marginTop: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    padding: 20,
    backgroundColor: C.bg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.lineLight,
  },
  compareIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: 'rgba(255,107,107,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Footer info
  footerInfo: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    paddingHorizontal: 18,
    backgroundColor: C.bg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.lineLight,
  },
});
