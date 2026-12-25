import React, { useMemo, useState } from 'react';
import { View, Text, TextInput, StyleSheet, Pressable, ActivityIndicator, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '../../components/VectorIcons';
import { C, Button } from './_shell';
import { WebToastHost } from '../../components/WebToastHost';
import { notify } from './_actions';
import { supabase } from '../../lib/supabase';
import { WebBrandLogo } from '../../components/WebBrandLogo';
import { useAuth } from '../../contexts/AuthContext';
import { forceLocalSignOut } from '../../utils/authSignOut';
import {
  setPasswordRecoveryActive,
  storeAuthLoginNotice,
  stripAuthCallbackParams,
} from '../../utils/authCallbackUrl';

type Rule = { key: string; label: string; ok: boolean };

interface WebNewPasswordScreenProps {
  onComplete?: () => void | Promise<void>;
}

export default function WebNewPasswordScreen({ onComplete }: WebNewPasswordScreenProps = {}) {
  const navigation = useNavigation<any>();
  const { clearPasswordRecovery, passwordRecoveryMode, logout } = useAuth();
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [hasRecoverySession, setHasRecoverySession] = useState<boolean | null>(() => {
    if (passwordRecoveryMode) return true;
    return null;
  });

  React.useEffect(() => {
    if (passwordRecoveryMode) {
      setHasRecoverySession(true);
      return;
    }
    let live = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!live) return;
      const ok = !error && !!data?.session;
      setHasRecoverySession(ok);
      if (!ok && Platform.OS === 'web' && typeof window !== 'undefined' && window.location) {
        try {
          const clean = stripAuthCallbackParams(window.location.href);
          if (clean !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
            window.history.replaceState(null, '', clean);
          }
        } catch { /* ignore */ }
      }
    }).catch(() => {
      if (live) setHasRecoverySession(false);
    });
    return () => { live = false; };
  }, [passwordRecoveryMode]);

  const rules: Rule[] = useMemo(() => ([
    { key: 'len', label: 'At least 8 characters', ok: pw.length >= 8 },
    { key: 'upper', label: 'One uppercase letter', ok: /[A-Z]/.test(pw) },
    { key: 'num', label: 'One number', ok: /\d/.test(pw) },
    { key: 'sym', label: 'One symbol (!@#$…)', ok: /[^A-Za-z0-9]/.test(pw) },
  ]), [pw]);

  const allOk = rules.every((r) => r.ok);
  const matches = pw.length > 0 && pw === confirm;
  const canSubmit = allOk && matches && !submitting && hasRecoverySession === true;

  const goToLogin = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.history) {
      try { window.history.replaceState(null, '', '/login'); } catch { /* ignore */ }
    }
    try { navigation.navigate('Login' as any); } catch { /* no-op */ }
  };

  const goToForgot = () => {
    try {
      navigation.navigate('WebForgotPassword' as any);
      return;
    } catch { /* fall back */ }
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      try { window.location.assign('/forgot-password'); } catch { /* ignore */ }
    }
  };

  const onBackToLogin = async () => {
    setPasswordRecoveryActive(false);
    clearPasswordRecovery();
    if (hasRecoverySession) {
      try { await logout(); } catch { /* ignore */ }
    }
    goToLogin();
  };

  const onSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: pw });
      if (error) { notify(`Error: ${error.message}`); return; }
      setPasswordRecoveryActive(false);
      clearPasswordRecovery();
      storeAuthLoginNotice({ message: 'Password updated. You can now log in.', tone: 'success' });
      notify('Password updated. You can now log in.');
      if (onComplete) {
        await onComplete();
      } else {
        try { await forceLocalSignOut(supabase.auth); } catch { /* ignore */ }
      }
      goToLogin();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    // P0 Dec 24 2026: RootNavigator renders this screen directly (outside any <Stack.Screen>) while
    // passwordRecoveryMode is on. <WebPage> draws the account sidebar / role shells, which call useRoute() and
    // throw "Couldn't find a route object" there, so the reset link crashed into the ErrorBoundary.
    // Use standalone chrome with no sidebar and no route hooks; it renders the same inside or outside a screen.
    <View style={{ flex: 1, backgroundColor: C.bg2 }} testID="new-password-standalone">
      <WebToastHost />
      <View style={s.page}>
        <View style={s.card}>
          <WebBrandLogo height={40} />
          {hasRecoverySession === null ? (
            <View style={{ alignItems: 'center', paddingVertical: 40 }} testID="checking-reset-link">
              <ActivityIndicator size="large" color={C.primary} />
              <Text style={[s.sub, { marginTop: 12 }]}>Verifying your reset link…</Text>
            </View>
          ) : hasRecoverySession === false ? (
            <View style={{ alignItems: 'center', marginTop: 16 }} testID="invalid-reset-link">
              <View style={s.lockCircle}>
                <Feather name="alert-circle" size={28} color={C.primary} />
              </View>
              <Text style={s.title}>Reset link invalid or expired</Text>
              <Text style={s.sub}>Request a new password reset email to choose a new password.</Text>
              <Button label="Request a new reset link" full onPress={goToForgot} style={{ marginTop: 16 }} />
              <Button label="Back to login" variant="outline" full onPress={goToLogin} style={{ marginTop: 8 }} />
            </View>
          ) : (
          <>
          <View style={{ alignItems: 'center', marginTop: 16 }}>
            <View style={s.lockCircle}>
              <Feather name="lock" size={28} color={C.primary} />
            </View>
            <Text style={s.title}>Set a new password</Text>
            <Text style={s.sub}>Choose a strong password you haven't used before.</Text>
          </View>

          <Text style={s.label}>New password</Text>
          <View style={s.inputRow}>
            <TextInput
              value={pw}
              onChangeText={setPw}
              placeholder="••••••••"
              placeholderTextColor={C.ink4}
              style={s.input}
              secureTextEntry={!show}
              autoCapitalize="none"
            />
            <Pressable
              onPress={() => setShow((v) => !v)}
              style={s.eyeBtn}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={show ? 'Hide new password' : 'Show new password'}
            >
              <Feather name={show ? 'eye-off' : 'eye'} size={16} color={C.ink3} />
            </Pressable>
          </View>

          <View style={s.rulesBox}>
            {rules.map((r) => (
              <View key={r.key} style={s.ruleRow}>
                <Feather
                  name={r.ok ? 'check-circle' : 'circle'}
                  size={14}
                  color={r.ok ? C.success : C.ink4}
                />
                <Text style={[s.ruleText, r.ok && { color: C.ink2 }]}>{r.label}</Text>
              </View>
            ))}
          </View>

          <Text style={[s.label, { marginTop: 4 }]}>Confirm password</Text>
          <View style={s.inputRow}>
            <TextInput
              value={confirm}
              onChangeText={setConfirm}
              placeholder="••••••••"
              placeholderTextColor={C.ink4}
              style={s.input}
              secureTextEntry={!showConfirm}
              autoCapitalize="none"
              accessibilityLabel="Confirm password"
            />
            <Pressable
              onPress={() => setShowConfirm((v) => !v)}
              style={s.eyeBtn}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
            >
              <Feather name={showConfirm ? 'eye-off' : 'eye'} size={16} color={C.ink3} />
            </Pressable>
          </View>
          {confirm.length > 0 && !matches ? (
            <Text style={s.errorText}>Passwords don't match</Text>
          ) : null}

          <Button
            label={submitting ? 'Updating…' : 'Update password'}
            full
            disabled={!canSubmit}
            onPress={onSubmit}
            style={{ marginTop: 20 }}
          />
          <Pressable onPress={onBackToLogin}>
            <Text style={s.backLink}>← Back to login</Text>
          </Pressable>
          </>
          )}
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 420, backgroundColor: C.bg, padding: 32, borderRadius: 16, borderWidth: 1, borderColor: C.lineLight },
  lockCircle: { width: 56, height: 56, borderRadius: 28, backgroundColor: C.primaryLight, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  title: { fontSize: 22, fontWeight: '800', color: C.ink, textAlign: 'center' },
  sub: { fontSize: 13, color: C.ink3, textAlign: 'center', marginTop: 6, marginBottom: 8 },
  label: { fontSize: 12, fontWeight: '600', color: C.ink2, marginTop: 14, marginBottom: 6 },
  inputRow: { position: 'relative', justifyContent: 'center' },
  input: { height: 48, paddingHorizontal: 14, paddingRight: 42, borderRadius: 10, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.bg, fontSize: 14, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
  eyeBtn: { position: 'absolute', right: 12, padding: 4 },
  rulesBox: { marginTop: 10, gap: 6 },
  ruleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ruleText: { fontSize: 12, color: C.ink4, fontWeight: '500' },
  errorText: { fontSize: 12, color: C.error, marginTop: 6, fontWeight: '600' },
  backLink: { fontSize: 13, color: C.primary, fontWeight: '600', textAlign: 'center', marginTop: 16 },
});
