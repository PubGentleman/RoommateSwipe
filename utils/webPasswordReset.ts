import { Platform } from 'react-native';
import { AuthApiError, AuthRetryableFetchError, AuthUnknownError } from '@supabase/auth-js';
import { supabaseAuthStorageKey } from './authSignOut';

/**
 * Web password-reset request that keeps the reset link already emailed working when a later request fails
 * (Dec 30 2026).
 *
 * @supabase/auth-js@2.99.0 resetPasswordForEmail() (PKCE) writes a NEW verifier to
 * "<storageKey>-code-verifier" BEFORE it calls POST /recover, and when that call fails (for example a 429
 * rate limit on Resend) its catch block removes "<storageKey>-code-verifier".
 *
 * What the emailed link needs depends on whether the server saw the failed request:
 * - Supabase Auth (internal/api/recover.go) stores the new PKCE flow state BEFORE it checks the per-user
 *   frequency limit, and /verify issues the auth code from the user's LATEST recovery flow state
 *   (FindFlowStateByUserID ... Last). So after a 429 (or a 5xx after that point) the link already emailed
 *   is exchanged against the NEW challenge, and the browser must keep the NEW verifier.
 * - If the request never got an answer (network failure), the server kept the earlier flow state, so the
 *   earlier verifier must be put back.
 * - A 4xx other than 429 (validation) is rejected before a flow state is stored, so the earlier verifier
 *   is put back.
 * A successful request keeps the new verifier, which matches the new email.
 * PKCE is not weakened: the exchange still needs the verifier stored in this browser, and raw tokens are not accepted.
 *
 * Rework (Dec 30 2026, after Elon's browser test): the first version watched auth-js's verifier write by
 * replacing localStorage.setItem on the instance. Firefox does not route writes through an own "setItem"
 * property, so the new verifier was never seen there, and every engine was left with an extra property or
 * entry. Now the web request is made here, the same way requestNativePasswordReset does it: this module
 * creates the PKCE verifier, writes it itself in exactly the format auth-js writes and reads
 * (JSON.stringify("<verifier>/PASSWORD_RECOVERY") under "<storageKey>-code-verifier"), sends the matching
 * s256 challenge to POST /auth/v1/recover, and then knows which verifier this attempt wrote without
 * touching localStorage's methods. The storage key and format are unchanged, so existing sessions and
 * links already emailed keep working.
 */

export const RESET_RATE_LIMIT_MESSAGE = 'Please wait a moment and try again.';

type ResetResult = { data: unknown; error: any };

export interface ResetAuthLike {
  resetPasswordForEmail: (email: string, options?: { redirectTo?: string }) => Promise<ResetResult>;
}

interface ResetOptions {
  redirectTo?: string;
  captchaToken?: string;
}

function verifierKey(): string | null {
  const base = supabaseAuthStorageKey(process.env.EXPO_PUBLIC_SUPABASE_URL);
  return base ? base + '-code-verifier' : null;
}

function webStorage(): Storage | null {
  if (Platform.OS !== 'web') return null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch { /* storage blocked */ }
  return null;
}

function readVerifier(): string | null {
  const store = webStorage();
  const key = verifierKey();
  if (!store || !key) return null;
  try { return store.getItem(key); } catch { return null; }
}

function writeVerifier(value: string | null): void {
  const store = webStorage();
  const key = verifierKey();
  if (!store || !key) return;
  try {
    if (value === null) store.removeItem(key);
    else store.setItem(key, value);
  } catch { /* storage blocked */ }
}

// --- PKCE, identical to @supabase/auth-js 2.99.0 lib/helpers.js -------------------------------------

function dec2hex(dec: number): string {
  return ('0' + dec.toString(16)).substr(-2);
}

function generatePKCEVerifier(): string {
  const verifierLength = 56;
  const array = new Uint32Array(verifierLength);
  if (typeof crypto === 'undefined' || typeof crypto.getRandomValues !== 'function') {
    const charSet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
    let verifier = '';
    for (let i = 0; i < verifierLength; i++) verifier += charSet.charAt(Math.floor(Math.random() * charSet.length));
    return verifier;
  }
  crypto.getRandomValues(array);
  return Array.from(array, dec2hex).join('');
}

