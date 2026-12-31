import React, { useContext, useId, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

type Entry = { content: React.ReactNode; dedupeKey: string; signature: string };
type Anchor = { id: string; profile: boolean; ref: React.RefObject<any> };
let sequence = 0;
const entries = new Map<string, Entry>();
const anchors = new Map<string, Anchor>();
const listeners = new Set<() => void>();
let version = 0;

function emit() {
  version++;
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => { listeners.delete(l); };
}
const snapshot = () => version;

function activeAnchor(): string | null {
  let chosen: Anchor | null = null;
  for (const a of Array.from(anchors.values())) {
    if (Platform.OS === 'web') {
      const node = a.ref.current;
      if (node && typeof node.getClientRects === 'function' && node.getClientRects().length === 0) continue;
    }
    if (!chosen || a.profile || !chosen.profile) chosen = a;
  }
  return chosen ? chosen.id : null;
}

function visibleEntries(): Array<[string, Entry]> {
  const seen = new Set<string>();
  const out: Array<[string, Entry]> = [];
  for (const pair of Array.from(entries.entries())) {
    const k = pair[1].dedupeKey;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(pair);
  }
  return out;
}

function Stack() {
  return (
    <>
      {visibleEntries().map(([id, e]) => <React.Fragment key={id}>{e.content}</React.Fragment>)}
    </>
  );
}

/** Places a toast directly above the active deck or profile action row. */
export function DeckToast({ children, signature, dedupeKey }: {
  children: React.ReactNode;
  signature?: string;
  dedupeKey?: string;
}) {
  const local = useId();
  const id = useRef<string>('');
  if (!id.current) id.current = local + ':' + (++sequence);
  const sig = signature ?? '';
  const key = dedupeKey || id.current;

  useLayoutEffect(() => {
    entries.set(id.current, { content: children, dedupeKey: key, signature: sig });
  });
  useLayoutEffect(() => {
    entries.set(id.current, { content: children, dedupeKey: key, signature: sig });
    emit();
    return () => {
      entries.delete(id.current);
      emit();
    };
    // Content callbacks are refreshed by the preceding effect on every commit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, key]);

  const state = useSyncExternalStore(subscribe, snapshot, snapshot);
  void state;
  if (activeAnchor()) return null;
  const first = visibleEntries().some(([entryId]) => entryId === id.current);
  if (!first) return null;
  return <View pointerEvents="box-none" style={s.fallback}>{children}</View>;
}

export function DeckToastMessage({ message, testID }: { message: string; testID?: string }) {
  return (
    <DeckToast signature={message} dedupeKey={'message:' + message}>
      <View style={s.message} accessibilityLiveRegion="polite" role="status" testID={testID}>
        <Text style={s.text}>{message}</Text>
      </View>
    </DeckToast>
  );
}

export const DeckToastProfileContext = React.createContext(false);

export function useDeckToastAnchor(profileProp: boolean) {
  const profileContext = useContext(DeckToastProfileContext);
  const profile = profileProp || profileContext;
  const ref = useRef<any>(null);
  const id = useRef('');
  if (!id.current) id.current = 'anchor:' + (++sequence);
  useLayoutEffect(() => {
    const key = id.current;
    anchors.set(key, { id: key, profile, ref });
    emit();
    // Native and web layouts may become visible after the first commit.
    const timer = setTimeout(emit, 0);
    return () => {
      clearTimeout(timer);
      anchors.delete(key);
      emit();
    };
  }, [profile]);
  useSyncExternalStore(subscribe, snapshot, snapshot);
  const active = activeAnchor() === id.current;
  const toast = active && entries.size > 0 ? (
    <View pointerEvents="box-none" style={s.anchor} testID="deck-toast-anchor"
      {...(Platform.OS === 'web' ? ({ dataSet: { deckToastAnchor: 'true' } } as any) : {})}>
      <Stack />
    </View>
  ) : null;
  return { ref, toast, active };
}

export function useHasDeckToastAnchor() {
  useSyncExternalStore(subscribe, snapshot, snapshot);
  return activeAnchor() !== null;
}

const s = StyleSheet.create({
  anchor: { position: 'absolute', bottom: '100%', marginBottom: 12, left: 0, right: 0, alignItems: 'center', gap: 8, zIndex: 50, elevation: 20 },
  fallback: { position: Platform.OS === 'web' ? ('fixed' as any) : 'absolute', bottom: 120, left: 16, right: 16, alignItems: 'center', zIndex: 100 },
  message: { maxWidth: '100%', paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)' },
  text: { fontFamily: Platform.OS === 'web' ? "'Inter', system-ui, sans-serif" : 'Inter', fontSize: 14, lineHeight: 20, color: '#111111', textAlign: 'center' },
});

