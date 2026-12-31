/**
 * CTO-246: dismissible announcement card at the top of Places (renters) and the host Dashboard,
 * plus the "Announcement dismissed · Undo" toast. Dismissal persists per user on the server.
 * Announcements never appear in Messages.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Image, Platform, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { getMyAnnouncements, setMyAnnouncementState, rhomeLinkPath, type MyAnnouncement } from '../../services/announcementService';
import { ANNOUNCEMENT_STRINGS as S } from '../../constants/announcementStrings';
import { useSidebarInsets } from '../web/SidebarPanel';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { navigationRef } from '../../navigation/navigationRef';

type Ctx = {
  items: MyAnnouncement[];
  reload: () => Promise<void>;
  dismissCard: (id: string) => Promise<void>;
  undoCard: (id: string) => Promise<void>;
  dismissRow: (id: string) => Promise<void>;
  markRead: (id: string) => Promise<void>;
  undoId: string | null;
};
const AnnCtx = createContext<Ctx | null>(null);

export function AnnouncementsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth() as any;
  const uid = user?.id ?? null;
  const [items, setItems] = useState<MyAnnouncement[]>([]);
  const [undoId, setUndoId] = useState<string | null>(null);
  const reload = useCallback(async () => {
    if (!uid) { setItems([]); return; }
    setItems(await getMyAnnouncements());
  }, [uid]);
  useEffect(() => {
    if (!uid) return;
    void import('./SignupMarketingOptIns').then((m) => m.applyPendingSignupMarketingChoices()).catch(() => {}).finally(() => { void reload(); });
  }, [reload, uid]);
  const patch = (id: string, p: Partial<MyAnnouncement>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const dismissCard = useCallback(async (id: string) => {
    patch(id, { card_dismissed: true, read: true });
    setUndoId(id);
    await setMyAnnouncementState(id, 'dismiss_card');
  }, []);
  const undoCard = useCallback(async (id: string) => {
    patch(id, { card_dismissed: false });
    setUndoId(null);
    await setMyAnnouncementState(id, 'undo_card');
  }, []);
  const dismissRow = useCallback(async (id: string) => {
    patch(id, { row_dismissed: true, read: true });
    await setMyAnnouncementState(id, 'dismiss_row');
  }, []);
  const markRead = useCallback(async (id: string) => {
    patch(id, { read: true });
    await setMyAnnouncementState(id, 'read');
  }, []);
  useEffect(() => {
    if (!undoId) return;
    const t = setTimeout(() => setUndoId(null), 8000);
    return () => clearTimeout(t);
  }, [undoId]);
  const value = useMemo(() => ({ items, reload, dismissCard, undoCard, dismissRow, markRead, undoId }), [items, reload, dismissCard, undoCard, dismissRow, markRead, undoId]);
  return <AnnCtx.Provider value={value}>{children}</AnnCtx.Provider>;
}

export function useAnnouncements(): Ctx {
  const c = useContext(AnnCtx);
  const [items, setItems] = useState<MyAnnouncement[]>([]);
  // Fallback when no provider is mounted: load locally.
  const reload = useCallback(async () => { setItems(await getMyAnnouncements()); }, []);
  useEffect(() => { if (!c) void reload(); }, [c, reload]);
  const [undoId, setUndoId] = useState<string | null>(null);
  if (c) return c;
  const patch = (id: string, p: Partial<MyAnnouncement>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...p } : x)));
  return {
    items, reload, undoId,
    dismissCard: async (id) => { patch(id, { card_dismissed: true, read: true }); setUndoId(id); await setMyAnnouncementState(id, 'dismiss_card'); },
    undoCard: async (id) => { patch(id, { card_dismissed: false }); setUndoId(null); await setMyAnnouncementState(id, 'undo_card'); },
    dismissRow: async (id) => { patch(id, { row_dismissed: true }); await setMyAnnouncementState(id, 'dismiss_row'); },
    markRead: async (id) => { patch(id, { read: true }); await setMyAnnouncementState(id, 'read'); },
  };
}

/** Web path -> in-app screen. Unknown rhomeapp.io paths open in an in-app browser, so the button is never dead. */
const NATIVE_ROUTES: [RegExp, string][] = [
  [/^\/(places|discover|explore)?\/?$/, 'WebDiscover'],
  [/^\/roommates\/?$/, 'WebRoommates'],
  [/^\/groups\/?$/, 'WebGroups'],
  [/^\/messages\/?$/, 'WebMessages'],
  [/^\/profile\/?$/, 'WebProfile'],
  [/^\/settings\/?$/, 'WebSettings'],
  [/^\/settings\/notifications\/?$/, 'WebNotificationPreferences'],
  [/^\/notifications\/?$/, 'WebNotifications'],
  [/^\/events\/?$/, 'WebEvents'],
  [/^\/plans\/?$/, 'WebPlans'],
  [/^\/invite-friends\/?$/, 'WebInviteFriends'],
  [/^\/host\/dashboard\/?$/, 'WebHostDashboard'],
  [/^\/host\/listings\/?$/, 'WebMyListings'],
  [/^\/saved\/listings\/?$/, 'WebSavedListings'],
];