async function generatePKCEChallenge(verifier: string): Promise<string> {
  const hasCryptoSupport = typeof crypto !== 'undefined' &&
    typeof crypto.subtle !== 'undefined' &&
    typeof TextEncoder !== 'undefined';
  if (!hasCryptoSupport) return verifier;
  const hashed = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const binary = Array.from(new Uint8Array(hashed)).map((c) => String.fromCharCode(c)).join('');
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// --- /recover request and error mapping, mirroring auth-js 2.99.0 -----------------------------------

function errorMessage(err: any): string {
  try {
    return err?.msg || err?.message || err?.error_description || err?.error || JSON.stringify(err);
  } catch {
    return String(err);
  }
}

const RETRYABLE_STATUS = [502, 503, 504];

async function errorFromResponse(res: Response): Promise<any> {
  if (RETRYABLE_STATUS.includes(res.status)) return new AuthRetryableFetchError(res.statusText || String(res.status), res.status);
  let data: any;
  try {
    data = await res.json();
  } catch (e) {
    return new AuthUnknownError(errorMessage(e), e);
  }
  let code: string | undefined;
  const version = res.headers?.get?.('x-supabase-api-version');
  const versionTime = version && /^2[0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|1[0-9]|2[0-9]|3[0-1])$/.test(version)
    ? Date.parse(version.substring(0, 10) + 'T00:00:00.0Z') : NaN;
  if (!Number.isNaN(versionTime) && versionTime >= Date.parse('2024-01-01T00:00:00.0Z') && data && typeof data === 'object' && typeof data.code === 'string') {
    code = data.code;
  } else if (data && typeof data === 'object' && typeof data.error_code === 'string') {
    code = data.error_code;
  }
  return new AuthApiError(errorMessage(data), res.status || 500, code);
}

/** Sends POST /auth/v1/recover the way supabase-js does. Returns the parsed body; throws an auth error otherwise. */
async function postRecover(email: string, challenge: string, method: string, options?: ResetOptions): Promise<unknown> {
  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) throw new Error('Missing Supabase environment variables.');
  let url = supabaseUrl.replace(/\/+$/, '') + '/auth/v1/recover';
  if (options?.redirectTo) url += '?' + new URLSearchParams({ redirect_to: options.redirectTo }).toString();
  const headers: Record<string, string> = {
    'X-Supabase-Api-Version': '2024-01-01',
    Authorization: 'Bearer ' + anonKey,
    apikey: anonKey,
    'Content-Type': 'application/json;charset=UTF-8',
  };
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        email,
        code_challenge: challenge,
        code_challenge_method: method,
        gotrue_meta_security: { captcha_token: options?.captchaToken },
      }),
    });
  } catch (e) {
    throw new AuthRetryableFetchError(errorMessage(e), 0);
  }
  if (!res.ok) throw await errorFromResponse(res);
  try {
    return await res.json();
  } catch (e) {
    throw new AuthUnknownError(errorMessage(e), e);
  }
}

/** True when the server answered and may have stored this request's new flow state (429 or 5xx). */
function serverKeptNewFlowState(err: unknown): boolean {
  const status = Number((err as any)?.status ?? 0);
  return status === 429 || (status >= 500 && status <= 599);
}

function restoreAfterFailure(previous: string | null, attempted: string | null, keepAttempted: boolean): void {
  if (keepAttempted && attempted !== null) writeVerifier(attempted);
  else writeVerifier(previous);
}

let queue: Promise<unknown> = Promise.resolve();

async function ownRequest(email: string, options?: ResetOptions): Promise<ResetResult> {
  const previous = readVerifier();
  const verifier = generatePKCEVerifier();
  const challenge = await generatePKCEChallenge(verifier);
  const method = verifier === challenge ? 'plain' : 's256';
  // Same stored format as auth-js getCodeChallengeAndMethod(..., isPasswordRecovery = true).
  const attempted = JSON.stringify(verifier + '/PASSWORD_RECOVERY');
  // Store before sending so a fast tap on the email link always finds the verifier.
  writeVerifier(attempted);
  let data: unknown;
  try {
    data = await postRecover(email, challenge, method, options);
  } catch (error) {
    restoreAfterFailure(previous, attempted, serverKeptNewFlowState(error));
    if (error && typeof error === 'object' && '__isAuthError' in (error as object)) return { data: null, error };
    throw error;
  }
  return { data: Object.assign({}, data as object), error: null };
}

/** resetPasswordForEmail for web that keeps the verifier the already-emailed link will need if the request fails. */
export function requestWebPasswordReset(
  auth: ResetAuthLike,
  email: string,
  options?: ResetOptions,
): Promise<ResetResult> {
  if (Platform.OS !== 'web' || !verifierKey()) {
    return options ? auth.resetPasswordForEmail(email, options) : auth.resetPasswordForEmail(email);
  }
  const run = () => ownRequest(email, options);
  const next = queue.then(run, run);
  queue = next.catch(() => undefined);
  return next;
}

/** True for Supabase auth rate-limit errors (HTTP 429 or an over_*_rate_limit code). */
export function isAuthRateLimitError(err: unknown): boolean {
  const e = err as { status?: unknown; code?: unknown; message?: unknown } | null;
  if (!e || typeof e !== 'object') return false;
  if (Number(e.status) === 429) return true;
  const code = typeof e.code === 'string' ? e.code : '';
  if (/rate_limit/i.test(code)) return true;
  const msg = typeof e.message === 'string' ? e.message : '';
  return /rate limit|only request this after|too many requests|security purposes/i.test(msg);
}
