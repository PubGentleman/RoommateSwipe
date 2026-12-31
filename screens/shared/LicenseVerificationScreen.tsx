/**
 * Agent / brokerage license verification (signup and Settings). Submits to the verify-license
 * Edge Function via services/licenseService.ts; the state's public record decides, never this screen.
 * Themed (light/dark) through useTheme.
 */
import React, { useMemo, useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, StyleSheet, ActivityIndicator } from 'react-native';
import { useTheme as useOriginalTheme } from '@/hooks/useTheme';
import { B8, DISPLAY, BODY } from '../../components/batch8/b8primitives';
import type { ThemeColors } from '@/constants/theme';
import { a11yState } from '../../utils/a11y';
import { LICENSE_TYPES, type LicenseClaim, type LicenseType, type StoredLicense } from '../../supabase/functions/_shared/license/types.ts';
import { validateClaim, LICENSE_STATUS_COPY, type ClaimError } from '../../supabase/functions/_shared/license/service.ts';
import { stateLookup } from '../../supabase/functions/_shared/license/states.ts';

const TYPE_LABEL: Record<LicenseType, string> = {
  salesperson: 'Salesperson', associate_broker: 'Associate broker', broker: 'Broker', brokerage: 'Brokerage (office)',
};
const ERROR_COPY: Record<ClaimError, string> = {
  state: 'Enter the 2-letter state that issued the license.',
  licenseType: 'Choose a license type.',
  licenseNumber: 'Enter the license number exactly as the state shows it.',
  legalName: 'Enter your legal name as it appears on the license.',
  sponsoringBrokerage: 'Salespeople need their sponsoring brokerage.',
  representativeBroker: 'Brokerages need their representative broker.',
};

export interface LicenseVerificationScreenProps {
  current?: { status: StoredLicense['status']; expiresOn: string | null; licenseNumber?: string; state?: string } | null;
  onSubmit: (claim: LicenseClaim) => Promise<{ status: StoredLicense['status']; failedChecks: string[]; expiresOn: string | null }>;
  initial?: Partial<LicenseClaim>;
  embedded?: boolean;
}

