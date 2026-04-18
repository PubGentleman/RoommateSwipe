import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { C, R, WebPage } from './_shell';
import { LISTINGS } from './WebExploreScreen';
import { readStoredJson, writeStoredJson, STORAGE_KEYS } from './_actions';

export default function WebSavedListingsScreen() {
  const nav = useNavigation<any>();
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

  const removeSaved = (id: string) => {
    setSaved((arr) => {
      const next = arr.filter((x) => x !== id);
      writeStoredJson(STORAGE_KEYS.exploreSavedListings, next);
      return next;
    });
  };

  const items = LISTINGS.filter((l) => saved.includes(l.id));

  const onCardPress = (id: string) => {
    try { nav.navigate('WebHostListingDetail' as any, { listingId: id }); } catch {}
  };

  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 1080, width: '100%', alignSelf: 'center' }}>
      <View style={{ marginBottom: 16 }}>
        <Text style={{ fontSize: 13, color: C.ink3 }}>Your collection</Text>
        <Text style={{ fontSize: 24, fontWeight: '800', color: C.ink, marginTop: 2 }}>Saved listings</Text>
        <Text style={{ fontSize: 14, color: C.ink3, marginTop: 4 }}>
          {items.length} {items.length === 1 ? 'listing' : 'listings'}
        </Text>
      </View>

      {items.length === 0 ? (
        <View style={s.empty}>
          <View style={s.emptyIcon}>
            <Feather name="heart" size={22} color={C.ink3} />
          </View>
          <Text style={s.emptyTitle}>No saved listings yet</Text>
          <Text style={s.emptyBody}>
            Tap the heart on any listing in Explore to save it here for later.
          </Text>
          <Pressable style={s.emptyBtn} onPress={() => { try { nav.navigate('WebExplore' as any); } catch {} }}>
            <Text style={s.emptyBtnText}>Browse listings</Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
          {items.map((l) => (
            <Pressable key={l.id} style={s.card} onPress={() => onCardPress(l.id)}>
              <View style={[s.img, { backgroundColor: l.grad[0], ...(({ backgroundImage: `linear-gradient(135deg, ${l.grad[0]}, ${l.grad[1]})` } as any)) }]}>
                <Text style={{ fontSize: 36 }}>{l.emoji}</Text>
                <Pressable
                  style={s.heart}
                  onPress={(e) => { e.stopPropagation(); removeSaved(l.id); }}
                  accessibilityLabel="Remove from saved"
                >
                  <Feather name="heart" size={16} color={C.primary} />
                </Pressable>
              </View>
              <View style={{ padding: 12 }}>
                <Text style={{ fontSize: 17, fontWeight: '800', color: C.ink }}>{l.price}</Text>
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
  img: { width: '100%', aspectRatio: 16 / 10, alignItems: 'center', justifyContent: 'center', position: 'relative' as any },
  heart: { position: 'absolute' as any, top: 8, right: 8, width: 32, height: 32, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' },
  empty: {
    alignItems: 'center', justifyContent: 'center', paddingVertical: 64, paddingHorizontal: 24,
    borderWidth: 1, borderColor: C.lineLight, borderRadius: R.md, backgroundColor: C.bg,
  },
  emptyIcon: {
    width: 56, height: 56, borderRadius: 999, backgroundColor: C.bg2,
    alignItems: 'center', justifyContent: 'center', marginBottom: 14,
  },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: C.ink, marginBottom: 6 },
  emptyBody: { fontSize: 14, color: C.ink3, textAlign: 'center', maxWidth: 360, marginBottom: 18 },
  emptyBtn: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10, backgroundColor: C.primary },
  emptyBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
