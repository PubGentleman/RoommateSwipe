import { DeckFitDisabled } from './DeckFit';
import { DeckToast, DeckToastProfileContext } from './DeckToast';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DECK_PROFILE_BUTTON_SIZE, DeckActionRow, DeckBookmark, DeckProfileHeader, type DeckActionRowProps, type DeckProfileMenuItem } from './SharedDeckCard';

export type LocalShortlistKind = 'roommates' | 'host-groups' | 'renter-groups';
type Listener = () => void;
const listeners = new Map<string, Set<Listener>>();
type ToastListener = (toast: boolean, error: string | null) => void;
const toastListeners = new Map<string, Set<ToastListener>>();
const writes = new Map<string, Promise<void>>();

/** Private, device-local bookmarks. Only identifiers are stored. */
export function shortlistStorageKey(userId: string, kind: LocalShortlistKind) {
  return kind === 'roommates' ? '@rhome/saved_roommates_' + userId : '@rhome/saved_' + kind + '_' + userId;
}
async function readIds(key: string): Promise<Set<string>> {
  const raw = await AsyncStorage.getItem(key);
  const parsed = raw ? JSON.parse(raw) : [];
  return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
}

export function useLocalDeckShortlist(userId: string | null | undefined, kind: LocalShortlistKind) {
  const [ids, setIds] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const key = userId ? shortlistStorageKey(userId, kind) : '';

  useEffect(() => {
    let alive = true;
    setIds(new Set());
    if (!key) return;
    const load = () => { void readIds(key).then((v) => { if (alive) setIds(v); }).catch(() => undefined); };
    load();
    if (!listeners.has(key)) listeners.set(key, new Set());
    listeners.get(key)!.add(load);
    return () => {
      alive = false;
      listeners.get(key)?.delete(load);
    };
  }, [key]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  useEffect(() => {
    if (!key) return;
    const fn: ToastListener = (nextToast, nextError) => {
      setError(nextError);
      setToast(nextToast);
      if (timer.current) clearTimeout(timer.current);
      if (nextToast) timer.current = setTimeout(() => setToast(false), 3000);
    };
    if (!toastListeners.has(key)) toastListeners.set(key, new Set());
    toastListeners.get(key)!.add(fn);
    return () => {
      toastListeners.get(key)?.delete(fn);
    };
  }, [key]);

  const publish = useCallback((nextToast: boolean, nextError: string | null) => {
    if (!key) { setError(nextError); return; }
    toastListeners.get(key)?.forEach((fn) => fn(nextToast, nextError));
  }, [key]);

  const toggle = useCallback((id: string) => {
    if (!key) {
      setError('Sign in to save to Shortlist.');
      return;
    }
    const previous = writes.get(key) || Promise.resolve();
    const task = previous.then(async () => {
      const next = await readIds(key);
      const saved = !next.has(String(id));
      if (saved) next.add(String(id)); else next.delete(String(id));
      await AsyncStorage.setItem(key, JSON.stringify([...next]));
      listeners.get(key)?.forEach((l) => l());
      publish(saved, null);
    }).catch(() => { publish(false, 'Could not update shortlist'); });
    writes.set(key, task);
  }, [key, publish]);

  return { ids, toggle, open, setOpen, toast, setToast, error, setError };
}

export interface LocalShortlistEntry {
  id: string;
  name: string;
  subtitle?: string;
  fit?: string | null;
  onOpen: () => void;
  onLike?: () => void;
  likeDisabled?: boolean;
}

export function DeckShortlistButton({ count, onPress, testID }: { count: number; onPress: () => void; testID: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={'Shortlist (' + count + ')'} testID={testID} style={s.chip}>
      <Feather name="bookmark" size={16} color="#111111" />
      <Text style={s.chipText}>{'Shortlist (' + count + ')'}</Text>
    </Pressable>
  );
}

export function DeckShortlistUI({ state, entries, desktop, empty = "Save renters you want to come back to. Tap the bookmark on any card.", testIDPrefix }: {
  state: ReturnType<typeof useLocalDeckShortlist>;
  entries: LocalShortlistEntry[];
  desktop?: boolean;
  empty?: string;
  testIDPrefix: string;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const visible = entries.filter((e) => state.ids.has(e.id));
  // Defer opening a different native modal until this sheet has closed.
  const afterClose = (fn: () => void) => {
    state.setOpen(false);
    if (Platform.OS === 'ios') setTimeout(fn, 350); else fn();
  };
  return (
    <>
      <Modal visible={state.open} transparent animationType="fade" onRequestClose={() => state.setOpen(false)}>
        <View style={[s.backdrop, desktop ? s.desktopBackdrop : null]}>
          <View testID={testIDPrefix + '-shortlist-sheet'} style={[s.sheet, desktop
            ? { width: 480, maxWidth: '100%', maxHeight: height, height: '100%', borderRadius: 0 }
            : { paddingTop: 16 + insets.top, paddingBottom: 16 + insets.bottom }]}>
            <View style={s.sheetHead}>
              <Text style={s.title} accessibilityRole="header">{'Shortlist (' + state.ids.size + ')'}</Text>
              <Pressable onPress={() => state.setOpen(false)} accessibilityRole="button" accessibilityLabel="Close Shortlist" style={s.close}>
                <Feather name="x" size={20} color="#111111" />
              </Pressable>
            </View>
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 12, paddingBottom: 16 }}>
              {state.ids.size === 0 ? <Text style={s.text}>{empty}</Text> : null}
              {visible.map((e) => (
                <View key={e.id} style={s.row} testID={testIDPrefix + '-shortlist-row-' + e.id}>
                  <Text style={s.name}>{e.name}</Text>
                  {e.subtitle ? <Text style={s.text}>{e.subtitle}</Text> : null}
                  {e.fit ? <Text style={s.text}>{e.fit}</Text> : null}
                  <View style={s.actions}>
                    <Pressable accessibilityRole="button" style={s.button} onPress={() => afterClose(e.onOpen)}><Text style={s.buttonText}>Open profile</Text></Pressable>
                    {e.onLike ? (
                      <Pressable accessibilityRole="button" disabled={e.likeDisabled} style={[s.button, { backgroundColor: e.likeDisabled ? '#F2F3F5' : '#FF5A4A' }]}
                        onPress={() => afterClose(() => e.onLike?.())}><Text style={s.buttonText}>{e.likeDisabled ? 'Liked' : 'Like'}</Text></Pressable>
                    ) : null}
                    <Pressable accessibilityRole="button" style={s.button} onPress={() => state.toggle(e.id)}><Text style={s.buttonText}>Remove</Text></Pressable>
                  </View>
                </View>
              ))}
              {[...state.ids].filter((id) => !visible.some((e) => e.id === id)).map((id) => (
                <View key={id} style={s.row}>
                  <Text style={s.text}>Saved item not currently available in this deck.</Text>
                  <Pressable accessibilityRole="button" style={[s.button, { alignSelf: 'flex-start' }]} onPress={() => state.toggle(id)}>
                    <Text style={s.buttonText}>Remove</Text>
                  </Pressable>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
      {state.toast || state.error ? (
        <DeckToast signature={String(state.toast) + ":" + String(state.error || "")} dedupeKey={testIDPrefix + "-shortlist"}>
          <View style={s.toast} accessibilityLiveRegion="polite" testID={testIDPrefix + '-shortlist-toast'}>
            <Text style={[s.text, { color: '#111111' }]}>{state.error || 'Saved to Shortlist · '}</Text>
            {state.toast ? (
              <Pressable accessibilityRole="button" accessibilityLabel="View Shortlist" style={s.view}
                onPress={() => { state.setToast(false); state.setOpen(true); }}>
                <Text style={s.link}>View</Text>
              </Pressable>
            ) : (
              <Pressable accessibilityRole="button" accessibilityLabel="Dismiss" style={s.view} onPress={() => state.setError(null)}>
                <Feather name="x" size={16} color="#111111" />
              </Pressable>
            )}
          </View>
        </DeckToast>
      ) : null}
    </>
  );
}

export function DeckShortlistRail({ entries, onSeeAll, testIDPrefix }: {
  entries: LocalShortlistEntry[];
  onSeeAll: () => void;
  testIDPrefix: string;
}) {
  return (
    <View style={s.rail} testID={testIDPrefix + '-shortlist-rail'}>
      <View style={s.sheetHead}>
        <Text style={s.railTitle}>Shortlist</Text>
        <Pressable onPress={onSeeAll} accessibilityRole="button" style={s.view}><Text style={s.link}>See all</Text></Pressable>
      </View>
      {entries.length === 0 ? <Text style={s.text}>Save renters you want to come back to. Tap the bookmark on any card.</Text> : null}
      {entries.slice(0, 3).map((e) => (
        <Pressable key={e.id} onPress={e.onOpen} accessibilityRole="button" accessibilityLabel={'Open ' + e.name} style={s.row}>
          <Text style={s.name}>{e.name}</Text>
          {e.subtitle ? <Text style={s.text}>{e.subtitle}</Text> : null}
          {e.fit ? <Text style={s.text}>{e.fit}</Text> : null}
        </Pressable>
      ))}
    </View>
  );
}

export function DeckProfilePanel({ visible, title, onClose, bookmark, menuItems, children, footer, overlay, testID, reducedMotion = false }: {
  visible: boolean;
  title: string;
  onClose: () => void;
  bookmark?: React.ReactNode;
  menuItems?: DeckProfileMenuItem[];
  children?: React.ReactNode;
  footer?: DeckActionRowProps | React.ReactElement | null;
  overlay?: React.ReactNode;
  testID: string;
  reducedMotion?: boolean;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const desktop = Platform.OS === 'web' && width >= 1024;
  return (
    <Modal visible={visible} transparent animationType={reducedMotion ? 'fade' : 'slide'} onRequestClose={onClose}>
      <View style={[s.backdrop, desktop && s.desktopBackdrop, desktop && ({ pointerEvents: 'box-none' } as any)]}>
        {desktop ? <Pressable accessibilityLabel="Close profile panel" onPress={onClose} style={StyleSheet.absoluteFill} /> : null}
        <View testID={testID} style={[s.sheet, desktop
          ? { width: 480, maxWidth: '100%', borderRadius: 0 }
          : { paddingTop: 12 + insets.top, paddingBottom: 12 + insets.bottom }]}>
          <DeckProfileHeader key={title} title={title} bookmark={bookmark} menuItems={menuItems} onClose={onClose} menuTestID={testID + '-more'} />
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 12, paddingBottom: 20 }}>
            {children}
            {!desktop && height < 667 ? <Text style={s.text} testID="deck-profile-privacy">Likes stay private until they're mutual.</Text> : null}
          </ScrollView>
          {footer ? (
            <DeckFitDisabled><DeckToastProfileContext.Provider value={true}>
            <View style={s.footer} testID={testID + '-footer'}>
              {React.isValidElement(footer) ? footer : <DeckActionRow buttonSize={DECK_PROFILE_BUTTON_SIZE} {...(footer as DeckActionRowProps)} style={{ marginTop: 0 }} />}
            </View>
            </DeckToastProfileContext.Provider></DeckFitDisabled>
          ) : null}
          {overlay}
        </View>
      </View>
    </Modal>
  );
}

const body = { fontFamily: Platform.OS === 'web' ? "'Inter', system-ui, sans-serif" : 'Inter' };
export const deckPanelStyles = StyleSheet.create({
  heading: { ...body, fontSize: 16, fontWeight: '700', color: '#111111', marginBottom: 4 },
  text: { ...body, fontSize: 14, lineHeight: 20, color: '#111111' },
  image: { width: '100%', height: 240, borderRadius: 12 },
  insight: { backgroundColor: '#FFF1EF', borderRadius: 12, padding: 12, gap: 6 },
});

const s = StyleSheet.create({
  chip: { minHeight: 44, paddingHorizontal: 12, borderRadius: 22, borderWidth: 1, borderColor: 'rgba(17,17,17,0.12)', backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  chipText: { ...body, fontSize: 14, fontWeight: '500', color: '#111111' },
  backdrop: { flex: 1, backgroundColor: 'rgba(17,17,17,0.25)' },
  desktopBackdrop: { alignItems: 'flex-end', justifyContent: 'flex-start', backgroundColor: 'rgba(17,17,17,0.12)' },
  sheet: { width: '100%', flex: 1, backgroundColor: '#FFFFFF', padding: 16 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 },
  title: { ...body, fontSize: 20, fontWeight: '800', color: '#111111' },
  railTitle: { ...body, fontSize: 18, fontWeight: '800', color: '#111111' },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F2F3F5' },
  text: { ...body, fontSize: 14, lineHeight: 20, color: '#5F6368' },
  name: { ...body, fontSize: 15, fontWeight: '700', color: '#111111' },
  row: { padding: 12, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', gap: 6, marginBottom: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  button: { minHeight: 44, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(17,17,17,0.16)', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  buttonText: { ...body, fontSize: 14, fontWeight: '500', color: '#111111' },
  toastWrap: { position: Platform.OS === 'web' ? ('fixed' as any) : 'absolute', left: 16, right: 16, alignItems: 'center', zIndex: 100 },
  toast: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', paddingHorizontal: 16, maxWidth: '100%' },
  view: { minHeight: 44, minWidth: 36, justifyContent: 'center', alignItems: 'center' },
  link: { ...body, fontSize: 14, fontWeight: '600', color: '#C62F28' },
  rail: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', gap: 8 },
  footer: { flexShrink: 0, paddingTop: 12, marginTop: 8, borderTopWidth: 1, borderTopColor: 'rgba(17,17,17,0.08)', backgroundColor: '#FFFFFF' },
});

export { DeckBookmark };

import { AccessibilityInfo } from 'react-native';
export function useDeckReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let alive = true;
    const update = (v: boolean) => { if (alive) setReduced(v); };
    if (Platform.OS === 'web') {
      if (typeof window === 'undefined' || !window.matchMedia) return;
      const m = window.matchMedia('(prefers-reduced-motion: reduce)');
      update(m.matches);
      const fn = () => update(m.matches);
      m.addEventListener?.('change', fn);
      return () => { alive = false; m.removeEventListener?.('change', fn); };
    }
    AccessibilityInfo.isReduceMotionEnabled?.().then(update).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', update);
    return () => { alive = false; sub?.remove?.(); };
  }, []);
  return reduced;
}

export function useDeckKeyboard(enabled: boolean, actions: {
  onPass?: () => void;
  onUndo?: () => void;
  onSuper?: () => void;
  onLike?: () => void;
  onSave?: () => void;
  onOpen?: () => void;
}) {
  const ref = useRef(actions);
  ref.current = actions;
  useEffect(() => {
    if (!enabled || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const tag = t?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || t?.isContentEditable || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const a = ref.current;
      let fn: (() => void) | undefined;
      switch (e.key) {
        case 'ArrowLeft': fn = a.onPass; break;
        case 'ArrowRight': fn = a.onLike; break;
        case 'z': case 'Z': fn = a.onUndo; break;
        case 's': case 'S': fn = a.onSuper; break;
        case 'b': case 'B': fn = a.onSave; break;
        case 'Enter':
          if (t?.closest?.('button, [role="button"], a')) return;
          fn = a.onOpen; break;
      }
      if (fn) { e.preventDefault(); fn(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}
