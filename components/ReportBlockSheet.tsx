/**
 * Web/desktop version of the report + block pattern (Designer M5). Same reasons, copy and
 * API as the native ReportBlockModal (constants/reportBlock.ts). No browser confirm/alert:
 * block asks inside the sheet, and the result is shown inside the sheet.
 */
import React, { useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, TextInput, ScrollView, Platform, Alert } from 'react-native';
import { ReportFailure, REPORT_FAILURE_TITLE, REPORT_FAILURE_BODY } from './ReportFailure';
import { a11yState } from '../utils/a11y';
import { getReasonsForType, getLabelsForType, type ReportType } from '../constants/reportBlock';
import { tokens, palette, MIN_TAP, MIN_TEXT } from '../constants/tokens';

export interface ReportBlockSheetProps {
  visible: boolean;
  onClose: () => void;
  userName: string;
  type?: ReportType;
  onReport: (reason: string, details?: string) => Promise<void> | void;
  onBlock?: () => Promise<void> | void;
  initialStep?: 'menu' | 'report' | 'confirmBlock';
}

export function ReportBlockSheet({ visible, onClose, userName, type = 'user', onReport, onBlock, initialStep = 'menu' }: ReportBlockSheetProps) {
  const [step, setStep] = useState<'menu' | 'report' | 'confirmBlock' | 'done'>(initialStep);
  const [reason, setReason] = useState<string | null>(null);
  const [details, setDetails] = useState('');
  const [doneMsg, setDoneMsg] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reportFailed, setReportFailed] = useState(false);
  const inFlight = useRef(false);
  if (!visible) return null;
  const reasons = getReasonsForType(type);
  const L = getLabelsForType(type, userName);
  const close = () => { if (inFlight.current) return; setStep('menu'); setReason(null); setDetails(''); setError(null); setReportFailed(false); onClose(); };
  const run = async (fn: () => Promise<void> | void, msg: string) => {
    setBusy(true); setError(null);
    try { await fn(); setDoneMsg(msg); setStep('done'); }
    catch (e: any) { setError(e?.message || 'Something went wrong. Try again.'); }
    finally { setBusy(false); }
  };

  const submitReport = async () => {
    if (!reason || inFlight.current) return;
    inFlight.current = true;
    setBusy(true); setError(null);
    let failed = false;
    try {
      await onReport(reason, details.trim() || undefined);
      setReportFailed(false);
      setDoneMsg(L.successMsg);
      setStep('done');
    } catch {
      failed = true;
      setReportFailed(true);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
    if (failed && Platform.OS !== 'web') {
      Alert.alert(REPORT_FAILURE_TITLE, REPORT_FAILURE_BODY, [
        { text: 'Cancel', style: 'cancel', onPress: close },
        { text: 'Try again', onPress: () => { void submitReport(); } },
      ]);
    }
  };

  return (
    <View style={s.scrim} testID="report-block-sheet">
      <View style={s.sheet} accessibilityViewIsModal accessibilityRole={'dialog' as any} accessibilityLabel={L.title}>
        <View style={s.header}>
          <Text style={s.title}>{step === 'report' ? L.reportTitle : step === 'confirmBlock' ? L.blockConfirmTitle : step === 'done' ? 'Done' : L.title}</Text>
          <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Close" style={s.iconBtn} testID="report-close">
            <Text style={s.x}>✕</Text>
          </Pressable>
        </View>

        {step === 'menu' && (
          <View>
            <Text style={s.sub}>{L.subtitle}</Text>
            <Pressable style={s.option} onPress={() => setStep('report')} accessibilityRole="button" accessibilityLabel={L.reportLabel} accessibilityHint={L.reportDesc} testID="report-open">
              <Text style={s.optTitle}>{L.reportLabel}</Text>
              <Text style={s.optDesc}>{L.reportDesc}</Text>
            </Pressable>
            {L.showBlock && onBlock ? (
              <Pressable style={[s.option, { borderColor: palette.red }]} onPress={() => setStep('confirmBlock')} accessibilityRole="button" accessibilityLabel={L.blockLabel} accessibilityHint={L.blockDesc} testID="block-open">
                <Text style={[s.optTitle, { color: palette.red }]}>{L.blockLabel}</Text>
                <Text style={s.optDesc}>{L.blockDesc}</Text>
              </Pressable>
            ) : null}
          </View>
        )}

        {step === 'report' && (
          <ScrollView style={{ maxHeight: 420 }}>
            <View accessibilityRole="radiogroup" accessibilityLabel="Reason">
              {reasons.map((r) => (
                <Pressable key={r.id} onPress={() => setReason(r.id)} style={[s.reason, reason === r.id && s.reasonOn]}
                  accessibilityRole="radio" accessibilityLabel={r.label} {...a11yState({ selected: reason === r.id, checked: reason === r.id })} testID={`report-reason-${r.id}`}>
                  <Text style={s.reasonText}>{r.label}</Text>
                  {reason === r.id ? <Text style={s.reasonText}>✓</Text> : null}
                </Pressable>
              ))}
            </View>
            <TextInput value={details} onChangeText={setDetails} placeholder="Add details (optional)" placeholderTextColor={tokens.textMuted}
              style={s.input} multiline maxLength={500} accessibilityLabel="Details, optional" />
            {reportFailed && Platform.OS === 'web' ? (
              <ReportFailure onRetry={() => { void submitReport(); }} onCancel={close} busy={busy} />
            ) : (
              <Pressable disabled={!reason || busy} onPress={() => { void submitReport(); }}
                style={[s.primary, (!reason || busy) && { opacity: 0.5 }]} accessibilityRole="button" accessibilityLabel="Submit report" {...a11yState({ disabled: !reason || busy })} testID="report-submit">
                <Text style={s.primaryText}>Submit report</Text>
              </Pressable>
            )}
          </ScrollView>
        )}

        {step === 'confirmBlock' && (
          <View>
            <Text style={s.sub}>{L.blockConfirmMsg}</Text>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Pressable onPress={() => setStep('menu')} style={s.secondary} accessibilityRole="button" accessibilityLabel="Cancel"><Text style={s.secondaryText}>Cancel</Text></Pressable>
              <Pressable onPress={() => run(() => onBlock!(), L.blockSuccessMsg)} disabled={busy} style={[s.danger, busy && { opacity: 0.5 }]} accessibilityRole="button" accessibilityLabel={`Block ${userName}`} testID="block-confirm">
                <Text style={s.dangerText}>Block</Text>
              </Pressable>
            </View>
          </View>
        )}

        {step === 'done' && (
          <View>
            <Text style={s.sub} accessibilityLiveRegion="polite">{doneMsg}</Text>
            <Pressable onPress={close} style={s.primary} accessibilityRole="button" accessibilityLabel="Close"><Text style={s.primaryText}>OK</Text></Pressable>
          </View>
        )}
        {error ? <Text style={s.error} accessibilityLiveRegion="assertive">{error}</Text> : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  scrim: { position: 'absolute' as any, top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(15,23,42,0.55)', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: 16 },
  sheet: { width: '100%', maxWidth: 440, backgroundColor: '#fff', borderRadius: 16, padding: 20 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  title: { fontSize: 18, fontWeight: '700', color: palette.ink, flex: 1 },
  iconBtn: { width: MIN_TAP, height: MIN_TAP, alignItems: 'center', justifyContent: 'center' },
  x: { fontSize: 18, color: palette.ink2 },
  sub: { fontSize: MIN_TEXT, color: palette.ink2, marginBottom: 14, lineHeight: 20 },
  option: { borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12, padding: 14, marginBottom: 10, minHeight: MIN_TAP },
  optTitle: { fontSize: 16, fontWeight: '600', color: palette.ink },
  optDesc: { fontSize: MIN_TEXT, color: tokens.textMuted, marginTop: 2 },
  reason: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 10, paddingHorizontal: 14, minHeight: MIN_TAP, marginBottom: 8 },
  reasonOn: { borderColor: palette.ink, backgroundColor: '#F1F5F9' },
  reasonText: { fontSize: MIN_TEXT, color: palette.ink },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, padding: 12, minHeight: 80, fontSize: MIN_TEXT, color: palette.ink, marginVertical: 8 },
  primary: { backgroundColor: tokens.primary, borderRadius: 10, minHeight: MIN_TAP, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  primaryText: { color: tokens.onPrimary, fontWeight: '700', fontSize: 16 },
  secondary: { flex: 1, borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, minHeight: MIN_TAP, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: palette.ink, fontWeight: '600', fontSize: 16 },
  danger: { flex: 1, backgroundColor: palette.red, borderRadius: 10, minHeight: MIN_TAP, alignItems: 'center', justifyContent: 'center' },
  dangerText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  error: { color: tokens.errorText, fontSize: MIN_TEXT, marginTop: 10 },
});
