import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, Modal, StyleSheet, ActivityIndicator, Platform, useWindowDimensions } from 'react-native';
import { useAuth } from '../contexts/AuthContext';
import { PI_PROFILE_LEGAL_STRINGS as S } from '../constants/piProfileStrings';
import {
  getMyPiProfileSettings,
  setPiAiSummaryAllowed,
  setPiLearningEnabled,
} from '../services/piProfileService';
import { a11yState } from '../utils/a11y';

const D3 = {
  card: '#FFFFFF',
  hairlineCard: 'rgba(17,17,17,0.08)',
  divider: '#E4E6EB',
  ink: '#111111',
  secondary: '#4A4F55',
  trackOn: '#111111',
  trackOff: '#C9CDD3',
  trackDisabled: '#E5E7EB',
  scrim: 'rgba(17,17,17,0.48)',
  error: '#C62F28',
} as const;

function D3Switch({
  checked,
  disabled,
  onPress,
  label,
  testID,
}: {
  checked: boolean;
  disabled?: boolean;
  onPress: () => void;
  label: string;
  testID: string;
}) {
  const trackBg = disabled ? D3.trackDisabled : checked ? D3.trackOn : D3.trackOff;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={label}
      {...a11yState({ checked, disabled: Boolean(disabled) })}
      testID={testID}
      style={st.switchHit}
    >
      <View style={[st.switchTrack, { backgroundColor: trackBg }]}>
        <View style={[st.switchThumb, checked && !disabled ? st.switchThumbOn : null]} />
      </View>
    </Pressable>
  );
}

/**
 * Settings › Privacy card (Designer spec §4).
 * Replaces the legacy single 'Let Pi learn from my chats' toggle on both web and native.
 */
