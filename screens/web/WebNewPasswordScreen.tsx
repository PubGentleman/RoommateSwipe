import React, { useMemo, useState } from 'react';
import { View, Text, TextInput, StyleSheet, Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '../../components/VectorIcons';
import { C, Button, WebPage } from './_shell';
import { notify } from './_actions';
import { supabase } from '../../lib/supabase';
import { WebBrandLogo } from '../../components/WebBrandLogo';

type Rule = { key: string; label: string; ok: boolean };

export default function WebNewPasswordScreen() {
  const navigation = useNavigation<any>();
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [hasRecoverySession, setHasRecoverySession] = useState<boolean | null>(() => {
    if (typeof window === 'undefined') return true;
    const h = window.location.hash || '';
    const q = window.location.search || '';
    return /type=recovery|access_token=|code=|token_hash=/i.test(h + q) ? true : null;
  });

  React.useEffect(() => {
    if (hasRecoverySession === true) return;
    let live = true;
    supabase.auth.getSession().then(({ data }) => {
      if (live) setHasRecoverySession(!!data?.session);
    }).catch(() => {
      if (live) setHasRecoverySession(false);
    });
    return () => { live = false; };
  }, [hasRecoverySession]);

  const rules: Rule[] = useMemo(() => ([
    { key: 'len', label: 'At least 8 characters', ok: pw.length >= 8 },
    { key: 'upper', label: 'One uppercase letter', ok: /[A-Z]/.test(pw) },
    { key: 'num', label: 'One number', ok: /\d/.test(pw) },
    { key: 'sym', label: 'One symbol (!@#$…)', ok: /[^A-Za-z0-9]/.test(pw) },
  ]), [pw]);

  const allOk = rules.every((r) => r.ok);
  const matches = pw.length > 0 && pw === confirm;
  const canSubmit = allOk && matches && !submitting;

  const onSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setSubmitting(false);
    if (error) { notify(`Error: ${error.message}`); return; }
    notify('Password updated. You can now log in.');
    try { navigation.navigate('Login'); } catch { /* no-op */ }
  };

  return (
    <WebPage>
      <View style={s.page}>
        <View style={s.card}>
          <WebBrandLogo height={40} />
          {hasRecoverySession === false ? (
            <View style={{ alignItems: 'center', marginTop: 16 }} testID="invalid-reset-link">
              <View style={s.lockCircle}>
                <Feather name="alert-circle" size={28} color={C.primary} />
              </View>
              <Text style={s.title}>Reset link invalid or expired</Text>
              <Text style={s.sub}>Request a new password reset email to choose a new password.</Text>
              <Button label="Request a new reset link" full onPress={() => { try { navigation.navigate('WebForgotPassword' as any); } catch { /* no-op */ } }} style={{ marginTop: 16 }} />
              <Button label="Back to login" variant="outline" full onPress={() => { try { navigation.navigate('Login' as any); } catch { /* no-op */ } }} style={{ marginTop: 8 }} />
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
          <Pressable onPress={() => { try { navigation.navigate('Login'); } catch { /* no-op */ } }}>
            <Text style={s.backLink}>← Back to login</Text>
          </Pressable>
          </>
          )}
        </View>
      </View>
    </WebPage>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 440, backgroundColor: C.bg, padding: 32, borderRadius: 16, borderWidth: 1, borderColor: C.lineLight },
  logo: { fontSize: 28, fontWeight: '900', color: C.ink, letterSpacing: -0.5 },
  lockCircle: {
    width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center',
    backgroundColor: C.primaryLight, marginBottom: 12,
  },
  title: { fontSize: 22, fontWeight: '800', color: C.ink, marginTop: 4 },
  sub: { fontSize: 14, color: C.ink3, marginTop: 6, textAlign: 'center' },
  label: { fontSize: 12, fontWeight: '700', color: C.ink2, marginTop: 20, marginBottom: 6, letterSpacing: 0.3 },
  inputRow: { position: 'relative' as any },
  input: {
    height: 48, paddingHorizontal: 14, paddingRight: 44, borderRadius: 10, borderWidth: 1.5,
    borderColor: C.line, backgroundColor: C.bg, fontSize: 14, color: C.ink,
    ...(({ outlineStyle: 'none' } as any)),
  },
  eyeBtn: { position: 'absolute' as any, right: 12, top: 14, width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  rulesBox: { marginTop: 12, padding: 12, backgroundColor: C.bg2, borderRadius: 10, gap: 6 },
  ruleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ruleText: { fontSize: 13, color: C.ink3 },
  errorText: { fontSize: 12, color: C.error, marginTop: 6, fontWeight: '600' },
  backLink: { fontSize: 13, color: C.primary, fontWeight: '600', textAlign: 'center', marginTop: 16 },
});
