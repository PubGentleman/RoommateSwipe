import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Image, ActivityIndicator, Modal, Platform } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { C } from './_shell';
import { getConversationMedia } from '../../services/chatAttachmentService';

type MediaItem = { url: string; thumbnailUrl?: string; messageId: string; createdAt: string };

export default function WebSharedMediaScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const matchId: string | undefined = route?.params?.id || route?.params?.matchId;

  const [items, setItems] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [viewerIdx, setViewerIdx] = useState<number | null>(null);

  useEffect(() => {
    if (viewerIdx === null || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setViewerIdx(null);
      else if (e.key === 'ArrowRight' && items.length > 1) setViewerIdx((i) => (i === null ? null : (i + 1) % items.length));
      else if (e.key === 'ArrowLeft' && items.length > 1) setViewerIdx((i) => (i === null ? null : (i - 1 + items.length) % items.length));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewerIdx, items.length]);

  const back = () => { try { if (navigation.canGoBack?.()) navigation.goBack(); else if (matchId) navigation.navigate('WebChat' as any, { matchId }); else navigation.navigate('WebMessages' as any); } catch { /* no-op */ } };

  const load = useCallback(async () => {
    if (!matchId) { setErr('No conversation selected'); setLoading(false); return; }
    setLoading(true); setErr(null);
    try {
      const data = await getConversationMedia(matchId, route?.params?.groupId);
      setItems(data || []);
    } catch (e: any) {
      setErr(e?.message || 'Could not load shared media');
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => { load(); }, [load]);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }}>
      <View style={s.layout}>
        <View style={[s.header, { borderBottomColor: C.line }]}>
          <Pressable onPress={back} style={s.backBtn}>
            <Text style={{ fontSize: 20, color: C.ink }}>←</Text>
          </Pressable>
          <Text style={s.title}>Shared Media</Text>
          <View style={{ width: 40 }} />
        </View>

        {loading ? (
          <View style={s.empty}>
            <ActivityIndicator color={C.primary} />
            <Text style={s.emptySub}>Loading shared media…</Text>
          </View>
        ) : err ? (
          <View style={s.empty}>
            <Text style={s.emptyText}>{err}</Text>
            {matchId ? (
              <Pressable onPress={load} style={s.retryBtn}>
                <Text style={s.retryText}>Try again</Text>
              </Pressable>
            ) : null}
          </View>
        ) : items.length === 0 ? (
          <View style={s.empty}>
            <Text style={[s.emptyIcon, { color: C.ink3 }]}>🖼</Text>
            <Text style={s.emptyText}>No shared media yet</Text>
            <Text style={s.emptySub}>Photos shared in this conversation will appear here</Text>
          </View>
        ) : (
          <View style={s.grid}>
            {items.map((m, i) => (
              <Pressable
                key={`${m.messageId}-${i}`}
                style={s.cell}
                accessibilityRole="button"
                accessibilityLabel={`Open shared photo ${i + 1} of ${items.length}`}
                onPress={() => setViewerIdx(i)}
              >
                <Image
                  source={{ uri: m.thumbnailUrl || m.url }}
                  style={{ width: '100%', height: '100%' }}
                  resizeMode="cover"
                />
              </Pressable>
            ))}
          </View>
        )}
      </View>
      <Modal visible={viewerIdx !== null} transparent animationType="fade" onRequestClose={() => setViewerIdx(null)}>
        <Pressable
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', alignItems: 'center', justifyContent: 'center', padding: 24 }}
          onPress={() => setViewerIdx(null)}
        >
          <Pressable
            onPress={(e: any) => { e?.stopPropagation?.(); setViewerIdx(null); }}
            accessibilityRole="button"
            accessibilityLabel="Close photo viewer"
            style={{ position: 'absolute', top: 20, right: 20, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={{ color: '#fff', fontSize: 22, fontWeight: '700' }}>×</Text>
          </Pressable>
          {viewerIdx !== null && items[viewerIdx] ? (
            <Pressable onPress={(e: any) => e?.stopPropagation?.()} style={{ maxWidth: 820, width: '100%', alignItems: 'center' }}>
              <Image
                source={{ uri: items[viewerIdx].url || items[viewerIdx].thumbnailUrl }}
                style={{ width: '100%', height: 540, borderRadius: 8 }}
                resizeMode="contain"
              />
              {items.length > 1 ? (
                <View style={{ flexDirection: 'row', gap: 16, marginTop: 16, alignItems: 'center' }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Previous photo"
                    onPress={() => setViewerIdx((i) => (i === null ? null : (i - 1 + items.length) % items.length))}
                    style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.16)' }}
                  >
                    <Text style={{ color: '#fff', fontWeight: '700' }}>← Prev</Text>
                  </Pressable>
                  <Text style={{ color: '#fff', fontSize: 13 }}>{viewerIdx + 1} / {items.length}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Next photo"
                    onPress={() => setViewerIdx((i) => (i === null ? null : (i + 1) % items.length))}
                    style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.16)' }}
                  >
                    <Text style={{ color: '#fff', fontWeight: '700' }}>Next →</Text>
                  </Pressable>
                </View>
              ) : null}
            </Pressable>
          ) : null}
        </Pressable>
      </Modal>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  layout: { maxWidth: 500, width: '100%', alignSelf: 'center' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    padding: 16, borderBottomWidth: 1,
  },
  backBtn: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center',
  },
  title: { fontSize: 17, fontWeight: '800', color: C.ink },

  grid: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 2, padding: 2,
  },
  cell: {
    width: 'calc((100% - 4px) / 3)' as any,
    aspectRatio: 1, borderRadius: 4, overflow: 'hidden',
    backgroundColor: C.bg2,
  },

  empty: {
    alignItems: 'center', justifyContent: 'center',
    paddingVertical: 80, paddingHorizontal: 20, gap: 10,
  },
  emptyIcon: { fontSize: 48 },
  emptyText: { fontSize: 17, fontWeight: '700', color: C.ink2, textAlign: 'center' },
  emptySub: { fontSize: 13, color: C.ink3, textAlign: 'center', maxWidth: 320 },

  retryBtn: {
    marginTop: 6, paddingVertical: 8, paddingHorizontal: 16,
    borderRadius: 20, backgroundColor: C.primary,
  },
  retryText: { color: '#fff', fontWeight: '700', fontSize: 13 },
});
