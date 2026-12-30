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

export const WEB_GOOGLE_TIMEOUT_MESSAGE = 'Google sign-in took too long. Please try again.';

// auth-js copies only the error message, so record our own timeouts here.
let webIdTokenTimedOut = false;
export function takeWebIdTokenTimeout(): boolean {
  const timedOut = webIdTokenTimedOut;
  webIdTokenTimedOut = false;
  return timedOut;
}

function isWebIdTokenRequest(input: RequestInfo | URL): boolean {
  try {
    const raw = typeof Request !== 'undefined' && input instanceof Request ? input.url : input.toString();
    const endpoint = new URL('auth/v1/token', supabaseUrl!.trim().replace(/\/*$/, '/'));
    const base = typeof window !== 'undefined' && window.location?.href ? window.location.href : endpoint.href;
    const url = new URL(raw, base);
    const grants = url.searchParams.getAll('grant_type');
    return url.origin === endpoint.origin && url.pathname === endpoint.pathname && grants.length === 1 && grants[0] === 'id_token';
  } catch {
    return false;
  }
}

function webSupabaseFetch(...args: [input: RequestInfo | URL, init?: RequestInit]): Promise<Response> {
  const [input, init] = args;
  if (!isWebIdTokenRequest(input)) return fetch(...args);

  webIdTokenTimedOut = false;
  return new Promise<Response>((resolve, reject) => {
    const controller = new AbortController();
    const caller = init?.signal !== undefined
      ? init.signal
      : typeof Request !== 'undefined' && input instanceof Request ? input.signal : null;
    let finished = false;
    const cleanup = () => {
      finished = true;
      clearTimeout(timer);
      caller?.removeEventListener('abort', onCallerAbort);
    };
    const fail = (error: unknown) => {
      if (finished) return;
      cleanup();
      reject(error);
    };
    const onCallerAbort = () => {
      if (finished) return;
      fail(caller?.reason ?? new DOMException('The operation was aborted.', 'AbortError'));
      controller.abort();
    };
    const timer = setTimeout(() => {
      if (finished) return;
      webIdTokenTimedOut = true;
      const error = new Error(WEB_GOOGLE_TIMEOUT_MESSAGE);
      error.name = 'TimeoutError';
      fail(error);
      controller.abort();
    }, 15000);

    if (caller?.aborted) {
      onCallerAbort();
      return;
    }
    caller?.addEventListener('abort', onCallerAbort, { once: true });
    (async () => {
      const response = await fetch(input, { ...init, signal: controller.signal });
      const body = await response.arrayBuffer();
      if (finished) return;
      const nullBody = response.status === 204 || response.status === 205 || response.status === 304;
      const buffered = new Response(nullBody ? null : body, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });
      cleanup();
      resolve(buffered);
    })().catch(fail);
  });
}

const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  // Tags every request with the app version so API logs can be split by build (rollout of the last-name revoke, plan-last-name-privacy.md).
  global: {
    headers: { 'X-Client-Info': buildClientInfo(Platform.OS, currentAppVersion()) },
    ...(isWeb ? { fetch: webSupabaseFetch } : {}),
  },
  auth: {
    storage: isWeb ? undefined : AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: isWeb,
    flowType: isWeb ? 'pkce' : 'implicit',
  },
});

export { supabase };
