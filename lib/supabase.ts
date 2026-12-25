import 'react-native-url-polyfill/auto';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { buildClientInfo } from '../utils/appVersion';
import { currentAppVersion } from '../utils/appVersionRuntime';
import { supabaseAuthStorageKey } from '../utils/authSignOut';
import { detectInitialPasswordRecovery } from '../utils/authCallbackUrl';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables. Check your .env file.');
}

export const isSupabaseConfigured = true;

const isWeb = Platform.OS === 'web';

// Snapshot PKCE recovery intent synchronously BEFORE createClient() consumes "<storageKey>-code-verifier".
// @supabase/auth-js@2.99.0's _getSessionFromURL() discards redirectType on PKCE exchange, so PASSWORD_RECOVERY never fires.
let initialPasswordRecoveryDetected = false;
if (isWeb && typeof window !== 'undefined') {
  try {
    const authBase = supabaseAuthStorageKey(supabaseUrl);
    const rawVerifier = authBase ? window.localStorage?.getItem(`${authBase}-code-verifier`) : null;
    initialPasswordRecoveryDetected = detectInitialPasswordRecovery(window.location, rawVerifier);
  } catch {
    initialPasswordRecoveryDetected = false;
  }
}

export function peekInitialPasswordRecovery(): boolean {
  return initialPasswordRecoveryDetected;
}

export function consumeInitialPasswordRecovery(): boolean {
  const val = initialPasswordRecoveryDetected;
  initialPasswordRecoveryDetected = false;
  return val;
}

const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  // Tags every request with the app version so API logs can be split by build (rollout of the last-name revoke, plan-last-name-privacy.md).
  global: { headers: { 'X-Client-Info': buildClientInfo(Platform.OS, currentAppVersion()) } },
  auth: {
    storage: isWeb ? undefined : AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: isWeb,
    flowType: isWeb ? 'pkce' : 'implicit',
  },
});

export { supabase };
