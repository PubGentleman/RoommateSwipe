import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Modal, ActivityIndicator, ScrollView, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { a11yState } from '../utils/a11y';
import { supabase } from '../lib/supabase';
import type { StateListingTerms } from '../constants/stateTerms';
import { acceptStateListingTerms } from '../services/stateTermsService';

import { palette } from '../constants/tokens';
export const STATE_TERMS_MODAL_COPY = {
  agree: 'Agree & Publish',
  cancel: 'Cancel',
  termsLink: 'Read the full Terms of Service',
  failed: 'Could not save your agreement. Check your connection and try again.',
} as const;

/**
 * Saves the agreement, then lets the caller publish. Returns false (and keeps the pop-up open) when saving fails.
 * Exported so the flow can be unit tested without a renderer.
 */
export async function agreeAndPublishStateTerms(opts: {
  terms: StateListingTerms;
  agreed: boolean;
  accept?: (stateCode: string, version: string) => Promise<unknown>;
  publish: () => void | Promise<void>;
}): Promise<{ ok: boolean; error?: string }> {
  if (!opts.agreed) return { ok: false, error: 'Please check the box to agree.' };
  try {
    const accept = opts.accept ?? ((s: string, v: string) => acceptStateListingTerms(supabase as any, s, v));
    await accept(opts.terms.stateCode, opts.terms.version);
  } catch (e: any) {
    return { ok: false, error: e?.message || STATE_TERMS_MODAL_COPY.failed };
  }
  await opts.publish();
  return { ok: true };
}

interface Props {
  terms: StateListingTerms | null;
  onCancel: () => void;
  /** Called after the acceptance is saved. Should continue the publish. */
  onAccepted: () => void | Promise<void>;
  /** Label of the confirm button. Defaults to "Agree & Publish". */
  confirmLabel?: string;
}

/** Blocking pop-up: the host must tick an unchecked box and agree before a listing in this state can be published. */
/** The pop-up contents (exported so tests can render them; react-native-web's Modal renders nothing during server rendering). */
export function StateTermsModalBody({ terms, onCancel, onAccepted, confirmLabel }: Props) {
  const navigation = useNavigation<any>();
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setAgreed(false);
    setSaving(false);
    setError('');
  }, [terms?.stateCode, terms?.version]);

  if (!terms) return null;

  const submit = async () => {
    if (!agreed || saving) return;
    setSaving(true);
    setError('');
    const res = await agreeAndPublishStateTerms({ terms, agreed, publish: onAccepted });
    if (!res.ok) setError(res.error || STATE_TERMS_MODAL_COPY.failed);
    setSaving(false);
  };

  const openTerms = () => {
    const name = Platform.OS === 'web' ? 'WebTermsOfService' : 'TermsOfService';
    try { navigation.navigate(name); } catch { /* terms screen not reachable from here */ }
  };

  return (
    <View style={st.backdrop} testID="state-terms-modal">
        <View style={st.card} accessibilityViewIsModal>
          <ScrollView contentContainerStyle={{ gap: 12 }}>
            <Text style={st.kicker}>{terms.stateName}</Text>
            <Text style={st.title} accessibilityRole="header">{terms.title}</Text>
            {terms.bullets.map((b, i) => (
              <View key={i} style={st.bulletRow}>
                <Text style={st.bulletDot}>{'\u2022'}</Text>
                <Text style={st.bullet}>{b}</Text>
              </View>
            ))}
            <Text style={st.version} testID="state-terms-version">{`Terms version: ${terms.version}`}</Text>
            <Pressable onPress={openTerms} accessibilityRole="link" hitSlop={8} testID="state-terms-link">
              <Text style={st.link}>{STATE_TERMS_MODAL_COPY.termsLink}</Text>
            </Pressable>
            <Pressable
              onPress={() => { setAgreed((v) => !v); setError(''); }}
              accessibilityRole="checkbox"
              accessibilityLabel={terms.checkboxLabel}
              {...a11yState({ checked: agreed })}
              testID="state-terms-checkbox"
              style={st.row}
              hitSlop={6}
            >
              <View style={[st.box, agreed && st.boxOn]}>
                {agreed ? <Feather name="check" size={16} color="#fff" /> : null}
              </View>
              <Text style={st.label}>{terms.checkboxLabel}</Text>
            </Pressable>
            {error ? <Text style={st.error} accessibilityRole="alert" testID="state-terms-error">{error}</Text> : null}
            <Pressable
              onPress={submit}
              disabled={!agreed || saving}
              {...a11yState({ disabled: !agreed || saving })}
              accessibilityRole="button"
              testID="state-terms-agree"
              style={[st.btn, { opacity: agreed && !saving ? 1 : 0.5 }]}
            >
              {saving ? <ActivityIndicator color="#fff" /> : <Text style={st.btnText}>{confirmLabel || STATE_TERMS_MODAL_COPY.agree}</Text>}
            </Pressable>
            <Pressable onPress={onCancel} disabled={saving} accessibilityRole="button" testID="state-terms-cancel" style={st.cancel}>
              <Text style={st.cancelText}>{STATE_TERMS_MODAL_COPY.cancel}</Text>
            </Pressable>
          </ScrollView>
        </View>
    </View>
  );
}

const st = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  card: { width: '100%', maxWidth: 520, maxHeight: '90%', backgroundColor: '#FFFFFF', borderRadius: 8, borderWidth: 1, borderColor: '#111111', padding: 22 },
  kicker: { fontSize: 13, fontWeight: '700', color: '#C62F28', textTransform: 'uppercase', letterSpacing: 0.6 },
  title: { fontSize: 21, fontWeight: '700', color: '#0F172A' },
  bulletRow: { flexDirection: 'row', gap: 8 },
  bulletDot: { fontSize: 15, lineHeight: 21, color: '#334155' },
  bullet: { flex: 1, fontSize: 15, lineHeight: 21, color: '#334155' },
  version: { fontSize: 12, color: '#64748B' },
  link: { fontSize: 15, fontWeight: '600', color: '#C62F28', textDecorationLine: 'underline' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, minHeight: 44 },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: '#CBD5E1', alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  boxOn: { borderColor: '#111111', backgroundColor: palette.coral },
  label: { flex: 1, fontSize: 15, lineHeight: 21, color: '#0F172A' },
  error: { color: '#DC2626', fontSize: 14 },
  btn: { height: 50, borderRadius: 4, borderWidth: 1, borderColor: '#111111', alignItems: 'center', justifyContent: 'center', backgroundColor: palette.coral, marginTop: 4 },
  btnText: { color: '#111111', fontSize: 16, fontWeight: '700' },
  cancel: { alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 16 },
  cancelText: { color: '#475569', fontSize: 15, fontWeight: '600' },
});

export default function StateTermsModal(props: Props) {
  if (!props.terms) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={props.onCancel} testID="state-terms-modal">
      <StateTermsModalBody {...props} />
    </Modal>
  );
}
