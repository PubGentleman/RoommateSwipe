import React, { useCallback, useRef, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, ActivityIndicator, Platform } from 'react-native';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { Feather } from '@expo/vector-icons';
import { getListing, updateListing } from '../../services/listingService';
import { useBoostCredit } from '../../services/boostPurchaseService';
import { recordBoostActivation } from '../../services/boostManagementService';
import { createBoostCheckoutSession } from '../../services/paymentService';
import { StorageService } from '../../utils/storage';
import { BOOST_PACKS } from '../../utils/hostPricing';
import { getPlanLimits, type HostPlan } from '../../constants/planLimits';
import type { HostSubscriptionData } from '../../types/models';
import { C, R, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';

type BoostType = 'quick' | 'standard' | 'extended';

const FREE_DURATION_TO_PACK: Record<string, BoostType | undefined> = {
  '6h': 'quick',
  '12h': 'standard',
  '24h': 'extended',
};

const PACKS: { id: BoostType; name: string; desc: string; durationHours: number; impressions: string }[] = [
  { id: 'quick',    name: '6-hour boost',  desc: 'Top of search for 6 hours',                          durationHours: 6,  impressions: '+150%' },
  { id: 'standard', name: '12-hour boost', desc: 'Featured badge + impression tracking for 12 hours',   durationHours: 12, impressions: '+250%' },
  { id: 'extended', name: '24-hour boost', desc: 'Top Picks placement + analytics for 24 hours',        durationHours: 24, impressions: '+400%' },
];

export default function WebListingBoostScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user, getHostPlan } = useAuth();
  const listingId: string | undefined = route?.params?.listingId;

  const [pick, setPick] = useState<BoostType>('standard');
  const [listing, setListing] = useState<any>(null);
  const [credits, setCredits] = useState<{ quick: number; standard: number; extended: number } | null>(null);
  const [hostSub, setHostSub] = useState<HostSubscriptionData | null>(null);
  const [activeBoostCount, setActiveBoostCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reqIdRef = useRef(0);

  const hostType = (user as any)?.hostType || 'individual';
  const isAgent = hostType === 'agent';
  const hostPlan = (getHostPlan ? getHostPlan() : 'free') as HostPlan;
  const planLimits = getPlanLimits(hostPlan);
  const isAgentFree = isAgent && (hostPlan === 'free' || hostPlan === 'none' || (hostPlan as string) === 'pay_per_use');
  const canPayPerBoost = isAgentFree;

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const myReq = ++reqIdRef.current;
    setError(null);
    try {
      const [l, c, sub, boostCount] = await Promise.all([
        listingId ? getListing(listingId).catch(() => null) : Promise.resolve(null),
        StorageService.getBoostCredits(user.id).catch(() => ({ quick: 0, standard: 0, extended: 0 })),
        StorageService.getHostSubscription(user.id).catch(() => null),
        StorageService.getActiveBoostCountForHost(user.id).catch(() => 0),
      ]);
      if (myReq !== reqIdRef.current) return;
      setListing(l);
      setCredits(c);
      setHostSub(sub);
      setActiveBoostCount(boostCount);
    } catch (e: any) {
      console.warn('[WebListingBoost] load failed', e?.message || e);
      if (myReq === reqIdRef.current) setError(e?.message || 'Could not load listing');
    } finally {
      if (myReq === reqIdRef.current) setLoading(false);
    }
  }, [user?.id, listingId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const priceForPack = (id: BoostType) => {
    const single = BOOST_PACKS[id]?.find((p: any) => p.quantity === 1);
    return single?.totalPrice ?? 0;
  };

  const boostedUntilMs = (() => {
    if (!listing) return 0;
    const isOn = !!(listing.is_boosted ?? listing.isBoosted);
    const until = listing.boosted_until || listing.boostedUntil;
    if (!isOn || !until) return 0;
    const t = new Date(until).getTime();
    return Number.isFinite(t) && t > Date.now() ? t : 0;
  })();
  const isBoostedNow = boostedUntilMs > 0;
  const maxSimultaneous = canPayPerBoost ? 1 : planLimits.simultaneousBoosts;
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

  const onUseFreeBoost = async () => {
    if (!user?.id || !listingId || !listing || busy || !hostSub) return;
    if (!planLimits.hasBoosts && !canPayPerBoost) { notify('Upgrade to a paid plan to use boosts.'); return; }
    if (hasReachedBoostLimit) { notify(`You've reached your plan's limit of ${maxSimultaneous} simultaneous boost${maxSimultaneous === 1 ? '' : 's'}. Upgrade or wait for a boost to expire.`); return; }
    const dur = hostSub.freeBoostDuration;
    const mapped = dur ? FREE_DURATION_TO_PACK[dur] : undefined;
    if (!mapped || (hostSub.freeBoostsRemaining ?? 0) <= 0) return;
    const pack = PACKS.find(p => p.id === mapped)!;
    const ok = await confirmAction(`Use 1 free ${dur} boost? (${hostSub.freeBoostsRemaining} remaining)`);
    if (!ok) return;
    setBusy(true);
    try {
      const startedAt = new Date();
      const expiresAt = new Date(startedAt.getTime() + pack.durationHours * 3600_000);
      await updateListing(listingId, { is_boosted: true, boosted_until: expiresAt.toISOString() } as any);
      await recordBoostActivation({
        hostId: user.id,
        listingId,
        listingTitle: listing?.title || 'Listing',
        boostType: mapped,
        duration: `${pack.durationHours}h`,
        startedAt: startedAt.toISOString(),
        expiresAt: expiresAt.toISOString(),
        usedFreeBoost: true,
        usedCredit: false,
        pricePaidCents: 0,
      });
      const next = { ...hostSub, freeBoostsRemaining: Math.max(0, hostSub.freeBoostsRemaining - 1) };
      try {
        await StorageService.updateHostSubscription(user.id, { freeBoostsRemaining: next.freeBoostsRemaining });
        setHostSub(next);
      } catch (e: any) {
        console.warn('[WebListingBoost] free-boost decrement failed (boost activated)', e?.message || e);
      }
      notify('Free boost activated');
      try { navigation.goBack(); } catch { /* no-op */ }
    } catch (e: any) {
      console.warn('[WebListingBoost] free boost failed', e?.message || e);
      notify(`Could not activate free boost: ${e?.message || 'unknown error'}`);
    } finally {
      setBusy(false);
    }
  };

  const onConfirm = async () => {
    if (!user?.id || !listingId || !listing || busy) return;
    if (!planLimits.hasBoosts && !canPayPerBoost) { notify('Upgrade to a paid plan to use boosts.'); return; }
    if (hasReachedBoostLimit) { notify(`You've reached your plan's limit of ${maxSimultaneous} simultaneous boost${maxSimultaneous === 1 ? '' : 's'}. Upgrade or wait for a boost to expire.`); return; }
    const remaining = credits?.[pick] ?? 0;
    const price = priceForPack(pick);

    if (remaining > 0) {
      const ok = await confirmAction(`Use 1 ${pick} boost credit? (${remaining} remaining)`);
      if (!ok) return;
      setBusy(true);
      try {
        const r = await useBoostCredit(user.id, pick);
        if (!r.success) { notify(r.message || 'Could not use credit'); setBusy(false); return; }
        setCredits(prev => prev ? { ...prev, [pick]: r.remaining } : prev);

        const pack = PACKS.find(p => p.id === pick)!;
        const startedAt = new Date();
        const expiresAt = new Date(startedAt.getTime() + pack.durationHours * 3600_000);

        await updateListing(listingId, { is_boosted: true, boosted_until: expiresAt.toISOString() } as any);
        await recordBoostActivation({
          hostId: user.id,
          listingId,
          listingTitle: listing?.title || 'Listing',
          boostType: pick,
          duration: `${pack.durationHours}h`,
          startedAt: startedAt.toISOString(),
          expiresAt: expiresAt.toISOString(),
          usedFreeBoost: false,
          usedCredit: true,
          pricePaidCents: 0,
        });

        notify('Boost activated');
        try { navigation.goBack(); } catch { /* no-op */ }
      } catch (e: any) {
        console.warn('[WebListingBoost] credit boost failed', e?.message || e);
        notify(`Could not activate boost: ${e?.message || 'unknown error'}`);
      } finally {
        setBusy(false);
      }
      return;
    }

    if (Platform.OS !== 'web') {
      notify('Open this on the web to complete checkout.');
      return;
    }
    const ok = await confirmAction(`Boost listing for $${price.toFixed(2)}? You'll be redirected to Stripe.`);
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
        <H2>Boost listing</H2>
        <Sub>{listing?.title ? `${listing.title}${listing.neighborhood ? ` · ${listing.neighborhood}` : ''}` : 'Choose a pack to increase visibility'}</Sub>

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
              <Card style={{ marginTop: 16, borderColor: C.primary, borderWidth: 2, backgroundColor: '#FFF7ED' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Feather name="zap" size={18} color={C.primary} />
                  <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink }}>This listing is boosted</Text>
                </View>
                <Text style={{ marginTop: 6, fontSize: 13, color: C.ink2 }}>{boostedRemainingLabel}</Text>
                <View style={{ flexDirection: 'row', marginTop: 12, gap: 8, flexWrap: 'wrap' }}>
                  <Button label="View performance" variant="outline" size="sm" onPress={() => { try { navigation.navigate('WebHostListingDetail' as any, { listingId }); } catch { /* no-op */ } }} />
                  <Button label="Back to listings" variant="outline" size="sm" onPress={() => { try { navigation.navigate('WebMyListings' as any); } catch { /* no-op */ } }} />
                </View>
              </Card>
            ) : null}

            {!planLimits.hasBoosts && !canPayPerBoost ? (
              <Card style={{ marginTop: 16, borderColor: '#FCD34D', backgroundColor: '#FFFBEB' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Feather name="lock" size={18} color="#B45309" />
                  <Text style={{ fontSize: 16, fontWeight: '800', color: '#78350F' }}>Boosts require a paid host plan</Text>
                </View>
                <Text style={{ marginTop: 6, fontSize: 13, color: '#78350F' }}>Upgrade to Starter, Pro, or Business to access boost packs and earn free monthly boosts.</Text>
                <View style={{ flexDirection: 'row', marginTop: 12 }}>
                  <Button label="Compare plans" variant="primary" size="sm" onPress={() => { try { navigation.navigate('WebPlanComparison' as any); } catch { /* no-op */ } }} />
                </View>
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

            {hostSub && (hostSub.freeBoostsRemaining ?? 0) > 0 && hostSub.freeBoostDuration && FREE_DURATION_TO_PACK[hostSub.freeBoostDuration] && !isBoostedNow ? (
              <Card style={{ marginTop: 16, borderColor: '#86EFAC', backgroundColor: '#F0FDF4' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Feather name="gift" size={18} color="#047857" />
                  <Text style={{ fontSize: 16, fontWeight: '800', color: '#064E3B' }}>{hostSub.freeBoostsRemaining} free {hostSub.freeBoostDuration} boost{hostSub.freeBoostsRemaining === 1 ? '' : 's'} available</Text>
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
                Boosted listings appear at the top of search results, in the For You feed, and to renters with matching criteria first. Average boost increases impressions 2–4x.
              </Text>
              {credits ? (
                <View style={{ marginTop: 12, flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                  <Badge variant="info">Quick: {credits.quick}</Badge>
                  <Badge variant="info">Standard: {credits.standard}</Badge>
                  <Badge variant="info">Extended: {credits.extended}</Badge>
                </View>
              ) : null}
            </Card>

            <H3 style={{ marginTop: 24, marginBottom: 12 }}>Choose a pack</H3>
            <View style={{ flexDirection: 'row', gap: 14, flexWrap: 'wrap' }}>
              {PACKS.map(p => {
                const active = pick === p.id;
                const best = p.id === 'standard';
                const remaining = credits?.[p.id] ?? 0;
                const price = priceForPack(p.id);
                return (
                  <Pressable key={p.id} onPress={() => setPick(p.id)} style={[s.pack, active && s.packActive, best && s.packBest]}>
                    {best ? <View style={s.bestBadge}><Text style={{ fontSize: 11, fontWeight: '800', color: '#fff' }}>BEST VALUE</Text></View> : null}
                    <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink }}>{p.name}</Text>
                    <Text style={{ fontSize: 13, color: C.ink3, marginTop: 4 }}>{p.desc}</Text>
                    <Text style={{ fontSize: 28, fontWeight: '900', color: C.ink, marginTop: 14 }}>${price.toFixed(2)}</Text>
                    <View style={{ flexDirection: 'row', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                      <Badge variant="success">{p.impressions} impressions</Badge>
                      {remaining > 0 ? <Badge variant="info">{remaining} credit{remaining === 1 ? '' : 's'}</Badge> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>

            <Button label={busy ? 'Activating…' : (credits?.[pick] ?? 0) > 0 ? 'Use credit & boost' : `Confirm & boost · $${priceForPack(pick).toFixed(2)}`} full onPress={onConfirm} style={{ marginTop: 24 }} />
            <Text style={{ fontSize: 11, color: C.ink3, textAlign: 'center', marginTop: 10 }}>Boost begins immediately · Cancel anytime</Text>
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
