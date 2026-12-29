import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput, Image, ActivityIndicator } from 'react-native';
import { supabase } from '../../../lib/supabase';
import { A, Btn, Card, H3, Small, Sub } from './_shell';
import {
  ADMIN_MFA_RECOVERY_TEXT,
  isValidTotpCode,
  normalizeTotpCode,
  totpQrToImageUri,
  unverifiedTotpFactors,
  verifiedTotpFactors,
} from '../../../utils/adminMfaGate';

/**
 * Admin MFA screens (Supabase Auth TOTP). Plain use of the existing admin panel components.
 * Needs Designer pass.
 */

const inputStyle = {
  borderWidth: 1, borderColor: A.line, borderRadius: 10, padding: 10, fontSize: 18,
  letterSpacing: 4, color: A.ink, maxWidth: 220,
} as const;

function CodeField({ value, onChange, onSubmit, testID }: { value: string; onChange: (v: string) => void; onSubmit: () => void; testID: string }) {
  return (
    <TextInput
      testID={testID}
      value={value}
      onChangeText={(v) => onChange(normalizeTotpCode(v))}
      placeholder="123456"
      placeholderTextColor={A.ink4}
      keyboardType="number-pad"
      autoComplete="one-time-code"
      maxLength={6}
      onSubmitEditing={onSubmit}
      accessibilityLabel="6-digit authenticator code"
      style={inputStyle as any}
    />
  );
}

function RecoveryNote() {
  return <Text testID="admin-mfa-recovery" style={{ fontSize: 12, color: A.ink3 }}>{ADMIN_MFA_RECOVERY_TEXT}</Text>;
}

/** After a successful verify, refresh so the stored session JWT carries aal2, then confirm the level. */
async function refreshToAal2(): Promise<boolean> {
  await supabase.auth.refreshSession();
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return data?.currentLevel === 'aal2';
}

export function AdminMfaEnrollScreen({ onEnrolled }: { onEnrolled: () => void }) {
  const [loading, setLoading] = useState(true);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState<string>('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const start = useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      // Clear abandoned, unverified enrollments so a fresh QR can be issued.
      const { data: list } = await supabase.auth.mfa.listFactors();
      for (const f of unverifiedTotpFactors(list as any)) {
        await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Rhome admin ' + new Date().toISOString().slice(0, 10) });
      if (error || !data) throw error || new Error('enroll failed');
      setFactorId(data.id);
      setQr(totpQrToImageUri((data as any).totp?.qr_code));
      setSecret(String((data as any).totp?.secret || ''));
    } catch (e: any) {
      setErr(e?.message ? 'Could not start MFA setup: ' + e.message : 'Could not start MFA setup.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void start(); }, [start]);

  const verify = async () => {
    if (!factorId || !isValidTotpCode(code) || busy) return;
    setBusy(true); setErr(null);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: normalizeTotpCode(code) });
      if (error) throw error;
      const ok = await refreshToAal2();
      if (!ok) throw new Error('Your session did not update. Sign out and sign back in.');
      onEnrolled();
    } catch (e: any) {
      setErr(e?.message ? 'That code did not work: ' + e.message : 'That code did not work. Try the newest code from your app.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View testID="admin-mfa-enroll" style={{ flex: 1, minHeight: 480, alignItems: 'center', backgroundColor: A.bg2, padding: 24 }}>
      <Card style={{ width: 520, maxWidth: '100%' as any, gap: 12 }}>
        <H3>Set up two-factor authentication</H3>
        <Sub>Admin access requires an authenticator app (TOTP). Scan the QR code with an authenticator app, or enter the secret manually, then type the 6-digit code it shows.</Sub>
        {loading ? <ActivityIndicator color={A.primary} /> : null}
        {!loading && qr ? (
          <Image testID="admin-mfa-qr" source={{ uri: qr }} style={{ width: 200, height: 200 }} accessibilityLabel="QR code for your authenticator app" />
        ) : null}
        {!loading && secret ? (
          <View style={{ gap: 4 }}>
            <Small>Manual secret</Small>
            <Text testID="admin-mfa-secret" selectable style={{ fontFamily: 'monospace' as any, fontSize: 15, color: A.ink }}>{secret}</Text>
          </View>
        ) : null}
        {!loading && factorId ? (
          <View style={{ gap: 8 }}>
            <Small>6-digit code</Small>
            <CodeField value={code} onChange={setCode} onSubmit={verify} testID="admin-mfa-enroll-code" />
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Btn label={busy ? 'Verifying…' : 'Verify and continue'} onPress={verify} disabled={busy || !isValidTotpCode(code)} />
              <Btn label="New QR code" variant="outline" onPress={() => { void start(); }} disabled={busy} />
            </View>
          </View>
        ) : null}
        {!loading && !factorId && err ? <Btn label="Try again" variant="outline" onPress={() => { void start(); }} /> : null}
        {err ? <Text testID="admin-mfa-error" style={{ color: A.danger, fontSize: 13 }}>{err}</Text> : null}
        <RecoveryNote />
      </Card>
    </View>
  );
}

export function AdminMfaChallengeScreen({ onVerified }: { onVerified: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const verify = async () => {
    if (!isValidTotpCode(code) || busy) return;
    setBusy(true); setErr(null);
    try {
      const { data: list, error: listErr } = await supabase.auth.mfa.listFactors();
      if (listErr) throw listErr;
      const factor = verifiedTotpFactors(list as any)[0];
      if (!factor) throw new Error('No authenticator is set up on this account.');
      const { data: ch, error: chErr } = await supabase.auth.mfa.challenge({ factorId: factor.id });
      if (chErr || !ch) throw chErr || new Error('challenge failed');
      const { error: vErr } = await supabase.auth.mfa.verify({ factorId: factor.id, challengeId: ch.id, code: normalizeTotpCode(code) });
      if (vErr) throw vErr;
      const ok = await refreshToAal2();
      if (!ok) throw new Error('Your session did not update. Sign out and sign back in.');
      onVerified();
    } catch (e: any) {
      setErr(e?.message ? 'That code did not work: ' + e.message : 'That code did not work. Try the newest code from your app.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View testID="admin-mfa-challenge" style={{ alignItems: 'center', paddingVertical: 24 }}>
      <Card style={{ width: 480, maxWidth: '100%' as any, gap: 12 }}>
        <H3>Enter your authenticator code</H3>
        <Sub>Pi Profiles needs a two-factor check for this session. Enter the 6-digit code from your authenticator app.</Sub>
        <CodeField value={code} onChange={setCode} onSubmit={verify} testID="admin-mfa-challenge-code" />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Btn label={busy ? 'Verifying…' : 'Verify'} onPress={verify} disabled={busy || !isValidTotpCode(code)} />
        </View>
        {err ? <Text testID="admin-mfa-error" style={{ color: A.danger, fontSize: 13 }}>{err}</Text> : null}
        <RecoveryNote />
      </Card>
    </View>
  );
}
