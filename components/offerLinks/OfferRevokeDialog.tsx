import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View, Platform } from 'react-native';
import { adminRevokePlanGrant, OfferRevokeReason } from '../../services/offerLinkService';
import { OFFER_COPY as T, OFFER_REVOKE_REASONS } from '../../constants/offerLinksCopy';
import { OfferText as Text, OFFER_HEAD, OfferFade, OfferSheetIn } from './OfferMotion';

export function OfferRevokeDialog({ grantId, desktop, onClose, onDone }: {
  grantId: string | null; desktop: boolean; onClose: () => void; onDone: () => void;
}) {
  const [reason, setReason] = useState<OfferRevokeReason | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  useEffect(() => { setReason(null); setNote(''); setError(null); }, [grantId]);

  const close = () => { if (!lock.current) onClose(); };
  const submit = async () => {
    if (!grantId || lock.current) return;
    if (!reason) { setError(T.revokeReasonRequired); return; }
    lock.current = true; setBusy(true); setError(null);
    try {
      const res = await adminRevokePlanGrant(grantId, reason, reason === 'other' ? note.trim() || null : null);
      if (res?.status === 'revoked' || res?.status === 'already_revoked') onDone();
      else setError(T.revokeError);
    } catch {
      setError(T.revokeError);
    } finally {
      lock.current = false; setBusy(false);
    }
  };

  return (
    <Modal visible={!!grantId} transparent animationType="none" onRequestClose={close}>
      <View style={[s.wrap, { justifyContent: desktop ? 'center' : 'flex-end', padding: desktop ? 16 : 0 }]}>
        <OfferFade ms={200} pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(17,17,17,.45)' }]} />
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={close} />
        <OfferSheetIn desktop={desktop} style={{ width: '100%', maxWidth: desktop ? 440 : '100%', maxHeight: '100%' }}>
          <View style={[s.dialog, !desktop && s.sheet]} accessibilityViewIsModal testID="offer-revoke-dialog">
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10 }}>
              <Text accessibilityRole="header" style={s.title}>{T.revokeGift}</Text>
              <Text style={s.body}>{T.revokeConfirm}</Text>
              <Text style={s.label}>{T.revokeReasonLabel}</Text>
              <View accessibilityRole="radiogroup" accessibilityLabel={T.revokeReasonLabel} style={{ gap: 6 }}>
                {OFFER_REVOKE_REASONS.map((r) => {
                  const selected = reason === r.key;
                  return (
                    <Pressable key={r.key} accessibilityRole="radio" accessibilityState={{ checked: selected, disabled: busy }}
                      aria-checked={selected} disabled={busy} testID={'offer-revoke-reason-' + r.key}
                      onPress={() => { setReason(r.key); setError(null); }}
                      style={[s.option, selected && { borderColor: '#111111', backgroundColor: '#F7F8FA' }]}>
                      <View style={[s.radio, selected && { borderColor: '#111111' }]}>{selected ? <View style={s.radioDot} /> : null}</View>
                      <Text style={s.body}>{r.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {reason === 'other' ? (
                <View style={{ gap: 6 }}>
                  <Text style={s.label}>{T.revokeNoteLabel}</Text>
                  <TextInput testID="offer-revoke-note" accessibilityLabel={T.revokeNoteLabel} value={note} onChangeText={setNote}
                    editable={!busy} multiline maxLength={500} style={s.input} textAlignVertical="top" />
                </View>
              ) : null}
              {error ? <Text accessibilityRole="alert" style={[s.body, { color: '#B3261E' }]}>{error}</Text> : null}
              <View style={{ flexDirection: desktop ? 'row' : 'column-reverse', gap: 10, justifyContent: 'flex-end', marginTop: 6 }}>
                <Pressable accessibilityRole="button" disabled={busy} accessibilityState={{ disabled: busy }} onPress={close} testID="offer-revoke-cancel" style={[s.btn, s.outline]}>
                  <Text style={[s.btnText, { color: '#111111' }]}>{T.launchCancel}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" disabled={busy || !reason} accessibilityState={{ disabled: busy || !reason, busy }} onPress={submit}
                  testID="offer-revoke-confirm" style={[s.btn, { backgroundColor: '#C62F28' }, (busy || !reason) && { opacity: 0.6 }]}>
                  <Text style={[s.btnText, { color: '#FFFFFF' }]}>{T.revokeGift}</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </OfferSheetIn>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center' },
  dialog: { width: '100%', backgroundColor: '#FFFFFF', borderRadius: 16, padding: 20, flexShrink: 1 },
  sheet: { borderBottomLeftRadius: 0, borderBottomRightRadius: 0, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingBottom: 24 },
  title: { fontFamily: OFFER_HEAD, fontSize: 17, color: '#111111' },
  body: { fontSize: 15, color: '#111111', flexShrink: 1 },
  label: { fontSize: 15, fontWeight: '600', color: '#111111' },
  option: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: 'rgba(17,17,17,.24)', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: '#5F6368', alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#111111' },
  input: { minHeight: 72, borderWidth: 1, borderColor: 'rgba(17,17,17,.24)', borderRadius: 12, padding: 12, fontSize: 16, color: '#111111', fontFamily: Platform.OS === 'web' ? "'Inter', system-ui, sans-serif" : 'Inter-Regular' },
  btn: { minHeight: 48, borderRadius: 12, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  outline: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(17,17,17,.22)' },
  btnText: { fontSize: 16, fontWeight: '700' },
});
