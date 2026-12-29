import { WAVE2_D3 } from '../../theme/wave2D3';
import React, { useCallback, useMemo } from 'react';
import { SaveHeartIcon } from '../../components/ui/SaveHeartIcon';
import { View, Text, ScrollView, Pressable, StyleSheet, Image, ActivityIndicator } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { C, R, Badge, WebPage } from './_shell';
import { useWebListings } from './_listings';
import { useSavedListings } from './hooks/useSavedListings';
import { ShareToGroupButton } from '../../components/groupShare/ShareToGroupButton';
import WebTransitRow from '../../components/web/WebTransitRow';
import WebWalkScoreRow from '../../components/web/WebWalkScoreRow';
import { useMyTransit } from '../../hooks/useMyTransit';
import { transitForCard } from '../../utils/transitFit';
import ApartmentFitRow from '../../components/ApartmentFitRow';
import { useMyApartmentFit } from '../../hooks/useMyApartmentFit';

export default function WebSavedListingsScreen() {
  const nav = useNavigation<any>();
  const myFit = useMyApartmentFit();
  const { listings, state, error, reload } = useWebListings();
  const { saved, toggle, reload: reloadSaved } = useSavedListings();
  const myTransit = useMyTransit();

  useFocusEffect(useCallback(() => { reloadSaved(); }, [reloadSaved]));

  const savedItems = useMemo(
    () => listings.filter((l) => saved.includes(l.id)),
    [listings, saved],
  );

  const onCardPress = (id: string) => {
    try { nav.navigate('WebListingDetail' as any, { listingId: id }); } catch { /* no-op */ }
  };

  const onUnsave = (id: string) => { toggle(id); };

  return (
    <WebPage bg={WAVE2_D3.canvas}>
    <ScrollView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ padding: 24, maxWidth: 1080, width: '100%', alignSelf: 'center' }}>
      <View style={{ marginBottom: 16 }}>
        <Text style={{ fontSize: 14, color: C.ink3 }}>Your collection</Text>
        <Text style={{ fontSize: 24, fontWeight: '800', color: C.ink, marginTop: 2 }}>Saved listings</Text>
        <Text style={{ fontSize: 14, color: C.ink3, marginTop: 4 }}>
          {state === 'loading' ? 'Loading…' : `${savedItems.length} ${savedItems.length === 1 ? 'listing' : 'listings'}`}
        </Text>
      </View>

      {state === 'loading' ? (
        <View style={{ paddingVertical: 48, alignItems: 'center' }}>
          <ActivityIndicator color={C.primary} />
          <Text style={{ marginTop: 10, fontSize: 14, color: C.ink3 }}>Loading your saved listings…</Text>
        </View>
      ) : state === 'error' ? (
        <View style={{ paddingVertical: 48, alignItems: 'center' }}>
          <Text style={{ fontSize: 14, color: C.ink2, marginBottom: 12 }}>{error || 'Could not load saved listings.'}</Text>
          <Pressable onPress={reload} style={s.retryBtn}>
            <Feather name="refresh-cw" size={14} color="#111111" />
            <Text style={s.retryBtnText}>Try again</Text>
          </Pressable>
        </View>
      ) : savedItems.length === 0 ? (
        <View style={{ paddingVertical: 48, alignItems: 'center' }}>
          <Feather name="heart" size={32} color={C.ink4} />
          <Text style={{ marginTop: 12, fontSize: 15, fontWeight: '700', color: C.ink2 }}>No saved listings yet</Text>
          <Text style={{ marginTop: 4, fontSize: 14, color: C.ink3, textAlign: 'center', maxWidth: 360 }}>
            Tap the heart on any listing in Explore to save it here for later.
          </Text>
          <Pressable onPress={() => { try { nav.navigate('WebExplore' as any); } catch {} }} style={[s.retryBtn, { marginTop: 16 }]}>
            <Feather name="search" size={14} color="#111111" />
            <Text style={s.retryBtnText}>Browse listings</Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
          {savedItems.map((l) => (
            <Pressable key={l.id} style={s.card} onPress={() => onCardPress(l.id)}>
              <View style={[s.img, { backgroundColor: '#E4E6EB' }]}>
                {l.photo ? (
                  <Image source={{ uri: l.photo }} style={s.imgPhoto} resizeMode="cover" />
                ) : (
                  <Feather name="home" size={32} color="#4B5563" />
                )}
                <Pressable
                  style={s.heart}
                  onPress={(e) => { e.stopPropagation(); onUnsave(l.id); }}
                  accessibilityLabel="Remove from saved"
                >
                  <SaveHeartIcon saved size={16} />
                </Pressable>
              </View>
              <View style={{ padding: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontSize: 17, fontWeight: '800', color: C.ink }}>{l.price}</Text>
                  {l.featured ? <Badge variant="neutral">Featured</Badge> : null}
                </View>
                {l.title ? <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink, marginTop: 4 }} numberOfLines={1}>{l.title}</Text> : null}
                <Text style={{ fontSize: 14, fontWeight: '600', color: C.ink2, marginTop: 2 }}>{l.neighborhood}</Text>
                <Text style={{ fontSize: 14, color: C.ink3, marginTop: 2 }}>{l.meta}</Text>
                <ApartmentFitRow result={myFit.fitFor(l)} compact ink={C.ink2} muted={C.ink3} onPressPrompt={() => { try { nav.navigate('WebApartmentPreferences' as any); } catch { /* no-op */ } }} />
                {(() => { const t = transitForCard({ lat: l.lat, lng: l.lng, neighborhood: l.transitNeighborhood, transitInfo: l.transitInfo }, myTransit); return <WebTransitRow view={t.view} myLines={myTransit.preferredLines} commuteMin={t.commuteMin} commuteApprox={t.commuteApprox} accent={C.primary} ink={C.ink2} muted={C.ink3} />; })()}
                <WebWalkScoreRow walkScore={l.walkScore} transitScore={l.transitScore} meta={l.walkScoreMeta} ink={C.ink2} muted={C.ink3} />
                <View style={{ marginTop: 8 }}>
                  <ShareToGroupButton listingId={l.id} listing={{ id: l.id, title: l.title, rent: (l as any).rent ?? null, neighborhood: l.neighborhood }} variant="pill" />
                </View>
              </View>
            </Pressable>
          ))}
        </View>
      )}
    </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  card: { width: '48.5%', marginBottom: 14, backgroundColor: C.bg, borderRadius: R.md, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)' },
  img: { width: '100%', aspectRatio: 16 / 10, alignItems: 'center', justifyContent: 'center', position: 'relative' as any, overflow: 'hidden' },
  imgPhoto: { position: 'absolute' as any, top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%' },
  heart: { position: 'absolute' as any, top: 8, right: 8, width: 44, height: 44, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' },
  retryBtn: { minHeight: 44, flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, backgroundColor: C.primary },
  retryBtnText: { color: '#111111', fontSize: 14, fontWeight: '700' },
});
