/**
 * Shared Media (Batch 4 Spec — R23: Photos, Files, Links).
 * Shared across mobile web, desktop web, iOS, and Android.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Image, Modal, Platform, useWindowDimensions } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Batch4Shell, { Batch4ShellContext } from '../../components/navigation/Batch4Shell';
import { useAuth } from '../../contexts/AuthContext';
import { resolveAppRole, isHostSide } from '../../utils/roleAccess';
import { WebPage } from './_shell';
import { Feather } from '../../components/VectorIcons';
import { SharedPiPill } from '../../components/ui/SharedPiPill';
import { ThreadMenu } from '../../components/messages/MessagesD3';
import { SharedFileRow, SharedExternalLinkRow, SharedMiniListingCard, sharedLinkMeta } from '../../components/messages/SharedMediaItems';
import {
  getConversationSharedMedia,
  type SharedFileItem,
  type SharedLinkItem,
} from '../../services/chatAttachmentService';

type PhotoItem = { url: string; thumbnailUrl?: string; messageId: string; createdAt: string };
type MediaTab = 'photos' | 'files' | 'links';

const HEADING = Platform.OS === 'web' ? ('"Plus Jakarta Sans", Inter, system-ui, sans-serif' as any) : 'PlusJakartaSans-Bold';
const BODY = Platform.OS === 'web' ? ('Inter, system-ui, sans-serif' as any) : 'Inter-Regular';

export default function WebSharedMediaScreen() {
  const { user } = useAuth() as any;
  const role = resolveAppRole(user);
  if (user && (role === 'agent' || role === 'company') && Platform.OS === 'web') {
    return <WebPage bg="#F2F3F5"><SharedMediaContent /></WebPage>;
  }
  return <Batch4Shell screen="media" customMobileHeader><SharedMediaContent /></Batch4Shell>;
}

function SharedMediaContent() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { user } = useAuth() as any;
  const viewerId: string | null = user?.id ?? null;
  const groupId: string | undefined = route?.params?.groupId;
  const matchId: string | undefined = route?.params?.id || route?.params?.matchId || (groupId ? 'group-' + groupId : undefined);
  const conversationName: string = String(route?.params?.conversationName || route?.params?.name || route?.params?.title || '').trim().replace(/^Media with\s+/i, '');
  const initial = route?.params?.tab;
  const [tab, setTab] = useState<MediaTab>(initial === 'files' || initial === 'links' ? initial : 'photos');
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [files, setFiles] = useState<SharedFileItem[]>([]);
  const [links, setLinks] = useState<SharedLinkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [viewerIdx, setViewerIdx] = useState<number | null>(null);
  const [menu, setMenu] = useState(false);
  const [gridWidth, setGridWidth] = useState(0);
  const request = useRef(0);
  const inShell = React.useContext(Batch4ShellContext);

  useEffect(() => {
    if (viewerIdx === null || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setViewerIdx(null);
      else if (e.key === 'ArrowRight' && photos.length > 1)
        setViewerIdx((i) => (i === null ? null : (i + 1) % photos.length));
      else if (e.key === 'ArrowLeft' && photos.length > 1)
        setViewerIdx((i) => (i === null ? null : (i + photos.length - 1) % photos.length));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewerIdx, photos.length]);

  const go = (target: string, params?: any) => {
    let rootNav = navigation;
    while (rootNav?.getParent?.()) rootNav = rootNav.getParent();
    const n = rootNav?.getState?.()?.routeNames?.includes(target) ? rootNav : navigation;
    n.navigate(target, params);
  };
  const back = () => {
    try {
      if (navigation.canGoBack?.()) navigation.goBack();
      else if (Platform.OS !== 'web') go('Main', { screen: 'Messages' });
      else if (matchId) navigation.navigate('WebChat' as any, { matchId });
      else navigation.navigate('WebMessages' as any);
    } catch { /* no-op */ }
  };
  const openMessages = () => {
    try {
      if (Platform.OS === 'web') go('WebMessages');
      else go('Main', { screen: 'Messages', params: { screen: 'MessagesList' } });
    } catch { back(); }
  };
  const openPi = () => {
    try {
      if (Platform.OS === 'web' || isHostSide(resolveAppRole(user))) go('WebAIAssistant');
      else go('Main', { screen: 'Pi' });
    } catch { /* unavailable route */ }
  };

  const load = useCallback(async () => {
    const id = ++request.current;
    if (!matchId) {
      setErr("Couldn't load shared media. Try again.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setErr(null);
    try {
      const data = await getConversationSharedMedia(matchId, groupId);
      if (id !== request.current) return;
      setPhotos(data.photos || []);
      setFiles(data.files || []);
      setLinks(data.links || []);
    } catch {
      if (id === request.current) setErr("Couldn't load shared media. Try again.");
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [matchId, groupId]);

  useEffect(() => {
    void load();
    return () => { request.current++; };
  }, [load]);

  const backLabel = conversationName ? '← Back to ' + conversationName : '← Back to conversation';
  const isDesktop = Platform.OS === 'web' && width >= 1024;
  const narrow = width <= 359;
  const cell = gridWidth > 0 ? Math.floor(((gridWidth - 12) / 3) * 100) / 100 : 0;
  const listings = links.filter((l) => !!l.listingId);
  const external = links.filter((l) => !l.listingId);
  const empty = (key: MediaTab, icon: string, title: string, body: string) => (
    <View style={s.emptyCard} testID={'shared-media-empty-' + key}>
      <View style={s.emptyIcon}><Feather name={icon as any} size={24} color="#111111" /></View>
      <Text accessibilityRole="header" style={s.emptyTitle}>{title}</Text>
      <Text style={[s.sub, { textAlign: 'center' }]}>{body}</Text>
    </View>
  );

  return (
    <View style={s.page} testID="shared-media-screen">
      {!isDesktop ? (
        <View style={{ backgroundColor: '#FFFFFF', paddingTop: Platform.OS === 'web' ? 0 : insets.top }}>
          <View style={[s.header, narrow ? { paddingHorizontal: 2, gap: 1 } : null]}>
            <Pressable onPress={back} accessibilityRole="button" accessibilityLabel={conversationName ? 'Back to ' + conversationName : 'Back to conversation'}
              testID="shared-media-back" style={({ focused }: any) => [s.iconButton, focused ? s.focus : null]}>
              <Feather name={'arrow-left' as any} size={22} color="#111111" />
            </Pressable>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.title} accessibilityRole="header">Shared media</Text>
              {conversationName ? <Text style={s.sub}>{conversationName}</Text> : null}
            </View>
            <View style={{ minHeight: 44, justifyContent: 'center', flexShrink: 0 }}><SharedPiPill onPress={openPi} label="Ask Pi" /></View>
            <Pressable onPress={() => setMenu(true)} accessibilityRole="button" accessibilityLabel="Conversation options" style={s.iconButton}>
              <Feather name={'more-horizontal' as any} size={22} color="#111111" />
            </Pressable>
          </View>
        </View>
      ) : null}
      <ThreadMenu visible={menu} onClose={() => setMenu(false)} items={[
        { id: 'conversation', label: 'Back to conversation', icon: 'message-circle', onPress: back },
        { id: 'refresh', label: 'Refresh', icon: 'refresh-cw', onPress: () => { void load(); } },
        { id: 'messages', label: 'All messages', icon: 'inbox', onPress: openMessages },
      ]} />
      <ScrollView style={s.page} contentContainerStyle={[s.pageContent, Platform.OS !== 'web' && !inShell ? { paddingBottom: 40 + insets.bottom } : null]}>
        <View style={[s.layout, isDesktop ? s.layoutDesktop : null, narrow ? { paddingHorizontal: 12, paddingTop: 12 } : null]}>
          {isDesktop ? (
            <>
              <Pressable onPress={back} accessibilityRole="button" accessibilityLabel={backLabel} testID="shared-media-back"
                style={({ focused }: any) => [s.backLink, focused ? s.focus : null]}>
                <Text style={s.backLinkText}>{backLabel}</Text>
              </Pressable>
              <View style={s.titleBlock}>
                <Text style={[s.title, { fontSize: 28, lineHeight: 34 }]} accessibilityRole="header">Shared media</Text>
                <Text style={s.sub}>Photos, files, and links from this conversation</Text>
              </View>
            </>
          ) : null}

          <View style={[s.chips, narrow ? { padding: 3, gap: 2 } : null]} accessibilityRole={'tablist' as any} accessibilityLabel="Shared media" testID="shared-media-tabs">
            {([
              { key: 'photos' as const, label: 'Photos (' + photos.length + ')' },
              { key: 'files' as const, label: 'Files (' + files.length + ')' },
              { key: 'links' as const, label: 'Links (' + links.length + ')' },
            ]).map((t) => {
              const on = tab === t.key;
              return (
                <Pressable key={t.key} onPress={() => setTab(t.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}
                  accessibilityLabel={t.label} testID={'shared-media-tab-' + t.key}
                  style={({ focused }: any) => [s.chip, on ? s.chipOn : null, focused ? s.focus : null]}>
                  <Text numberOfLines={1} style={[s.chipText, on ? s.chipTextOn : null]}>{t.label}</Text>
                </Pressable>
              );
            })}
          </View>

          {loading ? (
            <View onLayout={(e) => setGridWidth(e.nativeEvent.layout.width)} style={tab === 'photos' ? s.grid : { gap: 12 }} testID="shared-media-loading"
              accessibilityLabel="Loading shared media">
              {Array.from({ length: 6 }).map((_, i) => (
                <View key={i} style={tab === 'photos' ? [s.cell, cell ? { width: cell, height: cell } : null, s.skelCell] : { height: 68, borderRadius: 12, backgroundColor: '#E5E7EB' }} />
              ))}
            </View>
          ) : err ? (
            <View style={s.errorCard} accessibilityRole="alert" testID="shared-media-error">
              <Text style={s.errorSub}>{err}</Text>
              <Pressable onPress={load} accessibilityRole="button" accessibilityLabel="Retry" testID="shared-media-retry"
                style={({ focused }: any) => [s.retryBtn, focused ? s.focus : null]}>
                <Text style={s.retryText}>Retry</Text>
              </Pressable>
            </View>
          ) : tab === 'photos' ? (
            photos.length === 0 ? empty('photos', 'image', 'No photos shared yet', 'Photos sent in this conversation will appear here.') : (
              <View onLayout={(e) => setGridWidth(e.nativeEvent.layout.width)} style={s.grid} testID="shared-media-photo-grid">
                {photos.map((m, i) => (
                  <Pressable key={m.messageId + '-' + i} style={({ focused }: any) => [s.cell, cell ? { width: cell, height: cell } : null, focused ? s.focus : null]}
                    accessibilityRole="button" accessibilityLabel={'Open shared photo ' + (i + 1) + ' of ' + photos.length}
                    testID={'shared-media-photo-' + i} onPress={() => setViewerIdx(i)}>
                    <Image source={{ uri: m.thumbnailUrl || m.url }} style={s.img} resizeMode="cover" accessibilityLabel={'Shared photo ' + (i + 1)} />
                  </Pressable>
                ))}
              </View>
            )
          ) : tab === 'files' ? (
            files.length === 0 ? empty('files', 'file-text', 'No files shared yet', 'Files sent in this conversation will appear here.') : (
              <View style={[s.list, narrow ? { paddingHorizontal: 10 } : null]} testID="shared-media-files-list">
                {files.map((f, i) => <SharedFileRow key={f.messageId + '-' + i} file={f} first={i === 0} />)}
              </View>
            )
          ) : links.length === 0 ? (
            empty('links', 'link', 'No links shared yet', 'Links and listings sent in this conversation will appear here.')
          ) : (
            <View style={{ gap: 14 }} testID="shared-media-links-list">
              {listings.length ? (
                <View style={isDesktop ? { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6, rowGap: 12 } as any : { gap: 14 }}>
                  {listings.map((lk, i) => (
                    <View key={lk.messageId + '-' + i} style={isDesktop ? { width: '50%', paddingHorizontal: 6 } : null}>
                      <SharedMiniListingCard listingId={lk.listingId!} meta={sharedLinkMeta(lk, viewerId, true)} />
                    </View>
                  ))}
                </View>
              ) : null}
              {external.length ? (
                <View style={[s.list, narrow ? { paddingHorizontal: 10 } : null]}>
                  {external.map((lk, i) => <SharedExternalLinkRow key={lk.messageId + '-' + i} link={lk} meta={sharedLinkMeta(lk, viewerId)} first={i === 0} />)}
                </View>
              ) : null}
            </View>
          )}
        </View>
      </ScrollView>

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
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F2F3F5' },
  pageContent: { paddingBottom: 40 },
  header: { minHeight: 64, paddingVertical: 8, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: 'rgba(17,17,17,0.08)' },
  iconButton: { width: 44, height: 44, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  layout: { width: '100%', alignSelf: 'center', paddingHorizontal: 16, paddingTop: 16, gap: 14 },
  layoutDesktop: { maxWidth: 1000, paddingHorizontal: 32, paddingTop: 28, paddingBottom: 28 },
  backLink: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  backLinkText: { fontSize: 14, fontWeight: '600', color: '#C62F28', fontFamily: BODY, textDecorationLine: 'underline' },
  titleBlock: { gap: 0 },
  title: { fontSize: 17, lineHeight: 22, fontWeight: '700', color: '#111111', fontFamily: HEADING },
  sub: { fontSize: 14, color: '#4B5563', lineHeight: 20, fontFamily: BODY },
  chips: { flexDirection: 'row', flexWrap: 'nowrap', gap: 4, padding: 4, width: '100%', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', borderRadius: 14 },
  chip: { flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: 2, borderRadius: 10, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: '#111111' },
  chipText: { fontSize: 14, fontWeight: '600', color: '#111111', fontFamily: BODY, textAlign: 'center' },
  chipTextOn: { color: '#FFFFFF' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, width: '100%' },
  cell: { width: '32%' as any, aspectRatio: 1, borderRadius: 12, overflow: 'hidden', backgroundColor: '#E8E9EC' },
  skelCell: { backgroundColor: '#E5E7EB' },
  img: { width: '100%', height: '100%' },
  list: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', paddingHorizontal: 14, minWidth: 0 },
  emptyCard: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', paddingHorizontal: 16, paddingVertical: 24, alignItems: 'center', gap: 8 },
  emptyIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#F2F3F5', alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: '#111111', fontFamily: HEADING, textAlign: 'center' },
  errorCard: { backgroundColor: '#FFF1EF', borderRadius: 16, borderWidth: 1, borderColor: 'rgba(198,47,40,0.3)', padding: 16, gap: 10 },
  errorSub: { fontSize: 14, color: '#C62F28', lineHeight: 20, fontFamily: BODY },
  retryBtn: { alignSelf: 'flex-start', minHeight: 44, borderRadius: 12, backgroundColor: '#FF5A4A', paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  retryText: { fontSize: 15, fontWeight: '700', color: '#111111', fontFamily: BODY },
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
