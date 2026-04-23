import React, { useCallback, useRef, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, ActivityIndicator, Platform } from 'react-native';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { getListing, updateListing } from '../../services/listingService';
import { useBoostCredit } from '../../services/boostPurchaseService';
import { recordBoostActivation } from '../../services/boostManagementService';
import { createBoostCheckoutSession } from '../../services/paymentService';
import { StorageService } from '../../utils/storage';
import { BOOST_PACKS } from '../../utils/hostPricing';
import { C, R, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';

type BoostType = 'quick' | 'standard' | 'extended';

const PACKS: { id: BoostType; name: string; desc: string; durationHours: number; impressions: string }[] = [
  { id: 'quick',    name: '6-hour boost',  desc: 'Top of search for 6 hours',                          durationHours: 6,  impressions: '+150%' },
  { id: 'standard', name: '12-hour boost', desc: 'Featured badge + impression tracking for 12 hours',   durationHours: 12, impressions: '+250%' },
  { id: 'extended', name: '24-hour boost', desc: 'Top Picks placement + analytics for 24 hours',        durationHours: 24, impressions: '+400%' },
];

export default function WebListingBoostScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const listingId: string | undefined = route?.params?.listingId;

  const [pick, setPick] = useState<BoostType>('standard');
  const [listing, setListing] = useState<any>(null);
  const [credits, setCredits] = useState<{ quick: number; standard: number; extended: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reqIdRef = useRef(0);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const myReq = ++reqIdRef.current;
    setError(null);
    try {
      const [l, c] = await Promise.all([
        listingId ? getListing(listingId).catch(() => null) : Promise.resolve(null),
        StorageService.getBoostCredits(user.id).catch(() => ({ quick: 0, standard: 0, extended: 0 })),
      ]);
      if (myReq !== reqIdRef.current) return;
      setListing(l);
      setCredits(c);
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

  const onConfirm = async () => {
    if (!user?.id || !listingId || !listing || busy) return;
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