export function LicenseVerificationScreen({ current, onSubmit, initial, embedded }: LicenseVerificationScreenProps) {
  const { theme: originalTheme } = useOriginalTheme();
  const theme = {
    ...originalTheme, background: B8.canvas, card: B8.card, text: B8.ink, textSecondary: B8.muted,
    border: B8.lineStrong, success: B8.okInk, error: B8.link, primary: B8.coral, buttonText: B8.ink,
  } as ThemeColors;
  const s = useMemo(() => makeStyles(theme), [theme]);
  const [claim, setClaim] = useState<Partial<LicenseClaim>>({ state: 'NY', licenseType: 'salesperson', ...initial });
  const [errors, setErrors] = useState<ClaimError[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(current ?? null);
  React.useEffect(() => { if (current) setStatus(current); }, [current]);
  const [failed, setFailed] = useState<string[]>([]);
  const set = (k: keyof LicenseClaim) => (v: string) => setClaim((c) => ({ ...c, [k]: v }));
  const copy = LICENSE_STATUS_COPY[status?.status ?? 'none'];
  const lookup = claim.state ? stateLookup(claim.state) : undefined;

  async function submit() {
    const e = validateClaim(claim);
    setErrors(e);
    if (e.length) return;
    setBusy(true);
    try {
      const r = await onSubmit({ ...(claim as LicenseClaim), state: claim.state!.toUpperCase() });
      setStatus({ status: r.status, expiresOn: r.expiresOn });
      setFailed(r.failedChecks);
    } catch {
      setStatus({ status: 'pending', expiresOn: null });
    } finally { setBusy(false); }
  }

  const field = (label: string, k: keyof LicenseClaim, placeholder: string, testID: string) => (
    <View style={s.field}>
      <Text style={s.label} nativeID={`${testID}-label`}>{label}</Text>
      <TextInput
        testID={testID} accessibilityLabel={label} value={(claim[k] as string) ?? ''} onChangeText={set(k)} placeholder={placeholder}
        placeholderTextColor={theme.textSecondary} autoCapitalize={k === 'state' || k === 'licenseNumber' ? 'characters' : 'words'}
        style={[s.input, errors.includes(k as ClaimError) && s.inputError]}
      />
      {errors.includes(k as ClaimError) ? <Text style={s.error} accessibilityRole="alert">{ERROR_COPY[k as ClaimError]}</Text> : null}
    </View>
  );

  return (
    <Frame embedded={embedded} s={s}>
      <Text style={s.body}>Agents and brokerages need an active license before claiming groups, contacting renters or posting listings. We check it against the issuing state's public record and re-check it nightly.</Text>

      <View testID="license-status" style={[s.status, status?.status === 'verified' ? s.statusOk : status?.status === 'suspended' || status?.status === 'rejected' ? s.statusBad : null]}>
        <Text style={s.statusTitle}>{copy.title}</Text>
        <Text style={s.body}>{copy.body}</Text>
        {status?.expiresOn ? <Text style={s.small}>State record expires {status.expiresOn}</Text> : null}
        {failed.length ? <Text style={s.small}>Did not match: {failed.join(', ')}</Text> : null}
      </View>

      {field('Issuing state', 'state', 'NY', 'license-state')}
      {claim.state && claim.state.length === 2 && !lookup?.automatedInBuild ? <Text style={s.small} testID="license-manual-note">{claim.state.toUpperCase()}: no automated check yet; a person reviews it with {lookup?.regulator ?? 'the state regulator'}, usually within 2 business days.</Text> : null}

      <Text style={s.label}>License type</Text>
      <View style={s.chips} accessibilityRole="radiogroup">
        {LICENSE_TYPES.map((t) => {
          const on = claim.licenseType === t;
          return (
            <Pressable key={t} testID={`license-type-${t}`} onPress={() => setClaim((c) => ({ ...c, licenseType: t }))}
              accessibilityRole="radio" {...a11yState({ checked: on })} style={[s.chip, on && s.chipOn]}>
              <Text style={[s.chipText, on && s.chipTextOn]}>{TYPE_LABEL[t]}</Text>
            </Pressable>
          );
        })}
      </View>

      {field(claim.state?.toUpperCase() === 'NY' ? 'NY DOS license number' : 'License number', 'licenseNumber', 'e.g. 10401234567', 'license-number')}
      {field(claim.licenseType === 'brokerage' ? 'Brokerage legal name' : 'Legal name', 'legalName', 'As shown on the license', 'license-name')}
      {claim.licenseType === 'salesperson' ? field('Sponsoring brokerage', 'sponsoringBrokerage', 'Brokerage that holds your license', 'license-sponsor') : null}
      {claim.licenseType === 'brokerage' ? field('Representative broker', 'representativeBroker', 'Broker of record', 'license-rep') : null}

      <Pressable testID="license-submit" onPress={submit} disabled={busy} accessibilityRole="button" accessibilityLabel="Submit license for review" {...a11yState({ disabled: busy, busy })} style={[s.cta, busy && { opacity: 0.7 }]}>
        {busy ? <ActivityIndicator color={B8.ink} /> : <Text style={s.ctaText}>Submit license for review</Text>}
      </Pressable>
      <Text style={s.small}>We keep only the number, status, expiry and when we checked. Names you enter are used for the match and deleted after any manual review.</Text>
    </Frame>
  );
}

function Frame({ embedded, s, children }: { embedded?: boolean; s: ReturnType<typeof makeStyles>; children: React.ReactNode }) {
  if (embedded) return <View style={[s.content, { padding: 0, gap: 12 }]}>{children}</View>;
  return <ScrollView style={s.root} contentContainerStyle={s.content}>{children}</ScrollView>;
}

const makeStyles = (t: ThemeColors) => StyleSheet.create({
  root: { flex: 1, backgroundColor: t.background },
  content: { padding: 20, gap: 12, maxWidth: 560, width: '100%', alignSelf: 'center' },
  h1: { color: t.text, fontSize: 22, fontWeight: '700' },
  body: { color: t.textSecondary, fontSize: 15, lineHeight: 21 },
  small: { color: t.textSecondary, fontSize: 14, lineHeight: 19 },
  status: { borderRadius: 12, padding: 14, backgroundColor: t.card, borderWidth: 1, borderColor: t.border, gap: 4 },
  statusOk: { borderColor: t.success },
  statusBad: { borderColor: t.error },
  statusTitle: { color: t.text, fontSize: 16, fontWeight: '700' },
  field: { gap: 6 },
  label: { color: t.text, fontSize: 14, fontWeight: '600' },
  input: { minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: t.border, backgroundColor: t.card, color: t.text, paddingHorizontal: 12, fontSize: 16 },
  inputError: { borderColor: t.error },
  error: { color: t.error, fontSize: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 22, borderWidth: 1, borderColor: t.border, backgroundColor: t.card },
  chipOn: { backgroundColor: B8.ink, borderColor: B8.ink },
  chipText: { color: t.text, fontSize: 14, fontWeight: '600' },
  chipTextOn: { color: '#FFFFFF' },
  cta: { minHeight: 48, borderRadius: 12, backgroundColor: t.primary, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  ctaText: { color: t.buttonText, fontSize: 16, fontWeight: '700' },
});

export default LicenseVerificationScreen;
