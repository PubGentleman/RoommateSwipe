import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, Image, ActivityIndicator, Pressable, Platform, Linking, ScrollView, useWindowDimensions } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
import { Card } from './_shell';
import {
  ADMIN_MFA_RECOVERY_TEXT,
  isValidTotpCode,
  normalizeTotpCode,
  totpQrToImageUri,
  unverifiedTotpFactors,
  verifiedTotpFactors,
} from '../../../utils/adminMfaGate';
import {
  holdAdminMfaTransition,
  releaseAdminMfaTransition,
  showAdminMfaScreen,
} from '../../../utils/adminMfaUi';

/**
 * Admin MFA screens (Supabase Auth TOTP). Visual spec: Designer D3, Dec 29 2026.
 */

const INK = '#111111';
const MUTED = '#5F6368';
const CORAL = '#FF5A4A';
const CORAL_TEXT = '#C62F28';
const NEUTRAL = '#F2F3F5';
const ERROR = '#B42318';
const HAIRLINE = 'rgba(17,17,17,0.12)';
const SANS = Platform.OS === 'web' ? "'Inter', system-ui, sans-serif" : 'Inter';
const DISPLAY = Platform.OS === 'web' ? "'Plus Jakarta Sans', Inter, system-ui, sans-serif" : 'Plus Jakarta Sans';
const MONO = Platform.OS === 'web' ? "ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace" : 'monospace';

const body = { fontFamily: SANS, fontSize: 14, lineHeight: 20, color: INK } as const;
const labelStyle = { fontFamily: SANS, fontSize: 14, lineHeight: 20, fontWeight: '600', color: INK } as const;
const errorStyle = { fontFamily: SANS, fontSize: 14, lineHeight: 20, color: ERROR } as const;

function useMobile() {
  const { width } = useWindowDimensions();
  return width < 768;
}

function useMfaScreenVisibility() {
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused) return;
    return showAdminMfaScreen();
  }, [focused]);
}

function ErrorText({ children }: { children: React.ReactNode }) {
  return (
    <Text
      testID="admin-mfa-error"
      accessibilityLiveRegion="polite"
      {...({ 'aria-live': 'polite' } as any)}
      style={errorStyle}
    >
      {children}
    </Text>
  );
}

function MfaButton({ label, onPress, disabled, secondary, testID }: {
  label: string; onPress: () => void; disabled?: boolean; secondary?: boolean; testID?: string;
}) {
  const mobile = useMobile();
  const bg = secondary ? '#FFFFFF' : disabled ? NEUTRAL : CORAL;
  const fg = !secondary && disabled ? '#8A9099' : INK;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      onPress={disabled ? undefined : onPress}
      style={{
        height: 44,
        minHeight: 44,
        paddingHorizontal: 20,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: secondary ? HAIRLINE : bg,
        backgroundColor: bg,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        width: mobile ? '100%' : undefined,
      }}
    >
      <Text style={{ fontFamily: SANS, fontSize: 14, fontWeight: '600', color: fg }}>{label}</Text>
    </Pressable>
  );
}

function CodeField({ value, onChange, onSubmit, error, inputRef, testID, verified }: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  error: string | null;
  inputRef: React.RefObject<TextInput | null>;
  testID: string;
  verified: boolean;
}) {
  const mobile = useMobile();
  return (
    <View style={{ gap: 8, width: '100%' }}>
      <Text style={labelStyle}>6-digit code</Text>
      <TextInput
        ref={inputRef}
        testID={testID}
        value={value}
        onChangeText={(v) => onChange(normalizeTotpCode(v))}
        editable={!verified}
        placeholder="123456"
        placeholderTextColor="#8A9099"
        keyboardType="number-pad"
        inputMode="numeric"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={6}
        onSubmitEditing={onSubmit}
        accessibilityLabel="6-digit authenticator code"
        {...({ 'aria-invalid': !!error } as any)}
        style={{
          fontFamily: SANS,
          fontSize: 20,
          fontVariant: ['tabular-nums'],
          letterSpacing: 6,
          height: 48,
          width: mobile ? '100%' : 240,
          maxWidth: '100%',
          ...(error && Platform.OS === 'web' ? { outlineStyle: 'none', outlineWidth: 0 } : {}),
          borderWidth: error ? 1.5 : 1,
          borderColor: error ? ERROR : HAIRLINE,
          borderRadius: 10,
          paddingHorizontal: 12,
          paddingVertical: 0,
          color: INK,
          backgroundColor: '#FFFFFF',
        } as any}
      />
      {/* Always mounted so screen readers announce a new error. */}
      <View {...({ 'aria-live': 'polite' } as any)} accessibilityLiveRegion="polite">
        {error ? <ErrorText>{error}</ErrorText> : null}
      </View>
    </View>
  );
}

