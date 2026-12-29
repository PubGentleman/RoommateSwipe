import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { getAuthUser } from '../../../lib/authUser';
import { View, Text, ActivityIndicator, Platform, TextInput } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../../contexts/AuthContext';
import { useAdminRole } from '../../../hooks/useAdminRole';
import { supabase } from '../../../lib/supabase';
import { AdminError, AdminErrorCode, adminErrorMessage, canAdminWrite, classifyAdminError } from '../../../lib/adminErrors';
import type { AdminRole } from '../../../services/adminConsoleService';
import { AdminActionKey, AdminTabKey, canAccessTab, canMutate, normalizeAdminRole } from '../../../utils/adminPermissions';
import { A, Btn, Card, H3, Small, Sub } from './_shell';
import { AdminMfaEnrollScreen } from './AdminMfaScreens';
import { isAdminMfaTransitionHeld, onAdminMfaTransitionRelease } from '../../../utils/adminMfaUi';
import { resolveAdminMfaGate, verifiedTotpFactors, type AdminMfaGateState } from '../../../utils/adminMfaGate';

interface AdminCtx {
  role: AdminRole;
  canWrite: boolean;
  mfaEnrolled: boolean;
  email: string | null;
  displayName: string | null;
  canAccessTab: (tab: AdminTabKey) => boolean;
  canMutate: (action: AdminActionKey) => boolean;
  /** MFA gate state for this session (enroll / challenge / ready). */
  mfaState: AdminMfaGateState;
  /** Re-reads factors and assurance level after enroll or challenge. */
  refreshMfa: () => Promise<void>;
  /** Runs a write; if the server says the sign-in is too old, asks for the password once and retries. */
  write: <T>(fn: () => Promise<T>) => Promise<T>;
}
const Ctx = createContext<AdminCtx | null>(null);
export const useAdminCtx = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAdminCtx must be used inside <AdminGate>');
  return c;
};

/** Keeps admin pages out of search results and out of the browser history titles. */
function useNoIndex() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const prevTitle = document.title;
    document.title = 'Rhome admin';
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => { document.title = prevTitle; meta.remove(); };
  }, []);
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ flex: 1, minHeight: 480, alignItems: 'center', justifyContent: 'center', backgroundColor: A.bg2, padding: 24 }}>
      {children}
    </View>
  );
}

/** Generic 403 screen: reveals nothing about what lives here. */
function Denied({ signedIn }: { signedIn: boolean }) {
  const nav = useNavigation<any>();
  const goHome = () => { try { nav.navigate(signedIn ? 'WebExplore' : 'WebHome'); } catch { /* no-op */ } };
  const goLogin = () => { try { nav.navigate('Login'); } catch { /* no-op */ } };
  return (
    <Centered>
      <View testID="admin-denied" style={{ alignItems: 'center', gap: 12, maxWidth: 420 }}>
        <Text style={{ fontSize: 44, fontWeight: '800', color: A.ink }}>{signedIn ? '403' : 'Sign in'}</Text>
        <Text style={{ fontSize: 16, color: A.ink3, textAlign: 'center' }}>
          {signedIn ? 'You do not have access to this page.' : 'Please sign in to continue.'}
        </Text>
        {signedIn ? <Btn label="Back to Rhome" variant="outline" onPress={goHome} /> : <Btn label="Sign in" onPress={goLogin} />}
      </View>
    </Centered>
  );
}

