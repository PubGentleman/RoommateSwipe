import { PAID_BOOST_PACKS_NOTE } from '../../constants/boostVsSuperCopy';
import { BoostedBadge } from '../../components/boost/BoostKit';
import { BOOST_EXPLAINER_LISTING } from '../../constants/boostVsSuperCopy';
import React, { useCallback, useRef, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, ActivityIndicator, Platform } from 'react-native';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { Feather } from '@expo/vector-icons';
import { getListing } from '../../services/listingService';
import { activateListingBoost, getMyBoostBalance, getActiveBoostCount, maxSimultaneousBoosts, canPurchaseBoost, boostedUntil, type BoostBalance } from '../../services/listingBoostService';
import { createBoostCheckoutSession } from '../../services/paymentService';
import { TOP_UPS_ENABLED } from '../../services/topUpService';
import { useMonetizationFlags } from '../../hooks/useMonetizationFlags';
import { BOOST_TIERS, BOOST_TYPES, formatCents, type BoostType } from '../../supabase/functions/_shared/boosts.ts';
import { type HostPlan } from '../../constants/planLimits';
import { C, R, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';

// Durations / prices from the shared catalog: 24 hours $2.99, 3 days $4.99, 7 days $7.99 (Errol, Dec 7 2026).
const PACK_DESC: Record<BoostType, string> = {
  quick: 'Top of renter search for 24 hours',
  standard: 'Top of renter search + Featured badge for 3 days',
  extended: 'Top of renter search + Featured badge for 7 days',
};
export const BOOST_SCREEN_PACKS = BOOST_TYPES.map((id) => ({
  id, name: BOOST_TIERS[id].label.replace(/^./, (c) => c.toUpperCase()), desc: PACK_DESC[id],
  durationHours: BOOST_TIERS[id].hours, cents: BOOST_TIERS[id].cents,
}));
/** Free monthly boosts are 24-hour boosts (pricing.ts freeBoostHours: 24). */
const FREE_BOOST_TYPE: BoostType = 'quick';

export default function WebListingBoostScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user, getHostPlan } = useAuth();
  const listingId: string | undefined = route?.params?.listingId;

  const [pick, setPick] = useState<BoostType>('standard');
  const [listing, setListing] = useState<any>(null);
  const [balance, setBalance] = useState<BoostBalance | null>(null);
  const [activeBoostCount, setActiveBoostCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reqIdRef = useRef(0);

  const hostPlan = (getHostPlan ? getHostPlan() : 'free') as HostPlan;
  // Any host can buy boosts (free plan included). No paid-plan gate.
  const monetization = useMonetizationFlags();
  const paidBoostLive = TOP_UPS_ENABLED && monetization.listingBoostLive;
  const canBuy = canPurchaseBoost(user as any);
  const credits = balance ? { quick: balance.quick, standard: balance.standard, extended: balance.extended } : null;

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const myReq = ++reqIdRef.current;
    setError(null);
    try {
      const [l, b, boostCount] = await Promise.all([
        listingId ? getListing(listingId).catch(() => null) : Promise.resolve(null),
        getMyBoostBalance(),
        getActiveBoostCount(user.id),
      ]);
      if (myReq !== reqIdRef.current) return;
      setListing(l);
      setBalance(b);
      setActiveBoostCount(boostCount);
    } catch (e: any) {
      console.warn('[WebListingBoost] load failed', e?.message || e);
      if (myReq === reqIdRef.current) setError(e?.message || 'Could not load listing');
    } finally {
      if (myReq === reqIdRef.current) setLoading(false);
    }
  }, [user?.id, listingId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const priceForPack = (id: BoostType) => BOOST_TIERS[id].cents / 100;

  // Real columns (boost_active / boost_expires_at); getListing returns the raw row.
  const boostedUntilMs = boostedUntil(listing);
  const isBoostedNow = boostedUntilMs > 0;
  const maxSimultaneous = maxSimultaneousBoosts(hostPlan);
  const boostsExcludingThis = isBoostedNow ? Math.max(0, activeBoostCount - 1) : activeBoostCount;
  const hasReachedBoostLimit = maxSimultaneous > 0 && boostsExcludingThis >= maxSimultaneous;
  const boostedRemainingLabel = (() => {
    if (!isBoostedNow) return '';
    const diff = boostedUntilMs - Date.now();
    const hours = Math.floor(diff / 3_600_000);
    const minutes = Math.floor((diff % 3_600_000) / 60_000);
    if (hours > 24) return `${Math.floor(hours / 24)}d ${hours % 24}h remaining`;
    if (hours > 0) return `${hours}h ${minutes}m remaining`;
    return `${minutes}m remaining`;
  })();
  const limitMsg = `You've reached your plan's limit of ${maxSimultaneous} simultaneous boost${maxSimultaneous === 1 ? '' : 's'}. Upgrade or wait for a boost to expire.`;

  const runServerBoost = async (type: BoostType, source: 'credit' | 'free') => {
    setBusy(true);
    try {
      const r = await activateListingBoost(listingId!, type, source);
      if (!r.ok) { notify(`Could not activate boost: ${r.message}`); return; }
      notify(source === 'free' ? 'Free boost activated' : 'Boost activated');
      await load();
      try { navigation.goBack(); } catch { /* no-op */ }
    } catch (e: any) {
      console.warn('[WebListingBoost] boost failed', e?.message || e);
      notify(`Could not activate boost: ${e?.message || 'unknown error'}`);
    } finally {
      setBusy(false);
    }
  };

  const onUseFreeBoost = async () => {
    if (!user?.id || !listingId || !listing || busy || !balance) return;
    if (!canBuy) { notify('Boosts are for host accounts.'); return; }
    if (hasReachedBoostLimit) { notify(limitMsg); return; }
    if (balance.freeBoostsRemaining <= 0) return;
    const ok = await confirmAction(`Use 1 free ${BOOST_TIERS[FREE_BOOST_TYPE].label}? (${balance.freeBoostsRemaining} remaining)`);
    if (!ok) return;
    await runServerBoost(FREE_BOOST_TYPE, 'free');
  };

  const onConfirm = async () => {
    if (!user?.id || !listingId || !listing || busy) return;
    if (!canBuy) { notify('Boosts are for host accounts.'); return; }
    if (hasReachedBoostLimit) { notify(limitMsg); return; }
    const remaining = credits?.[pick] ?? 0;
    if (remaining > 0) {
      const ok = await confirmAction(`Use 1 ${BOOST_TIERS[pick].label} credit? (${remaining} remaining)`);
      if (!ok) return;
      await runServerBoost(pick, 'credit');
      return;
    }

    if (!paidBoostLive) {
      notify(PAID_BOOST_PACKS_NOTE);
      return;
    }
    if (Platform.OS !== 'web') {
      notify('Open this on the web to complete checkout.');
      return;
    }
    const ok = await confirmAction(`Buy a ${BOOST_TIERS[pick].label} for ${formatCents(BOOST_TIERS[pick].cents)}? You'll be redirected to Stripe.`);
    if (!ok) return;

    setBusy(true);
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://rhomeapp.io';
      const successUrl = `${origin}/payment/success?kind=boost&listingId=${encodeURIComponent(listingId)}`;
      const cancelUrl = `${origin}/host/listings/${encodeURIComponent(listingId)}/boost?canceled=1`;
      const { url } = await createBoostCheckoutSession({
        boostType: pick,
        listingId,
        listingTitle: listing?.title || undefined,
        successUrl,
        cancelUrl,
      });
      if (typeof window !== 'undefined' && url) {
        window.location.href = url;
      } else {
        notify('Could not open checkout');
        setBusy(false);
      }
    } catch (e: any) {
      console.warn('[WebListingBoost] checkout failed', e?.message || e);
      notify(`Could not start checkout: ${e?.message || 'unknown error'}`);
      setBusy(false);
    }
  };

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 880, width: '100%', alignSelf: 'center' }}>
        <H2>Boost this listing</H2>
        <Text testID="listing-boost-explainer" style={{ fontSize: 14, lineHeight: 20, color: '#4B5563', marginTop: 6 }}>{BOOST_EXPLAINER_LISTING}</Text>
        <Sub>{listing?.title ? `${listing.title}${listing.neighborhood ? ` · ${listing.neighborhood}` : ''}` : 'Choose a boost to increase visibility'}</Sub>

        {error ? (
          <Card style={{ marginTop: 16, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}>
            <Text style={{ color: '#B91C1C', fontWeight: '600' }}>Couldn’t load boost options</Text>
            <Text style={{ color: '#B91C1C', marginTop: 4, fontSize: 13 }}>{error}</Text>
            <View style={{ flexDirection: 'row', marginTop: 12 }}><Button label="Retry" variant="outline" size="sm" onPress={() => load()} /></View>
          </Card>
        ) : null}

        {loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : !listingId ? (
          <Card style={{ marginTop: 16 }}>
            <H3 style={{ marginBottom: 6 }}>No listing selected</H3>
            <Sub>Open a listing from My Listings, then tap Boost.</Sub>
            <View style={{ flexDirection: 'row', marginTop: 12 }}>
              <Button label="Go to My Listings" variant="outline" onPress={() => { try { navigation.navigate('WebMyListings' as any); } catch { /* no-op */ } }} />
            </View>
          </Card>
        ) : (
          <>
            {isBoostedNow ? (
              <Card style={{ marginTop: 16 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <BoostedBadge msLeft={boostedUntilMs - Date.now()} />
                  <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink }}>This listing is boosted</Text>
                </View>
                <Text style={{ marginTop: 6, fontSize: 13, color: C.ink2 }}>{boostedRemainingLabel}</Text>
                <View style={{ flexDirection: 'row', marginTop: 12, gap: 8, flexWrap: 'wrap' }}>
                  <Button label="View performance" variant="outline" size="sm" onPress={() => { try { navigation.navigate('WebHostListingDetail' as any, { listingId }); } catch { /* no-op */ } }} />
                  <Button label="Back to listings" variant="outline" size="sm" onPress={() => { try { navigation.navigate('WebMyListings' as any); } catch { /* no-op */ } }} />
                </View>
              </Card>
            ) : null}

            {!canBuy ? (
              <Card style={{ marginTop: 16, borderColor: '#FCD34D', backgroundColor: '#FFFBEB' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Feather name="info" size={18} color="#B45309" />
                  <Text style={{ fontSize: 16, fontWeight: '800', color: '#78350F' }}>Boosts are for host accounts</Text>
                </View>
                <Text style={{ marginTop: 6, fontSize: 13, color: '#78350F' }}>Switch to your host account to boost a listing.</Text>
              </Card>
            ) : null}

            {hasReachedBoostLimit && !isBoostedNow ? (
              <Card style={{ marginTop: 16, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Feather name="alert-circle" size={18} color="#B91C1C" />
                  <Text style={{ fontSize: 16, fontWeight: '800', color: '#7F1D1D' }}>Boost limit reached</Text>
                </View>
                <Text style={{ marginTop: 6, fontSize: 13, color: '#7F1D1D' }}>
                  Your {hostPlan} plan allows {maxSimultaneous} simultaneous boost{maxSimultaneous === 1 ? '' : 's'}, and you currently have {boostsExcludingThis} active. Wait for one to expire or upgrade your plan.
                </Text>
                <View style={{ flexDirection: 'row', marginTop: 12, gap: 8, flexWrap: 'wrap' }}>
                  <Button label="Upgrade plan" variant="primary" size="sm" onPress={() => { try { navigation.navigate('WebHostSubscription' as any); } catch { /* no-op */ } }} />
                  <Button label="Manage boosts" variant="outline" size="sm" onPress={() => { try { navigation.navigate('WebBoostManagement' as any); } catch { /* no-op */ } }} />
                </View>
              </Card>
            ) : null}

            {balance && balance.freeBoostsRemaining > 0 && !isBoostedNow ? (
              <Card style={{ marginTop: 16, borderColor: '#86EFAC', backgroundColor: '#F0FDF4' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Feather name="gift" size={18} color="#047857" />
                  <Text style={{ fontSize: 16, fontWeight: '800', color: '#064E3B' }}>{balance.freeBoostsRemaining} free 24-hour boost{balance.freeBoostsRemaining === 1 ? '' : 's'} available</Text>
                </View>
                <Text style={{ marginTop: 6, fontSize: 13, color: '#065F46' }}>Included with your plan. Use one now without purchasing a pack.</Text>
                <View style={{ flexDirection: 'row', marginTop: 12 }}>
                  <Button label={busy ? 'Activating…' : 'Use free boost'} variant="primary" size="sm" onPress={onUseFreeBoost} />
                </View>
              </Card>
            ) : null}

            <Card style={{ marginTop: 16 }}>
              <H3>How boosts work</H3>
              <Text style={{ fontSize: 14, color: C.ink2, lineHeight: 22, marginTop: 8 }}>
                Boosted listings appear at the top of search results, in the For You feed, and to renters with matching criteria first.
              </Text>
              {credits ? (
                <View style={{ marginTop: 12, flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                  <Badge variant="info">Quick: {credits.quick}</Badge>
                  <Badge variant="info">Standard: {credits.standard}</Badge>
                  <Badge variant="info">Extended: {credits.extended}</Badge>
                </View>
              ) : null}
            </Card>

            <H3 style={{ marginTop: 24, marginBottom: 12 }}>Choose a boost</H3>
            <View style={{ flexDirection: 'row', gap: 14, flexWrap: 'wrap' }}>
              {BOOST_SCREEN_PACKS.map(p => {
                const active = pick === p.id;
                const best = p.id === 'standard';
                const remaining = credits?.[p.id] ?? 0;
                const price = priceForPack(p.id);
                return (
                  <Pressable key={p.id} onPress={() => setPick(p.id)} style={[s.pack, active && s.packActive, best && s.packBest]}>
                    {best ? <View style={s.bestBadge}><Text style={{ fontSize: 11, fontWeight: '800', color: '#fff' }}>BEST VALUE</Text></View> : null}
                    <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink }}>{p.name}</Text>
                    <Text style={{ fontSize: 13, color: C.ink3, marginTop: 4 }}>{p.desc}</Text>
                    {TOP_UPS_ENABLED ? (
                      <Text style={{ fontSize: 28, fontWeight: '900', color: C.ink, marginTop: 14 }}>${price.toFixed(2)}</Text>
                    ) : remaining > 0 ? null : (
                      <Text style={{ fontSize: 14, lineHeight: 20, fontWeight: '400', color: '#4B5563', marginTop: 14 }}>{PAID_BOOST_PACKS_NOTE}</Text>
                    )}
                    <View style={{ flexDirection: 'row', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                      {/* Legal (Nov 30 2026): unsubstantiated "+150%/+250%/+400% impressions" badge removed. */}
                      {remaining > 0 ? <Badge variant="info">{remaining} credit{remaining === 1 ? '' : 's'}</Badge> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>

            <Button label={busy ? 'Activating…' : (credits?.[pick] ?? 0) > 0 ? 'Use credit & boost' : !TOP_UPS_ENABLED ? PAID_BOOST_PACKS_NOTE : `Confirm & boost · ${priceForPack(pick).toFixed(2)}`} full onPress={onConfirm} disabled={busy || ((credits?.[pick] ?? 0) <= 0 && !paidBoostLive)} style={{ marginTop: 24 }} />
            <Text style={{ fontSize: 11, color: C.ink3, textAlign: 'center', marginTop: 10 }}>{TOP_UPS_ENABLED ? 'Starts as soon as payment or a credit goes through · One-time charge, not a subscription' : PAID_BOOST_PACKS_NOTE + ' Any boost credits you already have can still be used.'}</Text>
          </>
        )}
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  pack: { flex: 1, minWidth: 240, padding: 20, borderRadius: R.lg, backgroundColor: C.bg, borderWidth: 2, borderColor: C.lineLight, position: 'relative' as any, gap: 6 },
  packActive: { borderColor: C.primary },
  packBest: { borderColor: C.primary },
  bestBadge: { position: 'absolute' as any, top: -10, left: 16, backgroundColor: C.primary, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
});
