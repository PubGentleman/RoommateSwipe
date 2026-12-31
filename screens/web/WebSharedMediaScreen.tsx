/**
 * Shared Media (Batch 4 Spec — R23: Photos, Files, Links).
 * Shared across mobile web, desktop web, iOS, and Android.
 */
import Svg, { Path, Polyline } from 'react-native-svg';
import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  ScrollView,
  Image,
  Modal,
  Platform,
  Linking,
  useWindowDimensions,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import Batch4Shell from '../../components/navigation/Batch4Shell';
import { useAuth } from '../../contexts/AuthContext';
import { resolveAppRole } from '../../utils/roleAccess';
import { WebPage } from './_shell';
import { Feather } from '../../components/VectorIcons';
import {
  getConversationSharedMedia,
  type SharedFileItem,
  type SharedLinkItem,
} from '../../services/chatAttachmentService';

type PhotoItem = { url: string; thumbnailUrl?: string; messageId: string; createdAt: string };
type MediaTab = 'photos' | 'files' | 'links';

const HEADING = Platform.OS === 'web' ? ('"Plus Jakarta Sans", Inter, system-ui, sans-serif' as any) : undefined;
const BODY = Platform.OS === 'web' ? ('Inter, system-ui, sans-serif' as any) : undefined;

function formatBytes(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return 'File';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatShortDate(iso?: string): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default function WebSharedMediaScreen() {
  const { user } = useAuth() as any;
  const role = resolveAppRole(user);
  if (user && (role === 'agent' || role === 'company') && Platform.OS === 'web') {
    return <WebPage bg="#F2F3F5"><SharedMediaContent /></WebPage>;
  }
  return <Batch4Shell screen="media"><SharedMediaContent /></Batch4Shell>;
}

function SharedMediaContent() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { width } = useWindowDimensions();
  const matchId: string | undefined = route?.params?.id || route?.params?.matchId;
  const groupId: string | undefined = route?.params?.groupId;
  const conversationName: string = String(route?.params?.conversationName || route?.params?.name || route?.params?.title || '').trim().replace(/^Media with\s+/i, '');

  const [tab, setTab] = useState<MediaTab>('photos');
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [files, setFiles] = useState<SharedFileItem[]>([]);
  const [links, setLinks] = useState<SharedLinkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [viewerIdx, setViewerIdx] = useState<number | null>(null);

  useEffect(() => {
    if (viewerIdx === null || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setViewerIdx(null);
      else if (e.key === 'ArrowRight' && photos.length > 1)
        setViewerIdx((i) => (i === null ? null : (i + 1) % photos.length));
      else if (e.key === 'ArrowLeft' && photos.length > 1)
        setViewerIdx((i) => (i === null ? null : (i - 1 + photos.length) % photos.length));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewerIdx, photos.length]);

  const back = () => {
    try {
      if (navigation.canGoBack?.()) navigation.goBack();
      else if (matchId) navigation.navigate('WebChat' as any, { matchId });
      else navigation.navigate('WebMessages' as any);
    } catch {
      /* no-op */
    }
  };

  const load = useCallback(async () => {
    if (!matchId) {
      setErr('No conversation selected');
      setLoading(false);
      return;
    }
    setLoading(true);
    setErr(null);
    try {
      const data = await getConversationSharedMedia(matchId, groupId);
      setPhotos(data.photos || []);
      setFiles(data.files || []);
      setLinks(data.links || []);
    } catch (e: any) {
      setErr(e?.message || 'Could not load shared media');
    } finally {
      setLoading(false);
    }
  }, [matchId, groupId]);

  useEffect(() => {
    void load();
  }, [load]);

  const openExternal = (url: string) => {
    if (!url) return;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      Linking.openURL(url).catch(() => {
        /* ignore */
      });
    }
  };

  const backLabel = conversationName ? `← Back to ${conversationName}` : '← Back to conversation';
  const isDesktop = width >= 1024;

  return (
    <ScrollView style={s.page} contentContainerStyle={s.pageContent} testID="shared-media-screen">
      <View style={[s.layout, isDesktop ? s.layoutDesktop : null]}>
        <Pressable
          onPress={back}
          accessibilityRole="button"
          accessibilityLabel={backLabel}
          testID="shared-media-back" hitSlop={{ top: 12, bottom: 12, left: 0, right: 0 }}
          style={({ focused }: any) => [s.backLink, focused ? s.focus : null]}
        >
          <Text style={s.backLinkText}>{backLabel}</Text>
        </Pressable>

        <View style={s.titleBlock}>
          <Text style={[s.title, { fontSize: width <= 340 ? 21 : 24 }]} accessibilityRole="header">
            Shared media
          </Text>
          <Text style={s.sub}>Photos, files, and links from this conversation</Text>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ flexGrow: 1 }}>
        <View style={[s.chips, { width: 'auto' as any }]} accessibilityRole={'tablist' as any} testID="shared-media-tabs">
          {([
            { key: 'photos' as const, label: `Photos (${photos.length})` },
            { key: 'files' as const, label: `Files (${files.length})` },
            { key: 'links' as const, label: `Links (${links.length})` },
          ]).map((t) => {
            const on = tab === t.key;
            return (
              <Pressable
                key={t.key}
                onPress={() => setTab(t.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={t.label}
                testID={`shared-media-tab-${t.key}`}
                style={({ focused }: any) => [s.chip, width <= 340 ? { paddingHorizontal: 10 } : null, on ? s.chipOn : null, focused ? s.focus : null]}
              >
                <Text numberOfLines={1} style={[s.chipText, on ? s.chipTextOn : null]}>{t.label}</Text>
              </Pressable>
            );
          })}
        </View>
        </ScrollView>

        {loading ? (
          <View style={s.grid} testID="shared-media-loading">
            {Array.from({ length: 6 }).map((_, i) => (
              <View key={i} style={[s.cell, s.skelCell]} />
            ))}
          </View>
        ) : err ? (
          <View style={s.errorCard} accessibilityRole="alert" testID="shared-media-error">
            <Text style={s.errorTitle}>Could not load shared media</Text>
            <Text style={s.errorSub}>{err}</Text>
            {matchId ? (
              <Pressable
                onPress={load}
                accessibilityRole="button"
                accessibilityLabel="Retry"
                testID="shared-media-retry"
                style={({ focused }: any) => [s.retryBtn, focused ? s.focus : null]}
              >
                <Text style={s.retryText}>Retry</Text>
              </Pressable>
            ) : null}
          </View>
        ) : tab === 'photos' ? (
          <>
            {photos.length === 0 ? (
              <View style={s.emptyCard} testID="shared-media-empty-photos">
                <Text style={s.emptyTitle}>No photos shared yet</Text>
                <Text style={s.emptySub}>Photos shared in this conversation will appear here.</Text>
              </View>
            ) : (
              <View style={s.grid} testID="shared-media-photo-grid">
                {photos.map((m, i) => (
                  <Pressable
                    key={`${m.messageId}-${i}`}
                    style={({ focused }: any) => [s.cell, focused ? s.focus : null]}
                    accessibilityRole="button"
                    accessibilityLabel={`Open shared photo ${i + 1} of ${photos.length}`}
                    testID={`shared-media-photo-${i}`}
                    onPress={() => setViewerIdx(i)}
                  >
                    <Image
                      source={{ uri: m.thumbnailUrl || m.url }}
                      style={s.img}
                      resizeMode="cover"
                      accessibilityLabel={`Shared photo ${i + 1}`}
                    />
                  </Pressable>
                ))}
              </View>
            )}

            {files.length > 0 ? (
              <View style={s.card} testID="shared-media-recent-files">
                <Text style={s.cardHeading}>Recent files</Text>
                {files.slice(0, 5).map((f, idx) => (
                  <View
                    key={`${f.messageId}-${idx}`}
                    style={[s.fileRow, idx > 0 ? s.fileRowBorder : null]}
                  >
                    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#111111" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><Path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><Polyline points="14,2 14,8 20,8" /></Svg>
                    <View style={s.fileMeta}>
                      <Text style={s.fileName}>
                        {f.name}
                      </Text>
                      <Text style={s.fileSub}>
                        {[formatBytes(f.sizeBytes), formatShortDate(f.createdAt)].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => openExternal(f.url)}
                      accessibilityRole="button"
                      accessibilityLabel={`Download ${f.name}`}
                      style={({ focused }: any) => [s.actionLink, focused ? s.focus : null]}
                    >
                      <Text style={s.actionLinkText}>Download</Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : null}
          </>
        ) : tab === 'files' ? (
          files.length === 0 ? (
            <View style={s.emptyCard} testID="shared-media-empty-files">
              <Text style={s.emptyTitle}>No files shared yet</Text>
              <Text style={s.emptySub}>PDFs and documents shared in this conversation will appear here.</Text>
            </View>
          ) : (
            <View style={s.card} testID="shared-media-files-list">
              {files.map((f, idx) => (
                <View
                  key={`${f.messageId}-${idx}`}
                  style={[s.fileRow, idx > 0 ? s.fileRowBorder : null]}
                >
                  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#111111" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><Path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><Polyline points="14,2 14,8 20,8" /></Svg>
                  <View style={s.fileMeta}>
                    <Text style={s.fileName}>
                      {f.name}
                    </Text>
                    <Text style={s.fileSub}>
                      {[formatBytes(f.sizeBytes), formatShortDate(f.createdAt)].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => openExternal(f.url)}
                    accessibilityRole="button"
                    accessibilityLabel={`Download ${f.name}`}
                    style={({ focused }: any) => [s.actionLink, focused ? s.focus : null]}
                  >
                    <Text style={s.actionLinkText}>Download</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          )
        ) : links.length === 0 ? (
          <View style={s.emptyCard} testID="shared-media-empty-links">
            <Text style={s.emptyTitle}>No links shared yet</Text>
            <Text style={s.emptySub}>Links sent in this conversation will appear here.</Text>
          </View>
        ) : (
          <View style={s.card} testID="shared-media-links-list">
            {links.map((lk, idx) => (
              <View
                key={`${lk.messageId}-${idx}`}
                style={[s.fileRow, idx > 0 ? s.fileRowBorder : null]}
              >
                <Feather name="link" size={18} color="#111111" />
                <View style={s.fileMeta}>
                  <Text style={s.fileName} numberOfLines={1}>
                    {lk.domain}
                  </Text>
                  <Text style={s.fileSub} numberOfLines={1}>
                    {[lk.snippet, formatShortDate(lk.createdAt)].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <Pressable
                  onPress={() => openExternal(lk.url)}
                  accessibilityRole="button"
                  accessibilityLabel={`Open link ${lk.domain}`}
                  style={({ focused }: any) => [s.actionLink, focused ? s.focus : null]}
                >
                  <Text style={s.actionLinkText}>Open</Text>
                </Pressable>
              </View>
            ))}
          </View>
        )}
      </View>

      <Modal
        visible={viewerIdx !== null && !!photos[viewerIdx]}
        transparent
        animationType="fade"
        onRequestClose={() => setViewerIdx(null)}
      >
        <View style={s.lightbox} accessibilityViewIsModal>
          <Pressable
            style={s.lbBackdrop}
            onPress={() => setViewerIdx(null)}
            accessibilityLabel="Close photo viewer"
            accessibilityRole="button"
          />
          {viewerIdx !== null && photos[viewerIdx] ? (
            <View style={s.lbCard}>
              <View style={s.lbBar}>
                <Text style={s.lbCount}>
                  {viewerIdx + 1} / {photos.length}
                </Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {photos.length > 1 ? (
                    <>
                      <Pressable
                        onPress={() => setViewerIdx((viewerIdx - 1 + photos.length) % photos.length)}
                        style={s.lbBtn}
                        accessibilityRole="button"
                        accessibilityLabel="Previous photo"
                      >
                        <Text style={s.lbBtnText}>‹</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => setViewerIdx((viewerIdx + 1) % photos.length)}
                        style={s.lbBtn}
                        accessibilityRole="button"
                        accessibilityLabel="Next photo"
                      >
                        <Text style={s.lbBtnText}>›</Text>
                      </Pressable>
                    </>
                  ) : null}
                  <Pressable
                    onPress={() => setViewerIdx(null)}
                    style={s.lbBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Close"
                  >
                    <Text style={s.lbBtnText}>✕</Text>
                  </Pressable>
                </View>
              </View>
              <Image
                source={{ uri: photos[viewerIdx].url }}
                style={s.lbImg}
                resizeMode="contain"
                accessibilityLabel={`Shared photo ${viewerIdx + 1}`}
              />
            </View>
          ) : null}
        </View>
      </Modal>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F2F3F5' },
  pageContent: { paddingBottom: 40 },
  layout: {
    width: '100%',
    maxWidth: 820,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 14,
  },
  layoutDesktop: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  backLink: {
    alignSelf: 'flex-start',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  backLinkText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#C62F28',
    fontFamily: BODY,
  },
  titleBlock: { gap: 0 },
  title: {
    fontSize: 24,
    fontWeight: '800',
    color: '#111111',
    letterSpacing: -0.4,
    fontFamily: HEADING,
  },
  sub: {
    fontSize: 14,
    color: '#4A4F55',
    lineHeight: 20,
    fontFamily: BODY,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    gap: 8,
    width: '100%',
  },
  chip: {
    height: 36,
    paddingHorizontal: 14,
    flexShrink: 0,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  chipOn: {
    backgroundColor: '#111111',
    borderColor: '#111111',
  },
  chipText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#111111',
    fontFamily: BODY,
  },
  chipTextOn: {
    color: '#FFFFFF',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  cell: {
    width: '31.5%' as any,
    aspectRatio: 1,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#E8E9EC',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  skelCell: {
    backgroundColor: '#E5E7EB',
  },
  img: { width: '100%', height: '100%' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
    padding: 18,
    gap: 12,
  },
  cardHeading: {
    fontSize: 16,
    fontWeight: '800',
    color: '#111111',
    marginBottom: 6,
    fontFamily: HEADING,
  },
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
  },
  fileRowBorder: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(17,17,17,0.08)',
  },
  fileMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  fileName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#111111',
    fontFamily: BODY,
  },
  fileSub: {
    fontSize: 14,
    color: '#4A4F55',
    fontFamily: BODY,
  },
  actionLink: {
    minHeight: 44,
    paddingHorizontal: 0,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  actionLinkText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#C62F28',
    fontFamily: BODY,
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
    paddingHorizontal: 20,
    paddingVertical: 32,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#111111',
    fontFamily: HEADING,
  },
  emptySub: {
    fontSize: 14,
    color: '#4A4F55',
    textAlign: 'center',
    lineHeight: 20,
    fontFamily: BODY,
  },
  errorCard: {
    backgroundColor: '#FFF1EF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(198,47,40,0.3)',
    padding: 16,
    gap: 10,
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#C62F28',
    fontFamily: HEADING,
  },
  errorSub: {
    fontSize: 14,
    color: '#4A4F55',
    lineHeight: 20,
    fontFamily: BODY,
  },
  retryBtn: {
    alignSelf: 'flex-start',
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: '#FF5A4A',
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  retryText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111111',
    fontFamily: BODY,
  },
  lightbox: {
    flex: 1,
    backgroundColor: 'rgba(17,17,17,0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  lbBackdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  lbCard: { width: '100%', maxWidth: 960, maxHeight: '92%' as any, zIndex: 1 },
  lbBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  lbCount: { color: '#FFFFFF', fontSize: 14, fontWeight: '700', fontFamily: BODY },
  lbBtn: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  lbBtnText: { color: '#FFFFFF', fontSize: 20, fontWeight: '700' },
  lbImg: { width: '100%', height: 560, borderRadius: 12 },
  focus: {
    outlineStyle: 'solid',
    outlineWidth: 2,
    outlineColor: '#111111',
    outlineOffset: 2,
  } as any,
});
