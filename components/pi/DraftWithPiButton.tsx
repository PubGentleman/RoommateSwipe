/**
 * Small amber "Draft with Pi" button shown inside brand-new EMPTY 1:1 chat threads (roommate match or host chat).
 * Tapping it asks Pi for an opener and puts it in the composer for the user to edit or send. It never sends.
 */
import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PiBadge } from '../ui/PiBadge';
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

export function DraftWithPiButton({
  visible,
  kind,
  myProfile,
  otherProfile,
  otherFirstName,
  listing,
  onPrefill,
}: {
  visible: boolean;
  kind: DraftThreadKind;
  myProfile?: any;
  otherProfile?: any;
  otherFirstName?: string | null;
  listing?: { title?: string | null; neighborhood?: string | null; rent?: number | null } | null;
  /** Sets the composer text only. */
  onPrefill: (text: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  if (!visible) return null;
  const run = async () => {
    if (busy) return;
    setBusy(true);
    const res = await draftWithPi({ kind, myProfile, otherProfile, otherFirstName, listing });
    onPrefill(res.text);
    setNote(res.source === 'fallback' ? 'Pi live drafts are paused, so here is an instant draft. Edit it before you send.' : 'Draft added to the message box. Edit it or send it yourself.');
    setBusy(false);
  };
  return (
    <View style={st.wrap} testID="draft-with-pi">
      <Pressable
        onPress={run}
        disabled={busy}
        style={st.btn}
        accessibilityRole="button"
        accessibilityLabel="Draft with Pi. Puts a draft in the message box without sending it."
        accessibilityState={{ busy }}
        testID="draft-with-pi-button"
      >
        {busy ? <ActivityIndicator size="small" color="#C62F28" /> : <PiBadge size={20} />}
        <Text style={st.label}>{busy ? 'Drafting…' : 'Draft with Pi'}</Text>
      </Pressable>
      {note ? <Text style={st.note}>{note}</Text> : null}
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
  note: { fontSize: 14, lineHeight: 18, color: '#4A4F55', textAlign: 'center' },
});