function ReauthModal({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const { logout } = useAuth();
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async () => {
    setBusy(true); setErr(null);
    try {
      const { data } = await getAuthUser();
      const email = data.user?.email;
      if (!email) throw new Error('no email');
      const { error } = await supabase.auth.signInWithPassword({ email, password: pw });
      if (error) throw error;
      setPw('');
      onDone();
    } catch {
      setErr('That did not work. Check your password, or sign out and sign back in.');
    } finally { setBusy(false); }
  };
  return (
    <View style={{ position: 'absolute' as any, top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(15,23,42,0.55)', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
      <Card style={{ width: 400, maxWidth: '92%' as any, gap: 12 }}>
        <H3>Sign in again to continue</H3>
        <Sub>For safety, changes need a sign-in from the last 15 minutes.</Sub>
        <TextInput
          testID="admin-reauth-password"
          secureTextEntry
          value={pw}
          onChangeText={setPw}
          placeholder="Password"
          placeholderTextColor={A.ink4}
          autoComplete="current-password"
          onSubmitEditing={submit}
          style={{ borderWidth: 1, borderColor: A.line, borderRadius: 10, padding: 10, fontSize: 14, color: A.ink }}
        />
        {err ? <Text style={{ color: A.danger, fontSize: 13 }}>{err}</Text> : null}
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Btn label={busy ? 'Checking…' : 'Continue'} onPress={submit} disabled={busy || pw.length === 0} />
          <Btn label="Cancel" variant="outline" onPress={onCancel} />
          <Btn label="Sign out" variant="ghost" onPress={() => { try { logout(); } catch { /* no-op */ } }} />
        </View>
        <Small>Signed in with Google? Use Sign out, then sign back in.</Small>
      </Card>
    </View>
  );
}

/** Renders children only for a verified admin. Everyone else sees a generic 403 / sign-in screen and no data. */
export function AdminGate({ children }: { children: (ctx: AdminCtx) => React.ReactNode }) {
  useNoIndex();
  const { user } = useAuth();
  const { loading, whoami } = useAdminRole();
  const [reauth, setReauth] = useState(false);
  const [mfaState, setMfaState] = useState<AdminMfaGateState | 'loading'>('loading');
  // Keeps the MFA screen mounted while it shows the brief "Verified" state.
  const deferredMfa = useRef<AdminMfaGateState | null>(null);

  useEffect(() => onAdminMfaTransitionRelease(() => {
    if (deferredMfa.current) {
      setMfaState(deferredMfa.current);
      deferredMfa.current = null;
    }
  }), []);

  const applyMfaState = (next: AdminMfaGateState) => {
    if (isAdminMfaTransitionHeld()) deferredMfa.current = next;
    else {
      deferredMfa.current = null;
      setMfaState(next);
    }
  };

  const refreshMfa = useCallback(async () => {
    try {
      const [{ data: factors }, { data: aal }] = await Promise.all([
        supabase.auth.mfa.listFactors(),
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
      ]);
      applyMfaState(resolveAdminMfaGate({
        verifiedTotpCount: verifiedTotpFactors(factors as any).length,
        currentLevel: aal?.currentLevel ?? null,
      }));
    } catch {
      applyMfaState('enroll');
    }
  }, []);

  useEffect(() => {
    if (!user?.id) { setMfaState('loading'); return; }
    void refreshMfa();
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'MFA_CHALLENGE_VERIFIED' || event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') void refreshMfa();
    });
    return () => { sub?.subscription?.unsubscribe(); };
  }, [user?.id, refreshMfa]);
  const waiter = useRef<{ resolve: () => void; reject: (e: Error) => void } | null>(null);

  const askReauth = useCallback(() => new Promise<void>((resolve, reject) => {
    waiter.current = { resolve, reject };
    setReauth(true);
  }), []);

  const write = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (e) {
      if (classifyAdminError(e) !== 'reauth_required') throw e;
      await askReauth();
      return await fn();
    }
  }, [askReauth]);

  if (Platform.OS !== 'web') return <Denied signedIn={!!user} />;
  if (!user) return <Denied signedIn={false} />;
  if (loading) return <Centered><ActivityIndicator size="large" color={A.primary} /></Centered>;
  if (!whoami?.role) return <Denied signedIn />;
  if (mfaState === 'loading') return <Centered><ActivityIndicator size="large" color={A.primary} /></Centered>;
  if (mfaState === 'enroll') return <AdminMfaEnrollScreen onEnrolled={() => { void refreshMfa(); }} />;

  const normalizedRole = normalizeAdminRole(whoami.role);
  if (!normalizedRole) return <Denied signedIn />;

  const mfaEnrolled = !!whoami.mfa_enrolled;
  const ctx: AdminCtx = {
    role: normalizedRole,
    canWrite: canAdminWrite(normalizedRole),
    mfaEnrolled,
    email: whoami.email ?? null,
    displayName: whoami.display_name ?? null,
    canAccessTab: (tab) => canAccessTab(normalizedRole, tab),
    canMutate: (action) => canMutate(normalizedRole, action),
    write,
    mfaState,
    refreshMfa,
  };
  return (
    <Ctx.Provider value={ctx}>
      <View style={{ flex: 1 }}>
        {!mfaEnrolled && mfaState !== 'ready' && mfaState !== 'challenge' ? (
          <View testID="admin-mfa-warning" style={{ backgroundColor: A.warningLight, borderBottomWidth: 1, borderBottomColor: A.warning, paddingHorizontal: 20, paddingVertical: 10 }}>
            <Text style={{ color: '#9C5500', fontSize: 13, fontWeight: '700', textAlign: 'center' }}>
              Two-factor authentication (MFA) is not enrolled on this staff account. Enroll MFA before using live feature switches, pricing, or team role changes.
            </Text>
          </View>
        ) : null}
        {children(ctx)}
        {reauth ? (
          <ReauthModal
            onDone={() => { setReauth(false); waiter.current?.resolve(); waiter.current = null; }}
            onCancel={() => { setReauth(false); waiter.current?.reject(new AdminError('reauth_required')); waiter.current = null; }}
          />
        ) : null}
      </View>
    </Ctx.Provider>
  );
}

/** Wraps any web screen so only admins can open it (used for /diagnostic). */
export function withAdminGuard<P extends object>(Screen: React.ComponentType<P>): React.ComponentType<P> {
  const Guarded = (props: P) => (
    <AdminGate>{() => <Screen {...props} />}</AdminGate>
  );
  Guarded.displayName = `AdminGuarded(${Screen.displayName || Screen.name || 'Screen'})`;
  return Guarded;
}

export function describeError(e: unknown): string {
  const code: AdminErrorCode = e instanceof AdminError ? e.code : classifyAdminError(e);
  return adminErrorMessage(code);
}