export function nativeScreenForPath(path: string): string | null {
  const clean = path.split(/[?#]/)[0] || '/';
  for (const [re, screen] of NATIVE_ROUTES) if (re.test(clean)) return screen;
  return null;
}

function openLink(url: string | null) {
  const path = rhomeLinkPath(url);
  if (!path) return;
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') window.location.assign(path);
    return;
  }
  const screen = nativeScreenForPath(path);
  if (screen) {
    try {
      if (navigationRef.isReady()) { navigationRef.navigate(screen as never); return; }
    } catch { /* fall through to the in-app browser */ }
  }
  const abs = 'https://rhomeapp.io' + (path.startsWith('/') ? path : '/' + path);
  WebBrowser.openBrowserAsync(abs).catch(() => { Linking.openURL(abs).catch(() => {}); });
}

export function AnnouncementCard({ item, onDismiss, onOpen }: { item: MyAnnouncement; onDismiss: () => void; onOpen?: () => void }) {
  return (
    <Pressable onPress={onOpen} style={st.card} testID="announcement-card" accessibilityRole="summary">
      <View style={st.top}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {!item.read ? <View style={st.dot} testID="announcement-unread-dot" /> : null}
          <Text style={st.label}>{S.cardLabel}</Text>
        </View>
        <Pressable onPress={onDismiss} accessibilityRole="button" accessibilityLabel={S.dismissCard} style={st.x} testID="announcement-card-dismiss" hitSlop={4}>
          <Feather name="x" size={20} color="#55595E" />
        </Pressable>
      </View>
      {item.image_url ? <Image source={{ uri: item.image_url }} style={st.image} accessibilityIgnoresInvertColors /> : null}
      <Text style={st.title}>{item.title}</Text>
      <Text style={st.body}>{item.body}</Text>
      {item.cta_label ? (
        <Pressable onPress={() => { onOpen?.(); void setMyAnnouncementState(item.id, 'click'); openLink(item.cta_url); }} accessibilityRole="button" style={st.cta} testID="announcement-card-cta">
          <Text style={st.ctaText}>{item.cta_label}</Text>
        </Pressable>
      ) : null}
    </Pressable>
  );
}

export function useHasAnnouncementBanner(): boolean {
  const ctx = useContext(AnnCtx);
  return !!ctx && (ctx.items.some((x) => !x.card_dismissed) || !!ctx.undoId);
}

/** Place at the top of Places (renter) or the host Dashboard. Renders nothing when there is no announcement. */
export default function AnnouncementBanner({ embedded = false }: { embedded?: boolean }) {
  const a = useAnnouncements();
  const { width } = useWindowDimensions();
  // Mobile web: the fixed logo/search header overlays the top of the page content.
  const mobileWebTop = Platform.OS === 'web' && width < 768 ? 56 : 0;
  // Desktop web: the fixed sidebar overlays the left edge; keep the card in the content column.
  const sidebarLeft = Platform.OS === 'web' ? useSidebarInsets().paddingLeft : 0;
  const card = a.items.find((x) => !x.card_dismissed);
  const undo = a.undoId ? a.items.find((x) => x.id === a.undoId) : null;
  useEffect(() => {
    if (card) void setMyAnnouncementState(card.id, 'seen');
    // Opening the screen marks the shown announcement read.
  }, [card?.id]);
  if (!card && !undo) return null;
  return (
    <View style={[st.wrap, embedded ? { paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, marginBottom: 14, maxWidth: '100%', alignSelf: 'stretch' } : [mobileWebTop ? { paddingTop: mobileWebTop } : null, sidebarLeft ? { marginLeft: sidebarLeft, alignSelf: 'stretch', maxWidth: '100%', width: `calc(100% - ${sidebarLeft}px)` as any } : null]]}>
      {card ? <AnnouncementCard item={card} onDismiss={() => void a.dismissCard(card.id)} /> : null}
      {!card && undo ? (
        <View style={st.toast} testID="announcement-dismissed-toast" accessibilityLiveRegion="polite">
          <Text style={st.toastText}>{S.dismissed}</Text>
          <Pressable onPress={() => void a.undoCard(undo.id)} accessibilityRole="button" style={st.undoBtn} testID="announcement-undo">
            <Text style={st.undoText}>{S.undo}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 4, width: '100%', maxWidth: 1180, alignSelf: 'center' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, gap: 8, borderWidth: 1, borderColor: 'rgba(255,90,74,0.35)', ...(Platform.OS === 'web' ? ({ boxShadow: '0 6px 18px rgba(17,17,17,0.06)' } as any) : { elevation: 2 }) },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#FF5A4A' },
  label: { fontSize: 14, fontWeight: '700', color: '#C62F28' },
  x: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -12, marginTop: -12 },
  image: { width: '100%', height: 150, borderRadius: 12, backgroundColor: '#F2F3F5' },
  title: { fontSize: 18, fontWeight: '800', color: '#111111' },
  body: { fontSize: 15, lineHeight: 22, color: '#3C4043' },
  cta: { alignSelf: 'flex-start', backgroundColor: '#FF5A4A', borderRadius: 999, paddingHorizontal: 18, minHeight: 44, justifyContent: 'center' },
  ctaText: { color: '#111111', fontWeight: '700', fontSize: 15 },
  toast: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#111111', borderRadius: 12, paddingLeft: 16, paddingRight: 6, minHeight: 48 },
  toastText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  undoBtn: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center' },
  undoText: { color: '#FF8A7E', fontSize: 15, fontWeight: '800' },
});
