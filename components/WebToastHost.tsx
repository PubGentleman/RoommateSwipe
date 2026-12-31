import { DeckToast, useHasDeckToastAnchor } from './deck/DeckToast';
import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { subscribeToasts, type ToastItem } from '../screens/web/_actions';
import { palette, MIN_TAP, MIN_TEXT } from '../constants/tokens';

/** Toasts for notify() on web (replaces window.alert). Auto-dismiss after 4 s; announced politely. */
export function WebToastHost({ bottom }: { bottom?: number } = {}) {
  const inDeck = useHasDeckToastAnchor();
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => subscribeToasts((t) => {
    setItems((xs) => [...xs.slice(-2), t]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== t.id)), 4000);
  }), []);
  if (!items.length) return null;
  if (inDeck) {
    return (
      <>
        {items.map((t) => (
          <DeckToast key={t.id} signature={String(t.id)} dedupeKey={'web-toast-' + t.id}>
            <View style={[s.toast, { maxWidth: '100%', width: '100%' }]} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="deck-web-toast">
              <Text style={[s.text, { flex: 1 }]}>{t.message}</Text>
              {t.action ? (
                <Pressable
                  onPress={() => {
                    setItems((xs) => xs.filter((x) => x.id !== t.id));
                    t.action?.onPress();
                  }}
                  accessibilityRole="link"
                  accessibilityLabel={t.action.label}
                  style={s.action}
                  testID="toast-action"
                >
                  <Text style={s.actionText}>{t.action.label}</Text>
                </Pressable>
              ) : null}
              <Pressable onPress={() => setItems((xs) => xs.filter((x) => x.id !== t.id))} accessibilityRole="button" accessibilityLabel="Dismiss" style={s.close}>
                <Text style={s.text}>✕</Text>
              </Pressable>
            </View>
          </DeckToast>
        ))}
      </>
    );
  }
  return (
    <View style={[s.wrap, typeof bottom === 'number' ? { bottom } : null]} pointerEvents="box-none" testID="toast-host">
      {items.map((t) => (
        <View key={t.id} style={[s.toast, t.action ? { maxWidth: '95%' } : null]} accessibilityRole="alert" accessibilityLiveRegion="polite">
          <Text style={[s.text, t.action ? { flexShrink: 1 } : null]}>{t.message}</Text>
          {t.action ? (
            <Pressable
              onPress={() => {
                setItems((xs) => xs.filter((x) => x.id !== t.id));
                t.action?.onPress();
              }}
              accessibilityRole="link"
              accessibilityLabel={t.action.label}
              style={s.action}
              testID="toast-action"
            >
              <Text style={s.actionText}>{t.action.label}</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={() => setItems((xs) => xs.filter((x) => x.id !== t.id))} accessibilityRole="button" accessibilityLabel="Dismiss" style={s.close}>
            <Text style={s.text}>✕</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute' as any, bottom: 24, left: 0, right: 0, alignItems: 'center', zIndex: 100, elevation: 20 },
  toast: { flexDirection: 'row', alignItems: 'center', backgroundColor: palette.ink, borderRadius: 12, paddingLeft: 16, marginTop: 8, maxWidth: 520 },
  text: { color: '#fff', fontSize: MIN_TEXT },
  action: { minHeight: MIN_TAP, justifyContent: 'center', paddingHorizontal: 12 },
  actionText: { color: '#C62F28', fontSize: MIN_TEXT, fontWeight: '600' },
  close: { width: MIN_TAP, height: MIN_TAP, alignItems: 'center', justifyContent: 'center' },
});