function RecoveryNote() {
  const [before, after] = ADMIN_MFA_RECOVERY_TEXT.split('hello@rhomeapp.io');
  const linkStyle = { fontFamily: SANS, fontSize: 14, lineHeight: 20, color: CORAL_TEXT, textDecorationLine: 'underline' } as const;
  return (
    <View testID="admin-mfa-recovery" style={{ marginTop: 12, paddingTop: 16, borderTopWidth: 1, borderTopColor: HAIRLINE }}>
      <Text style={{ fontFamily: SANS, fontSize: 14, lineHeight: 20, color: MUTED }}>
        {before}
        {Platform.OS === 'web' ? (
          React.createElement('a', {
            href: 'mailto:hello@rhomeapp.io',
            'data-testid': 'admin-mfa-recovery-link',
            style: { color: CORAL_TEXT, fontFamily: SANS, fontSize: 14, textDecorationLine: 'underline', overflowWrap: 'anywhere' },
          }, 'hello@rhomeapp.io')
        ) : (
          <Text accessibilityRole="link" style={linkStyle} onPress={() => { void Linking.openURL('mailto:hello@rhomeapp.io'); }}>
            hello@rhomeapp.io
          </Text>
        )}
        {after}
      </Text>
    </View>
  );
}

function MfaCard({ testID, title, children }: { testID: string; title: string; children: React.ReactNode }) {
  const mobile = useMobile();
  const { width } = useWindowDimensions();
  useMfaScreenVisibility();
  return (
    <ScrollView
      testID={testID}
      style={{ flex: 1, alignSelf: 'stretch', backgroundColor: NEUTRAL }}
      contentContainerStyle={{
        flexGrow: 1,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: NEUTRAL,
        paddingVertical: 24,
        paddingHorizontal: width < 360 ? 12 : 16,
      }}
    >
      <Card style={{
        width: '100%',
        maxWidth: 440,
        backgroundColor: '#FFFFFF',
        borderRadius: 16,
        borderWidth: 1,
        borderColor: HAIRLINE,
        padding: mobile ? 20 : 24,
        gap: 12,
      }}>
        <Text accessibilityRole="header" style={{ fontFamily: DISPLAY, fontSize: 20, lineHeight: 28, fontWeight: '700', color: INK }}>{title}</Text>
        {children}
      </Card>
    </ScrollView>
  );
}

function ChallengeCard({ children }: { children: React.ReactNode }) {
  const mobile = useMobile();
  useMfaScreenVisibility();
  return (
    <View testID="admin-mfa-challenge" style={{ alignItems: 'center', alignSelf: 'stretch', backgroundColor: NEUTRAL, paddingVertical: 24, paddingHorizontal: mobile ? 0 : 16 }}>
      <Card style={{
        width: '100%',
        maxWidth: 440,
        backgroundColor: '#FFFFFF',
        borderRadius: 16,
        borderWidth: 1,
        borderColor: HAIRLINE,
        padding: mobile ? 20 : 24,
        gap: 12,
      }}>
        <Text accessibilityRole="header" style={{ fontFamily: DISPLAY, fontSize: 20, lineHeight: 28, fontWeight: '700', color: INK }}>Enter your authenticator code</Text>
        {children}
      </Card>
    </View>
  );
}

/** After a successful verify, refresh so the stored session JWT carries aal2, then confirm the level. */
async function refreshToAal2(): Promise<boolean> {
  await supabase.auth.refreshSession();
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return data?.currentLevel === 'aal2';
}

function focusAdminPageTitle() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  let tries = 0;
  const attempt = () => {
    const mfa = document.querySelector('[data-testid="admin-mfa-enroll"], [data-testid="admin-mfa-challenge"]');
    const title = document.querySelector('[data-testid="admin-console-title"]') as HTMLElement | null;
    if (title && !mfa) {
      title.setAttribute('tabindex', '-1');
      title.focus();
      return;
    }
    tries += 1;
    if (tries < 40) setTimeout(attempt, 50);
  };
  setTimeout(attempt, 0);
}

