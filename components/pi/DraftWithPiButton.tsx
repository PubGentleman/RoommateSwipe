/**
 * "Write w/ Pi" button shown inside brand-new EMPTY 1:1 chat threads (roommate match or host chat).
 * Tapping it asks Pi for an opener and puts it in the composer for the user to edit or send. It never sends.
 */
import React, { useEffect, useId, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator, Platform, AccessibilityInfo } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PiBadge } from '../ui/PiBadge';
import { PI_DRAFT_COPY } from '../../constants/piDraftCopy';
import { useThemeContext } from '../../contexts/ThemeContext';
import { draftWithPi, type DraftThreadKind } from '../../services/piDraftWithPi';

const prefillKey = (conversationId: string) => `pi_composer_prefill:${conversationId}`;

/** Store a composer prefill for a chat that is about to open (used by Pi feed cards). Never sends. */
export async function storeComposerPrefill(conversationId: string, text: string): Promise<void> {
  try { if (conversationId && text.trim()) await AsyncStorage.setItem(prefillKey(conversationId), text); } catch { /* ignore */ }
}

/** Read and clear a stored composer prefill. */
export async function takeComposerPrefill(conversationId: string): Promise<string | null> {
  try {
    const v = await AsyncStorage.getItem(prefillKey(conversationId));
    if (v) await AsyncStorage.removeItem(prefillKey(conversationId));
    return v;
  } catch { return null; }
}

/** Insert a Pi draft only if the composer is still empty. Never sends. */
export function fillIfComposerEmpty(setValue: React.Dispatch<React.SetStateAction<string>>, text: string): void {
  setValue((current) => (current.length === 0 ? text : current));
}

export function DraftWithPiButton({
  visible,
  kind,
  value,
  myProfile,
  otherProfile,
  otherFirstName,
  listing,
  onPrefill,
  noteTheme,
}: {
  visible: boolean;
  kind: DraftThreadKind;
  /** Current composer text. */
  value: string;
  myProfile?: any;
  otherProfile?: any;
  otherFirstName?: string | null;
  listing?: { title?: string | null; neighborhood?: string | null; rent?: number | null } | null;
  /** Sets the composer text only. */
  onPrefill: (text: string) => void;
  noteTheme?: { isDark: boolean; muted: string };
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const { theme, isDark } = useThemeContext();
  const hintId = 'pi-draft-hint-' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const pending = useRef<{ invalidated: boolean } | null>(null);
  const latest = useRef({ value, visible, onPrefill });
  latest.current = { value, visible, onPrefill };
  const mounted = useRef(true);

  // Remember that the person typed, even if they clear the box before Pi finishes.
  if (pending.current && (value.length > 0 || !visible)) pending.current.invalidated = true;

  const [previousValue, setPreviousValue] = useState(value);
  if (previousValue !== value) {
    setPreviousValue(value);
    if (value.length === 0) setNote(null);
  }

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  if (!visible) return null;
  const empty = value.length === 0;
  if (!empty && !note) return null;

  const run = async () => {
    if (pending.current || latest.current.value.length > 0) return;
    const request = { invalidated: false };
    pending.current = request;
    setBusy(true);
    try {
      const res = await draftWithPi({ kind, myProfile, otherProfile, otherFirstName, listing });
      if (!mounted.current || request.invalidated || !latest.current.visible || latest.current.value.length > 0 || !res.text) return;
      latest.current.onPrefill(res.text);
      const message = res.source === 'fallback' ? PI_DRAFT_COPY.fallbackAdded : PI_DRAFT_COPY.aiAdded;
      setNote(message);
      // Android and web announce through the live region below; iOS needs an explicit announcement.
      if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message);
    } finally {
      pending.current = null;
      if (mounted.current) setBusy(false);
    }
  };

  const dark = noteTheme ? noteTheme.isDark : (Platform.OS !== 'web' && isDark);
  const noteColor = dark ? (noteTheme ? noteTheme.muted : theme.textMuted) : '#4A4F55';

  return (
    <View style={st.wrap} testID="draft-with-pi">
      {empty ? (
        <Pressable
          onPress={run}
          disabled={busy}
          style={st.btn}
          accessibilityRole="button"
          accessibilityLabel={PI_DRAFT_COPY.buttonLabel}
          accessibilityHint={PI_DRAFT_COPY.buttonHint}
          accessibilityState={{ busy }}
          {...(Platform.OS === 'web' ? ({ 'aria-describedby': hintId } as any) : {})}
          testID="draft-with-pi-button"
        >
          {busy ? <ActivityIndicator size="small" color="#C62F28" /> : <PiBadge size={20} />}
          <Text style={st.label}>{busy ? PI_DRAFT_COPY.writing : PI_DRAFT_COPY.button}</Text>
        </Pressable>
      ) : null}
      {empty && Platform.OS === 'web' ? (
        <Text nativeID={hintId} style={st.srOnly}>{PI_DRAFT_COPY.buttonHint}</Text>
      ) : null}
      <Text
        style={[st.note, { color: noteColor }]}
        accessibilityLiveRegion="polite"
        {...(Platform.OS === 'web' ? ({ 'aria-live': 'polite' } as any) : {})}
      >
        {empty ? PI_DRAFT_COPY.helper : note}
      </Text>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 6, paddingVertical: 10, paddingHorizontal: 16 },
  btn: {
    minHeight: 44, paddingHorizontal: 14, borderRadius: 999, backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FF5A4A',
    flexDirection: 'row', alignItems: 'center', gap: 8,
  },
  label: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: '#C62F28' },
  note: { fontSize: 14, lineHeight: 18, color: '#4A4F55', textAlign: 'center', maxWidth: 320 },
  srOnly: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0, top: 0, left: 0 },
});
