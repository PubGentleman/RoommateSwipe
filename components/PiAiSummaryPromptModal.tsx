import React, { useEffect, useRef, useState } from 'react';
import { Modal, View, Text, Pressable, StyleSheet, ActivityIndicator, Platform, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { PI_PROFILE_LEGAL_STRINGS as S } from '../constants/piProfileStrings';
import { setPiAiSummaryAllowed } from '../services/piProfileService';
import { a11yState } from '../utils/a11y';

export interface PiAiSummaryPromptModalProps {
  visible: boolean;
  onAnswered: (allowed: boolean) => void;
  onDismiss: () => void;
  onSaveFailed: () => void;
}

const D3 = {
  scrim: 'rgba(17,17,17,0.48)',
  card: '#FFFFFF',
  hairline: 'rgba(17,17,17,0.08)',
  ink: '#111111',
  selectedFill: '#F2F3F5',
  unchecked: '#6B7280',
  error: '#C62F28',
} as const;

/**
 * Centered dialog for users who have not yet answered Allow / Don't allow.
 * Closing without an answer saves nothing and does not grant consent.
 */
export default function PiAiSummaryPromptModal({ visible, onAnswered, onDismiss, onSaveFailed }: PiAiSummaryPromptModalProps) {
  const { width } = useWindowDimensions();
  const [dismissed, setDismissed] = useState(false);
  const [focusedControl, setFocusedControl] = useState<'close' | 'not-now' | null>(null);
  const [saving, setSaving] = useState<'allow' | 'dont' | null>(null);
  const attempt = useRef(0);
  const savingRef = useRef(false);
  const dismissedAttempt = useRef<number | null>(null);
  const desktop = width >= 1024;

  useEffect(() => {
    if (!visible) {
      attempt.current += 1;
      savingRef.current = false;
      setSaving(null);
    }
    setDismissed(false);
  }, [visible]);

  useEffect(() => () => { attempt.current += 1; }, []);

  const dismiss = () => {
    if (savingRef.current) dismissedAttempt.current = attempt.current;
    attempt.current += 1;
    savingRef.current = false;
    setSaving(null);
    setDismissed(true);
    onDismiss();
  };

  const dismissRef = useRef(dismiss);
  dismissRef.current = dismiss;

  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismissRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [visible]);

  const handleChoose = async (allowed: boolean) => {
    if (savingRef.current || dismissed) return;
    savingRef.current = true;
    const current = ++attempt.current;
    setSaving(allowed ? 'allow' : 'dont');
    try {
      await setPiAiSummaryAllowed(allowed);
      if (current === attempt.current) onAnswered(allowed);
    } catch {
      if (current === attempt.current) {
        setDismissed(true);
        onSaveFailed();
      }
    } finally {
      if (allowed && dismissedAttempt.current === current) {
        dismissedAttempt.current = null;
        try {
          await setPiAiSummaryAllowed(false);
        } catch {
          onSaveFailed();
        }
      }
      if (current === attempt.current) {
        savingRef.current = false;
        setSaving(null);
      }
    }
  };

  return (
    <Modal
      visible={visible && !dismissed}
      transparent
      animationType="fade"
      onRequestClose={dismiss}
      statusBarTranslucent
    >
      <View style={st.scrim} testID="pi-ai-prompt-modal">
        <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} accessible={false} testID="pi-ai-prompt-backdrop" />
        <View
          style={[
            st.dialog,
            desktop ? st.dialogDesktop : { width: Math.min(width - 32, 480), paddingTop: 24, paddingHorizontal: 20, paddingBottom: 20 },
          ]}
          accessibilityViewIsModal
          accessibilityRole={Platform.OS === 'web' ? ('dialog' as any) : undefined}
        >
          <Pressable
            onPress={dismiss}
            onFocus={() => setFocusedControl('close')}
            onBlur={() => setFocusedControl(null)}
            style={[st.closeBtn, focusedControl === 'close' ? st.focusRing : null]}
            accessibilityRole="button"
            accessibilityLabel="Close"
            testID="pi-ai-prompt-close"
          >
            <Feather name="x" size={24} color="#111111" />
          </Pressable>
          <Text style={[st.title, { paddingRight: desktop ? 32 : 44, fontSize: desktop ? 24 : 22 }]} accessibilityRole="header">{S.prompt_title}</Text>
          <Text style={st.body}>{S.prompt_body_1}</Text>
          <Text style={[st.body, st.bodySecond]}>{S.prompt_body_2}</Text>

          <View style={st.radioGrid} accessibilityRole="radiogroup">
            <Pressable
              onPress={() => { void handleChoose(true); }}
              disabled={saving !== null}
              accessibilityRole="radio"
              accessibilityLabel={S.allow}
              {...a11yState({ checked: saving === 'allow', busy: saving === 'allow' })}
              testID="pi-ai-prompt-allow"
              style={[st.card, saving === 'allow' ? st.cardSelected : null]}
            >
              {saving === 'allow' ? <ActivityIndicator size="small" color={D3.ink} /> : (
                <View style={st.circle} />
              )}
              <Text style={st.cardLabel} numberOfLines={1}>{S.allow}</Text>
            </Pressable>

            <Pressable
              onPress={() => { void handleChoose(false); }}
              disabled={saving !== null}
              accessibilityRole="radio"
              accessibilityLabel={S.dont}
              {...a11yState({ checked: saving === 'dont', busy: saving === 'dont' })}
              testID="pi-ai-prompt-dont-allow"
              style={[st.card, saving === 'dont' ? st.cardSelected : null]}
            >
              {saving === 'dont' ? <ActivityIndicator size="small" color={D3.ink} /> : (
                <View style={st.circle} />
              )}
              <Text style={st.cardLabel} numberOfLines={1}>{S.dont}</Text>
            </Pressable>
          </View>

          <Pressable
            onPress={dismiss}
            onFocus={() => setFocusedControl('not-now')}
            onBlur={() => setFocusedControl(null)}
            style={[st.notNow, focusedControl === 'not-now' ? st.focusRing : null]}
            accessibilityRole="button"
            accessibilityLabel="Not now"
            testID="pi-ai-prompt-not-now"
          >
            <Text style={st.notNowText}>Not now</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: D3.scrim, alignItems: 'center', justifyContent: 'center', padding: 16 },
  dialog: {
    backgroundColor: D3.card, borderRadius: 16, borderWidth: 1, borderColor: D3.hairline,
    shadowColor: '#111111', shadowOpacity: 0.24, shadowRadius: 32, shadowOffset: { width: 0, height: 16 }, elevation: 12,
  },
  dialogDesktop: { width: 520, padding: 32 },
  title: { fontWeight: '800', color: D3.ink, lineHeight: 30, marginBottom: 12 },
  body: { fontSize: 15, lineHeight: 22.5, color: D3.ink },
  bodySecond: { marginTop: 10, marginBottom: 18 },
  radioGrid: { flexDirection: 'row', gap: 10 },
  card: {
    flex: 1, minHeight: 56, borderRadius: 14, borderWidth: 2, borderColor: D3.unchecked,
    backgroundColor: D3.card, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, paddingHorizontal: 10, paddingVertical: 12,
  },
  cardSelected: { backgroundColor: D3.selectedFill, borderColor: D3.ink, borderWidth: 3 },
  circle: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: D3.unchecked, alignItems: 'center', justifyContent: 'center' },
  circleSelected: { borderColor: D3.ink, backgroundColor: D3.ink },
  cardLabel: { fontSize: 16, fontWeight: '700', color: D3.ink },
  closeBtn: {
    position: 'absolute', top: 16, right: 16, width: 44, height: 44,
    alignItems: 'center', justifyContent: 'center', borderRadius: 6, zIndex: 2,
  },
  focusRing: {
    outlineStyle: 'solid', outlineWidth: 2, outlineColor: '#111111', outlineOffset: 2, borderRadius: 6,
  } as any,
  notNow: { minHeight: 44, minWidth: 44, alignSelf: 'center', justifyContent: 'center', marginTop: 8, paddingHorizontal: 12, borderRadius: 6 },
  notNowText: { fontSize: 14, fontWeight: '600', color: '#C62F28', textAlign: 'center' },
});