function VerifiedState() {
  return (
    <View testID="admin-mfa-verified" accessibilityLiveRegion="polite" {...({ 'aria-live': 'polite' } as any)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 }}>
      <Feather name="check-circle" size={18} color={INK} />
      <Text style={{ fontFamily: SANS, fontSize: 14, lineHeight: 20, fontWeight: '600', color: INK }}>Verified</Text>
    </View>
  );
}

function useVerificationUi() {
  const inputRef = useRef<TextInput>(null);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [verified, setVerified] = useState(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
      if (inFlight.current) releaseAdminMfaTransition();
    };
  }, []);

  const showVerifiedThen = (next: () => void): Promise<void> => new Promise((resolve) => {
    if (!mounted.current) { releaseAdminMfaTransition(); next(); resolve(); return; }
    setVerified(true);
    timer.current = setTimeout(() => {
      timer.current = null;
      releaseAdminMfaTransition();
      next();
      focusAdminPageTitle();
      resolve();
    }, 900);
  });

  return { inputRef, inFlight, verified, showVerifiedThen };
}

export function AdminMfaEnrollScreen({ onEnrolled }: { onEnrolled: () => void }) {
  const [loading, setLoading] = useState(true);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState<string>('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [setupErr, setSetupErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const mobile = useMobile();
  const { inputRef, inFlight, verified, showVerifiedThen } = useVerificationUi();

  const start = useCallback(async () => {
    setLoading(true); setErr(null); setSetupErr(null); setCode(''); setCopied(false);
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
      setSetupErr(e?.message ? 'Could not start MFA setup: ' + e.message : 'Could not start MFA setup.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void start(); }, [start]);

  const verify = async (value: string = code) => {
    if (!factorId || !isValidTotpCode(value) || busy || inFlight.current) return;
    inFlight.current = true;
    holdAdminMfaTransition();
    setBusy(true); setErr(null);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: normalizeTotpCode(value) });
      if (error) throw error;
      const ok = await refreshToAal2();
      if (!ok) throw new Error('Your session did not update. Sign out and sign back in.');
      await showVerifiedThen(onEnrolled);
    } catch {
      inFlight.current = false;
      releaseAdminMfaTransition();
      setErr('That code did not work.');
      setCode('');
      setTimeout(() => { inputRef.current?.focus(); }, 0);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const changeCode = (v: string) => {
    setCode(v);
    if (err) setErr(null);
    if (v.length === 6 && isValidTotpCode(v)) void verify(v);
  };

  const copySecret = async () => {
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(secret);
      } else {
        const Clipboard = require('expo-clipboard');
        await Clipboard.setStringAsync(secret);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // The secret stays selectable if the clipboard is unavailable.
    }
  };

  const grouped = secret.replace(/\s+/g, '').match(/.{1,4}/g)?.join(' ') ?? '';

  return (
    <MfaCard testID="admin-mfa-enroll" title="Set up two-factor authentication">
      <Text style={body}>Admin access requires an authenticator app (TOTP). Scan the QR code with an authenticator app, or enter the secret manually, then type the 6-digit code it shows.</Text>
      {loading ? <ActivityIndicator color={CORAL} /> : null}
      {!loading && qr ? (
        <View style={{ alignItems: 'center', gap: 8, width: '100%' }}>
          <Text style={[body, { textAlign: 'center' }]}>Scan with your authenticator app</Text>
          <View testID="admin-mfa-qr-frame" style={{ backgroundColor: '#FFFFFF', padding: 16, borderWidth: 1, borderColor: HAIRLINE, alignSelf: 'center' }}>
            <Image
              testID="admin-mfa-qr"
              source={{ uri: qr }}
              style={{ width: 184, height: 184 }}
              resizeMode="contain"
              accessibilityLabel="QR code for authenticator setup"
              {...({ alt: 'QR code for authenticator setup' } as any)}
            />
          </View>
        </View>
      ) : null}
      {!loading && secret ? (
        <View style={{ gap: 8, width: '100%' }}>
          <Text style={labelStyle}>Manual secret</Text>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: NEUTRAL, borderRadius: 8, paddingLeft: 12, paddingRight: 4, paddingVertical: 4, width: '100%', maxWidth: '100%' }}>
            <Text
              testID="admin-mfa-secret"
              selectable
              style={{ flex: 1, flexShrink: 1, minWidth: 0, fontFamily: MONO, fontSize: 14, lineHeight: 22, color: INK, paddingVertical: 10, ...(Platform.OS === 'web' ? ({ overflowWrap: 'anywhere', wordBreak: 'break-word' } as any) : {}) }}
            >
              {grouped}
            </Text>
            <Pressable
              testID="admin-mfa-copy"
              accessibilityRole="button"
              accessibilityLabel="Copy manual secret"
              onPress={() => { void copySecret(); }}
              style={{ minWidth: 44, minHeight: 44, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
            >
              <Text style={{ fontFamily: SANS, fontSize: 14, fontWeight: '600', color: CORAL_TEXT }}>{copied ? 'Copied' : 'Copy'}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      {verified ? <VerifiedState /> : null}
      {!loading && factorId && !verified ? (
        <View style={{ gap: 12 }}>
          <CodeField value={code} onChange={changeCode} onSubmit={() => { void verify(); }} error={err} inputRef={inputRef} testID="admin-mfa-enroll-code" verified={verified} />
          <View style={{ flexDirection: mobile ? 'column' : 'row', gap: 8, alignItems: mobile ? 'stretch' : 'center' }}>
            <MfaButton testID="admin-mfa-enroll-verify" label={busy ? 'Verifying…' : 'Verify and continue'} onPress={() => { void verify(); }} disabled={busy || !isValidTotpCode(code)} />
            <MfaButton testID="admin-mfa-new-qr" label="New QR code" secondary onPress={() => { void start(); }} disabled={busy} />
          </View>
        </View>
      ) : null}
      {setupErr ? <ErrorText>{setupErr}</ErrorText> : null}
      {!loading && !factorId && setupErr ? <MfaButton label="Try again" secondary onPress={() => { void start(); }} /> : null}
      <RecoveryNote />
    </MfaCard>
  );
}

export function AdminMfaChallengeScreen({ onVerified }: { onVerified: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const mobile = useMobile();
  const { inputRef, inFlight, verified, showVerifiedThen } = useVerificationUi();

  const verify = async (value: string = code) => {
    if (!isValidTotpCode(value) || busy || inFlight.current) return;
    inFlight.current = true;
    holdAdminMfaTransition();
    setBusy(true); setErr(null);
    try {
      const { data: list, error: listErr } = await supabase.auth.mfa.listFactors();
      if (listErr) throw listErr;
      const factor = verifiedTotpFactors(list as any)[0];
      if (!factor) throw new Error('No authenticator is set up on this account.');
      const { data: ch, error: chErr } = await supabase.auth.mfa.challenge({ factorId: factor.id });
      if (chErr || !ch) throw chErr || new Error('challenge failed');
      const { error: vErr } = await supabase.auth.mfa.verify({ factorId: factor.id, challengeId: ch.id, code: normalizeTotpCode(value) });
      if (vErr) throw vErr;
      const ok = await refreshToAal2();
      if (!ok) throw new Error('Your session did not update. Sign out and sign back in.');
      await showVerifiedThen(onVerified);
    } catch {
      inFlight.current = false;
      releaseAdminMfaTransition();
      setErr('That code did not work.');
      setCode('');
      setTimeout(() => { inputRef.current?.focus(); }, 0);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const changeCode = (v: string) => {
    setCode(v);
    if (err) setErr(null);
    if (v.length === 6 && isValidTotpCode(v)) void verify(v);
  };

  return (
    <ChallengeCard>
      <Text style={body}>Pi Profiles needs a two-factor check for this session. Enter the 6-digit code from your authenticator app.</Text>
      {verified ? <VerifiedState /> : (
        <>
          <CodeField value={code} onChange={changeCode} onSubmit={() => { void verify(); }} error={err} inputRef={inputRef} testID="admin-mfa-challenge-code" verified={verified} />
          <View style={{ flexDirection: mobile ? 'column' : 'row', gap: 8, alignItems: mobile ? 'stretch' : 'center' }}>
            <MfaButton testID="admin-mfa-challenge-verify" label={busy ? 'Verifying…' : 'Verify'} onPress={() => { void verify(); }} disabled={busy || !isValidTotpCode(code)} />
          </View>
        </>
      )}
      <RecoveryNote />
    </ChallengeCard>
  );
}
