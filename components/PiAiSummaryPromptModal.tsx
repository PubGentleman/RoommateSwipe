import React, { useState } from 'react';
import { Modal, View, Text, Pressable, StyleSheet, ActivityIndicator, Platform, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { PI_PROFILE_LEGAL_STRINGS as S } from '../constants/piProfileStrings';
import { setPiAiSummaryAllowed } from '../services/piProfileService';
import { a11yState } from '../utils/a11y';

export interface PiAiSummaryPromptModalProps {
  visible: boolean;
  onAnswered: (allowed: boolean) => void;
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
 * One-time centered dialog for existing users who have not yet answered Allow / Don't allow.
 * Cannot be dismissed without an answer: no close X, scrim tap / Esc / Android back do nothing.
 */
export default function PiAiSummaryPromptModal({ visible, onAnswered }: PiAiSummaryPromptModalProps) {
  const { width } = useWindowDimensions();
  const [saving, setSaving] = useState<'allow' | 'dont' | null>(null);
  const [err, setErr] = useState('');
  const desktop = width >= 1024;

  const handleChoose = async (allowed: boolean) => {
    if (saving) return;
    setSaving(allowed ? 'allow' : 'dont');
    setErr('');
    try {
      await setPiAiSummaryAllowed(allowed);
      onAnswered(allowed);
    } catch (e: any) {
      setErr(e?.message || 'Could not save your choice. Please try again.');
    } finally {
      setSaving(null);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => { /* Hardware back must not dismiss without an answer */ }}
      statusBarTranslucent
    >
      <View style={st.scrim} testID="pi-ai-prompt-modal">
        <View
          style={[
            st.dialog,
            desktop ? st.dialogDesktop : { width: Math.min(width - 32, 480), paddingTop: 24, paddingHorizontal: 20, paddingBottom: 20 },
          ]}
          accessibilityViewIsModal
          accessibilityRole={Platform.OS === 'web' ? ('dialog' as any) : undefined}
        >
          <Text style={[st.title, { fontSize: desktop ? 24 : 22 }]} accessibilityRole="header">{S.prompt_title}</Text>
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

          {err ? <Text style={st.err} accessibilityRole="alert">{err}</Text> : null}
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
  err: { marginTop: 12, fontSize: 14, fontWeight: '600', color: D3.error },
});
