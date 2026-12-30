/**
 * Listing Intro Helper (CTO-145). Renter-side only, prefill-only.
 * Builds a friendly, structured intro message to the host / agent (not a formal rental application).
 * Step 1 "details": profile fields prefilled and editable; missing ones asked for; optional readiness toggles
 *   (Income/guarantor docs ready, References ready, Ready to tour) and an optional note, all clearly optional.
 *   Never asks for occupation, income amounts or credit score.
 * Step 2 "preview": exactly what the host / agent receives, editable.
 * Nothing is sent until the renter taps "Send intro" on the preview.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, Modal, Platform, KeyboardAvoidingView } from 'react-native';
import { Chip, Btn, Label, Hint, type Palette } from './wholeApartment/ui';
import { loadApplicationDraft, sendApplicationDraft } from '../services/applicationDraftService';
import {
  DRAFT_CORE_FIELDS, OPTIONAL_LABEL, READINESS_TOGGLES, buildApplicationDraft, buildDraftPreview, canSubmitDraft,
  type ApplicationDraft, type DraftFieldKey,
} from '../utils/applicationDraft';
import { MESSAGE_MAX_LENGTH } from '../utils/messageLimits';
import { PI_DRAFT_COPY } from '../constants/piDraftCopy';

export type ApplicationDraftSent = { matchId: string; interestRecorded: boolean };

export default function ApplicationDraftSheet({
  visible, listing, renterId, p, onClose, onSent, inline = false,
}: {
  visible: boolean;
  listing: { id: string; hostId?: string | null; title?: string | null };
  renterId: string;
  p: Palette;
  onClose: () => void;
  onSent: (r: ApplicationDraftSent) => void;
  inline?: boolean;
}) {
  const [step, setStep] = useState<'details' | 'preview'>('details');
  const [draft, setDraft] = useState<ApplicationDraft>(() => buildApplicationDraft(null, null));
  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState('');
  const [previewEdited, setPreviewEdited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    setStep('details'); setError(null); setPreview(''); setPreviewEdited(false); setBusy(false); setLoading(true);
    setDraft(buildApplicationDraft(null, null));
    loadApplicationDraft()
      .then((d) => { if (alive) setDraft(d); })
      .catch(() => undefined)
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [visible, listing.id]);

  const generated = useMemo(() => buildDraftPreview(draft, listing), [draft, listing]);

  const setField = (key: DraftFieldKey, v: string) => setDraft((d) => ({ ...d, fields: { ...d.fields, [key]: v } }));
  const setOpt = <K extends keyof ApplicationDraft['optional']>(key: K, v: ApplicationDraft['optional'][K]) =>
    setDraft((d) => ({ ...d, optional: { ...d.optional, [key]: v } }));

  const goPreview = () => {
    setError(null);
    if (!previewEdited) setPreview(generated);
    setStep('preview');
  };

  // The ONLY place anything is sent, and only from the renter's tap on "Send intro".
  const submit = async () => {
    if (step !== 'preview' || busy) return;
    const check = canSubmitDraft(preview);
    if (!check.ok) { setError(check.reason || 'Your message is empty.'); return; }
    setBusy(true); setError(null);
    try {
      const r = await sendApplicationDraft({ renterId, listing, text: preview });
      if (!r.ok) { setError(r.message); return; }
      onSent({ matchId: r.matchId, interestRecorded: r.interestRecorded });
    } finally {
      setBusy(false);
    }
  };

  if (!visible) return null;

  const inputStyle = {
    minHeight: 44, borderWidth: 1, borderColor: p.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10,
    color: p.ink, backgroundColor: p.card,
  } as any;

  const content = (
    <View style={{
      flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: Platform.OS === 'web' ? 'center' : 'flex-end', alignItems: 'center',
      ...(inline ? { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 120 } : {}),
    }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{
        width: '100%', maxWidth: 560, maxHeight: '92%', backgroundColor: p.card,
        borderTopLeftRadius: 20, borderTopRightRadius: 20,
        borderBottomLeftRadius: Platform.OS === 'web' ? 20 : 0, borderBottomRightRadius: Platform.OS === 'web' ? 20 : 0,
      }}>
        <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ color: p.ink, fontSize: 20, fontWeight: '800', flex: 1 }} numberOfLines={2}>
              {step === 'details' ? PI_DRAFT_COPY.listingIntro : 'Preview your intro'}{listing.title ? ` · ${listing.title}` : ''}
            </Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={{ padding: 8 }} testID="appdraft-close">
              <Text style={{ color: p.muted, fontSize: 22 }}>×</Text>
            </Pressable>
          </View>

          {step === 'details' ? (
            <>
              <Hint p={p}>
                {loading ? 'Filling in your profile…' : 'A friendly intro to the host, not a formal application. We filled in what your profile already has. Change or remove anything. Nothing is sent until you review the preview and tap Send intro.'}
              </Hint>
              {DRAFT_CORE_FIELDS.map((f) => {
                const fromProfile = draft.fromProfile[f.key];
                const value = draft.fields[f.key];
                return (
                  <View key={f.key} style={{ gap: 6 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <Label p={p}>{f.label}</Label>
                      <Text style={{ color: p.muted, fontSize: 12 }} testID={`appdraft-src-${f.key}`}>
                        {fromProfile ? 'From your profile' : 'Optional · not on your profile yet'}
                      </Text>
                    </View>
                    <TextInput
                      value={value}
                      onChangeText={(v) => setField(f.key, f.multiline ? v.slice(0, 600) : v.slice(0, 120))}
                      multiline={!!f.multiline}
                      placeholder={fromProfile ? '' : `Add ${f.label.toLowerCase()} (optional)`}
                      placeholderTextColor={p.muted}
                      accessibilityLabel={f.label}
                      testID={`appdraft-field-${f.key}`}
                      style={[inputStyle, f.multiline ? { minHeight: 72, textAlignVertical: 'top' } : null]}
                    />
                  </View>
                );
              })}

              <View style={{ height: 1, backgroundColor: p.line, marginVertical: 4 }} />
              <Label p={p}>Ready to share?</Label>
              <Hint p={p}>{OPTIONAL_LABEL}. Tick any that apply; unticked ones are left out of your intro.</Hint>

              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {READINESS_TOGGLES.map((t) => (
                  <Chip key={t.key} p={p} label={`${draft.optional[t.key] ? '✓ ' : ''}${t.label} (optional)`} on={draft.optional[t.key]}
                    onPress={() => setOpt(t.key, !draft.optional[t.key])} testID={`appdraft-ready-${t.key}`} />
                ))}
              </View>

              <View style={{ gap: 6 }}>
                <Label p={p}>Note to the host (optional)</Label>
                <TextInput
                  value={draft.optional.note}
                  onChangeText={(v) => setOpt('note', v.slice(0, 600))}
                  multiline
                  placeholder="Anything else you'd like to say"
                  placeholderTextColor={p.muted}
                  accessibilityLabel="Note to the host, optional"
                  testID="appdraft-note"
                  style={[inputStyle, { minHeight: 72, textAlignVertical: 'top' }]}
                />
              </View>

              <Btn p={p} label="Review preview" onPress={goPreview} testID="appdraft-review" />
            </>
          ) : (
            <>
              <Hint p={p}>This is exactly what the host will receive. Edit it here if you like. It is only sent when you tap Send intro.</Hint>
              <TextInput
                value={preview}
                onChangeText={(v) => { setPreview(v.slice(0, MESSAGE_MAX_LENGTH)); setPreviewEdited(true); }}
                multiline
                accessibilityLabel="Intro preview, editable"
                testID="appdraft-preview"
                style={[inputStyle, { minHeight: 220, textAlignVertical: 'top', lineHeight: 21 }]}
              />
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <Hint p={p}>{preview.length}/{MESSAGE_MAX_LENGTH}</Hint>
                {previewEdited ? (
                  <Pressable onPress={() => { setPreview(generated); setPreviewEdited(false); }} accessibilityRole="button" testID="appdraft-reset">
                    <Text style={{ color: p.primary, fontWeight: '700', fontSize: 13 }}>Reset to my details</Text>
                  </Pressable>
                ) : null}
              </View>
              {error ? <Text style={{ color: p.danger, fontWeight: '600' }} accessibilityLiveRegion="polite" testID="appdraft-error">{error}</Text> : null}
              <Btn p={p} label={busy ? 'Sending…' : 'Send intro'} onPress={submit} busy={busy} disabled={!canSubmitDraft(preview).ok} testID="appdraft-send" />
              <Btn p={p} kind="outline" label="Back to details" onPress={() => { setError(null); setStep('details'); }} testID="appdraft-back" />
              <Hint p={p} style={{ textAlign: 'center' }}>Free. It goes to your Messages too, so you can keep chatting with the host.</Hint>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );

  if (inline) return content;
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      {content}
    </Modal>
  );
}
