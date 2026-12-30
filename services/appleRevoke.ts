// CTO-69: revoke Sign in with Apple tokens before the account is deleted (App Store guideline 5.1.1(v)).
// iOS only: re-runs Sign in with Apple to get a fresh one-time authorizationCode, then calls apple-revoke-token.
// Never throws and never blocks deletion: a cancelled Apple sheet, a non-Apple account, web/Android, or a function that is
// not deployed / not configured (503 not_configured) all just return.
import { Platform } from 'react-native';
import { supabase } from '../lib/supabase';

export async function revokeAppleTokenBeforeDelete(): Promise<'revoked' | 'skipped' | 'failed'> {
  try {
    const { data } = await supabase.auth.getUser();
    const u = data?.user;
    const isApple = !!u && ((u.identities || []).some((i) => i.provider === 'apple') || (u.app_metadata as any)?.provider === 'apple');
    if (!isApple || Platform.OS !== 'ios') return 'skipped';
    const AppleAuthentication = await import('expo-apple-authentication');
    if (!(await AppleAuthentication.isAvailableAsync())) return 'skipped';
    const cred = await AppleAuthentication.signInAsync({ requestedScopes: [] });
    if (!cred?.authorizationCode) return 'skipped';
    const { data: res, error } = await supabase.functions.invoke('apple-revoke-token', { body: { authorizationCode: cred.authorizationCode } });
    if (error) return 'failed';
    return (res as any)?.revoked ? 'revoked' : 'skipped';
  } catch {
    return 'skipped';
  }
}
