import { WAVE2_D3 } from '../theme/wave2D3';
/**
 * The single account-email flow (phone Profile "Email Verification" row and web Settings "Email" row).
 * Shows the signed-in email and its status, resends verification with feedback and a cooldown, and changes the
 * address with supabase.auth.updateUser({ email }) (the change applies after the new inbox confirms it).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { getAuthUser } from '../lib/authUser';
import { Modal, View, Text, TextInput, Pressable, ActivityIndicator, KeyboardAvoidingView, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';
import { EMAIL_COPY, changeEmailError, cooldownLeft, isAppleManaged, normalizeEmail } from '../utils/emailSettings';

export interface EmailSheetColors { bg: string; card: string; ink: string; muted: string; line: string; accent: string; good: string; bad: string }

export default function EmailSettingsSheet({ visible, onClose, fallbackEmail, colors: c }: {
  visible: boolean; onClose: () => void; fallbackEmail?: string | null; colors: EmailSheetColors;
}) {
  const [email, setEmail] = useState<string>(fallbackEmail || '');
  const [verified, setVerified] = useState(false);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [apple, setApple] = useState(false);
  const [loading, setLoading] = useState(true);
  const [lastSent, setLastSent] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState<'resend' | 'change' | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [next, setNext] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await getAuthUser();
      const u: any = data?.user;
      if (u) {
        setEmail(u.email || fallbackEmail || '');
        setVerified(!!u.email_confirmed_at);
        setPendingEmail(u.new_email || null);
        setApple(isAppleManaged(u));
      }
    } catch { /* keep fallback */ }
    setLoading(false);
  }, [fallbackEmail]);
  useEffect(() => { if (visible) { setMsg(null); setNext(''); load(); } }, [visible, load]);

  const left = cooldownLeft(lastSent, now);
  useEffect(() => {
    if (!left) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [left > 0]);

  const resend = async () => {
    if (left > 0 || !email) return;
    setBusy('resend'); setMsg(null);
    try {
      const { error } = await supabase.auth.resend({ type: 'signup', email });
      if (error) throw error;
      setLastSent(Date.now()); setNow(Date.now());
      setMsg({ ok: true, text: EMAIL_COPY.resent(email) });
    } catch (e: any) {
      setMsg({ ok: false, text: e?.message || 'Could not send the verification email. Try again in a minute.' });
    }
    setBusy(null);
  };

  const change = async () => {
    const err = changeEmailError(next, email);
    if (err) { setMsg({ ok: false, text: err }); return; }
    setBusy('change'); setMsg(null);
    try {
      const { error } = await supabase.auth.updateUser({ email: normalizeEmail(next) });
      if (error) throw error;
      setPendingEmail(normalizeEmail(next)); setNext('');
      setMsg({ ok: true, text: EMAIL_COPY.changeSent });
    } catch (e: any) {
      setMsg({ ok: false, text: e?.message || 'Could not change your email.' });
    }
    setBusy(null);
  };

  const btn = (disabled: boolean) => ({ backgroundColor: disabled ? WAVE2_D3.surface2 : WAVE2_D3.coral, borderRadius: 12, minHeight: 44, paddingVertical: 11, alignItems: 'center' as const, justifyContent: 'center' as const });
  const btnInk = (disabled: boolean) => (disabled ? '#65676B' : '#111111');
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: Platform.OS === 'web' ? 'center' : 'flex-end', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.5)' }}>
        <View testID="email-sheet" style={{ width: '100%', maxWidth: 480, backgroundColor: c.bg, borderRadius: 18, padding: 20, gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ color: c.ink, fontSize: 18, fontWeight: '800' }}>Email</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8}><Feather name="x" size={20} color={c.muted} /></Pressable>
          </View>
          {loading ? <ActivityIndicator color={c.accent} /> : (
            <>
              <View style={{ backgroundColor: c.card, borderRadius: 12, borderWidth: 1, borderColor: c.line, padding: 14, gap: 6 }}>
                <Text style={{ color: c.muted, fontSize: 14 }}>Signed in as</Text>
                <Text testID="email-current" style={{ color: c.ink, fontSize: 16, fontWeight: '700' }} selectable>{email || 'No email on this account'}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Feather name={verified ? 'check-circle' : 'alert-circle'} size={14} color={verified ? c.good : c.bad} />
                  <Text style={{ color: verified ? c.good : c.bad, fontSize: 14 }}>{verified ? EMAIL_COPY.verified(email) : EMAIL_COPY.notVerified}</Text>
                </View>
                {pendingEmail ? <Text style={{ color: c.muted, fontSize: 14 }}>{EMAIL_COPY.pending(pendingEmail)}</Text> : null}
              </View>

              {!verified && email ? (
                <Pressable testID="email-resend" onPress={resend} disabled={left > 0 || busy !== null} accessibilityRole="button" style={btn(left > 0 || busy !== null)}>
                  {busy === 'resend' ? <ActivityIndicator color={btnInk(true)} /> : <Text style={{ color: btnInk(left > 0 || busy !== null), fontWeight: '700', fontSize: 15 }}>{left > 0 ? EMAIL_COPY.cooldown(left) : 'Resend verification'}</Text>}
                </Pressable>
              ) : null}

              {apple ? (
                <View testID="email-apple" style={{ flexDirection: 'row', gap: 8 }}>
                  <Feather name="info" size={14} color={c.muted} />
                  <Text style={{ color: c.muted, fontSize: 14, flex: 1 }}>{EMAIL_COPY.apple}</Text>
                </View>
              ) : (
                <View style={{ gap: 8 }}>
                  <Text style={{ color: c.ink, fontWeight: '700' }}>Change email</Text>
                  <TextInput testID="email-new" value={next} onChangeText={setNext} placeholder="New email address" placeholderTextColor={c.muted}
                    autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="emailAddress" onSubmitEditing={change}
                    style={{ borderWidth: 1, borderColor: c.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: c.ink, backgroundColor: c.card, fontSize: 16, minHeight: 44 }} />
                  <Pressable testID="email-change" onPress={change} disabled={busy !== null || !next.trim()} accessibilityRole="button" style={btn(busy !== null || !next.trim())}>
                    {busy === 'change' ? <ActivityIndicator color={btnInk(true)} /> : <Text style={{ color: btnInk(busy !== null || !next.trim()), fontWeight: '700', fontSize: 15 }}>Change email</Text>}
                  </Pressable>
                </View>
              )}
              {msg ? <Text testID="email-msg" accessibilityLiveRegion="polite" style={{ color: msg.ok ? c.good : c.bad, fontSize: 14 }}>{msg.text}</Text> : null}
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