export function PiLearningSettingsToggle({ onChange }: { ink?: string; muted?: string; onChange?: (on: boolean) => void } = {}) {
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const [learningOn, setLearningOn] = useState(true);
  const [aiAllowed, setAiAllowed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    if (!user?.id) { setLoading(false); return; }
    getMyPiProfileSettings()
      .then((s) => {
        if (!alive) return;
        setLearningOn(s.piLearningEnabled);
        onChange?.(s.piLearningEnabled);
        setAiAllowed(s.piLearningEnabled && s.piAiSummaryAllowed === true);
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [user?.id]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  if (!user) return null;

  const handleToggleLearning = async () => {
    if (busy) return;
    setErr('');
    if (learningOn) {
      setConfirmOpen(true);
      return;
    }
    // Turning Pi learning back on needs no confirm; AI summary stays off until allowed again.
    setBusy(true);
    try {
      await setPiLearningEnabled(true);
      setLearningOn(true);
      onChange?.(true);
      setAiAllowed(false);
    } catch (e: any) {
      setErr(e?.message || 'Could not update setting.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmTurnOff = async () => {
    if (busy) return;
    setBusy(true);
    setErr('');
    try {
      await setPiLearningEnabled(false);
      setLearningOn(false);
      onChange?.(false);
      setAiAllowed(false);
      setConfirmOpen(false);
      setToast(S.toast_turned_off);
    } catch (e: any) {
      setErr(e?.message || 'Could not turn off Pi learning.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAi = async () => {
    if (busy || !learningOn) return;
    const next = !aiAllowed;
    setBusy(true);
    setErr('');
    try {
      await setPiAiSummaryAllowed(next);
      setAiAllowed(next);
    } catch (e: any) {
      setErr(e?.message || 'Could not update AI summary setting.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={st.card} testID="settings-privacy-pi-card">
      <Text style={st.heading}>Privacy</Text>
      {loading ? (
        <ActivityIndicator color={D3.ink} style={{ paddingVertical: 16 }} />
      ) : (
        <>
          {/* Row 1: Pi learning */}
          <View style={st.row}>
            <View style={st.rowText}>
              <Text style={st.label}>{S.settings_pi_learning_label}</Text>
              <Text style={st.helper}>{S.settings_pi_learning_helper}</Text>
            </View>
            <D3Switch
              checked={learningOn}
              disabled={busy}
              onPress={() => { void handleToggleLearning(); }}
              label={S.settings_pi_learning_label}
              testID="pi-learning-switch"
            />
          </View>

          <View style={st.divider} />

          {/* Row 2: AI summary (xAI) */}
          <View style={st.row}>
            <View style={st.rowText}>
              <Text style={[st.label, !learningOn ? st.labelDisabled : null]}>{S.settings_ai_summary_label}</Text>
              <Text style={st.helper}>{S.settings_ai_summary_helper}</Text>
              {!learningOn ? (
                <Text style={st.unavailable} testID="pi-ai-summary-unavailable">{S.settings_ai_summary_unavailable}</Text>
              ) : null}
            </View>
            <D3Switch
              checked={learningOn && aiAllowed}
              disabled={busy || !learningOn}
              onPress={() => { void handleToggleAi(); }}
              label={S.settings_ai_summary_label}
              testID="pi-ai-summary-switch"
            />
          </View>
        </>
      )}

      {err ? <Text style={st.err} accessibilityRole="alert">{err}</Text> : null}

      {toast ? (
        <View style={st.toast} accessibilityRole={Platform.OS === 'web' ? ('status' as any) : 'alert'} testID="pi-learning-toast">
          <Text style={st.toastText}>{toast}</Text>
        </View>
      ) : null}

      {/* Confirm dialog when turning Pi learning off */}
      <Modal visible={confirmOpen} transparent animationType="fade" onRequestClose={() => setConfirmOpen(false)} statusBarTranslucent>
        <Pressable style={st.scrim} onPress={() => setConfirmOpen(false)} testID="pi-turn-off-confirm-modal">
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={[st.confirmDialog, { width: Math.min(width - 32, 440) }]}
            accessibilityViewIsModal
          >
            <Text style={st.confirmTitle}>{S.confirm_turn_off_title}</Text>
            <Text style={st.confirmBody}>{S.confirm_turn_off_body}</Text>
            <Pressable
              onPress={() => setConfirmOpen(false)}
              disabled={busy}
              accessibilityRole="button"
              testID="pi-turn-off-cancel"
              style={st.cancelBtn}
            >
              <Text style={st.cancelBtnText}>{S.confirm_cancel_button}</Text>
            </Pressable>
            <Pressable
              onPress={() => { void handleConfirmTurnOff(); }}
              disabled={busy}
              accessibilityRole="button"
              testID="pi-turn-off-confirm"
              style={st.deleteBtn}
            >
              {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={st.deleteBtnText}>{S.confirm_delete_button}</Text>}
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

export default PiLearningSettingsToggle;

const st = StyleSheet.create({
  card: {
    backgroundColor: D3.card, borderRadius: 16, borderWidth: 1, borderColor: D3.hairlineCard,
    paddingHorizontal: 16, paddingVertical: 14, marginVertical: 8,
  },
  heading: { fontSize: 16, fontWeight: '700', color: D3.ink, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, paddingVertical: 14 },
  rowText: { flex: 1 },
  label: { fontSize: 15, fontWeight: '600', color: D3.ink, marginBottom: 4 },
  labelDisabled: { color: D3.secondary },
  helper: { fontSize: 14, lineHeight: 20, color: D3.secondary },
  unavailable: { fontSize: 14, lineHeight: 20, color: D3.secondary, fontWeight: '600', marginTop: 6 },
  divider: { height: 1, backgroundColor: D3.divider },
  switchHit: { width: 56, height: 44, alignItems: 'center', justifyContent: 'center' },
  switchTrack: { width: 52, height: 32, borderRadius: 16, padding: 3, justifyContent: 'center' },
  switchThumb: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#FFFFFF' },
  switchThumbOn: { alignSelf: 'flex-end' },
  err: { fontSize: 14, fontWeight: '600', color: D3.error, marginTop: 8 },
  toast: {
    marginTop: 12, backgroundColor: D3.ink, borderRadius: 12, minHeight: 48,
    paddingHorizontal: 14, paddingVertical: 12, justifyContent: 'center',
  },
  toastText: { fontSize: 14, fontWeight: '600', color: '#FFFFFF' },
  scrim: { flex: 1, backgroundColor: D3.scrim, alignItems: 'center', justifyContent: 'center', padding: 16 },
  confirmDialog: { backgroundColor: D3.card, borderRadius: 16, padding: 24, borderWidth: 1, borderColor: D3.hairlineCard },
  confirmTitle: { fontSize: 20, fontWeight: '800', color: D3.ink, marginBottom: 10 },
  confirmBody: { fontSize: 15, lineHeight: 22, color: D3.secondary, marginBottom: 20 },
  cancelBtn: {
    minHeight: 48, borderRadius: 12, backgroundColor: D3.card, borderWidth: 1.5, borderColor: 'rgba(17,17,17,0.2)',
    alignItems: 'center', justifyContent: 'center', marginBottom: 10,
  },
  cancelBtnText: { fontSize: 15, fontWeight: '700', color: D3.ink },
  deleteBtn: { minHeight: 48, borderRadius: 12, backgroundColor: D3.ink, alignItems: 'center', justifyContent: 'center' },
  deleteBtnText: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
});
