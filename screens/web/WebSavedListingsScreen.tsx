import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, Image, ActivityIndicator } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { C, R, Badge, WebPage } from './_shell';
import { readStoredJson, writeStoredJson, STORAGE_KEYS } from './_actions';
import { useWebListings } from './_listings';

export default function WebSavedListingsScreen() {
  const nav = useNavigation<any>();
  const { listings, state, error, reload } = useWebListings();
  const [saved, setSaved] = useState<string[]>(() =>
    readStoredJson<string[]>(STORAGE_KEYS.exploreSavedListings, []),
  );

  // Re-read from storage every time this screen comes into focus so removing
  // a heart on Explore is reflected here when the renter navigates back.
  useFocusEffect(
    useCallback(() => {
      setSaved(readStoredJson<string[]>(STORAGE_KEYS.exploreSavedListings, []));
    }, []),
  );

  useEffect(() => { writeStoredJson(STORAGE_KEYS.exploreSavedListings, saved); }, [saved]);

  const savedItems = useMemo(
    () => listings.filter((l) => saved.includes(l.id)),
    [listings, saved],
  );

  const onCardPress = (id: string) => {
    try { nav.navigate('WebHostListingDetail' as any, { listingId: id }); } catch {}
  };

  const onUnsave = (id: string) => setSaved((arr) => arr.filter((x) => x !== id));

  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 1080, width: '100%', alignSelf: 'center' }}>
      <View style={{ marginBottom: 16 }}>
        <Text style={{ fontSize: 13, color: C.ink3 }}>Your collection</Text>
        <Text style={{ fontSize: 24, fontWeight: '800', color: C.ink, marginTop: 2 }}>Saved listings</Text>
        <Text style={{ fontSize: 14, color: C.ink3, marginTop: 4 }}>
          {state === 'loading' ? 'Loading…' : `${savedItems.length} ${savedItems.length === 1 ? 'listing' : 'listings'}`}
        </Text>
      </View>

      {state === 'loading' ? (
        <View style={{ paddingVertical: 48, alignItems: 'center' }}>
          <ActivityIndicator color={C.primary} />
          <Text style={{ marginTop: 10, fontSize: 13, color: C.ink3 }}>Loading your saved listings…</Text>
        </View>
      ) : state === 'error' ? (
        <View style={{ paddingVertical: 48, alignItems: 'center' }}>
          <Text style={{ fontSize: 14, color: C.ink2, marginBottom: 12 }}>{error || 'Could not load saved listings.'}</Text>
          <Pressable onPress={reload} style={s.retryBtn}>
            <Feather name="refresh-cw" size={14} color="#fff" />
            <Text style={s.retryBtnText}>Try again</Text>
          </Pressable>
        </View>
      ) : savedItems.length === 0 ? (
        <View style={{ paddingVertical: 48, alignItems: 'center' }}>
          <Feather name="heart" size={32} color={C.ink4} />
          <Text style={{ marginTop: 12, fontSize: 15, fontWeight: '700', color: C.ink2 }}>No saved listings yet</Text>
          <Text style={{ marginTop: 4, fontSize: 13, color: C.ink3, textAlign: 'center', maxWidth: 360 }}>
            Tap the heart on any listing in Explore to save it here for later.
          </Text>
          <Pressable onPress={() => { try { nav.navigate('WebExplore' as any); } catch {} }} style={[s.retryBtn, { marginTop: 16 }]}>
            <Feather name="search" size={14} color="#fff" />
            <Text style={s.retryBtnText}>Browse listings</Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
          {savedItems.map((l) => (
            <Pressable key={l.id} style={s.card} onPress={() => onCardPress(l.id)}>
              <View style={[s.img, { backgroundColor: l.grad[0], ...(({ backgroundImage: `linear-gradient(135deg, ${l.grad[0]}, ${l.grad[1]})` } as any)) }]}>
                {l.photo ? (
                  <Image source={{ uri: l.photo }} style={s.imgPhoto} resizeMode="cover" />
                ) : (
                  <Feather name="home" size={32} color="rgba(255,255,255,0.85)" />
                )}
                <Pressable
                  style={s.heart}
                  onPress={(e) => { e.stopPropagation(); onUnsave(l.id); }}
                  accessibilityLabel="Remove from saved"
                >
                  <Feather name="heart" size={16} color={C.primary} />
                </Pressable>
              </View>
              <View style={{ padding: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontSize: 17, fontWeight: '800', color: C.ink }}>{l.price}</Text>
                  {l.featured ? <Badge variant="neutral">Featured</Badge> : null}
                </View>
                <Text style={{ fontSize: 13, fontWeight: '600', color: C.ink2, marginTop: 4 }}>{l.neighborhood}</Text>
                <Text style={{ fontSize: 12, color: C.ink3, marginTop: 2 }}>{l.meta}</Text>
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
  card: { width: '48.5%', marginBottom: 14, backgroundColor: C.bg, borderRadius: R.md, overflow: 'hidden', borderWidth: 1, borderColor: C.lineLight },
  img: { width: '100%', aspectRatio: 16 / 10, alignItems: 'center', justifyContent: 'center', position: 'relative' as any, overflow: 'hidden' },
  imgPhoto: { position: 'absolute' as any, top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%' },
  heart: { position: 'absolute' as any, top: 8, right: 8, width: 32, height: 32, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' },
  retryBtn: { flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, backgroundColor: C.primary },
  retryBtnText: { color: '#fff', fontSize: 13, fontWeight: '700' },
});
