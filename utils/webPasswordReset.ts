import { Platform } from 'react-native';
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
 */

export const RESET_RATE_LIMIT_MESSAGE = 'Please wait a moment and try again.';

type ResetResult = { data: unknown; error: any };

export interface ResetAuthLike {
  resetPasswordForEmail: (email: string, options?: { redirectTo?: string }) => Promise<ResetResult>;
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

/** Record the verifier auth-js writes for this request (stored JSON-encoded). */
function watchVerifierWrites(): { latest: () => string | null; stop: () => void } {
  const store = webStorage();
  const key = verifierKey();
  let latest: string | null = null;
  if (!store || !key) return { latest: () => null, stop: () => {} };
  const original = store.setItem;
  try {
    store.setItem = function (k: string, v: string) {
      if (k === key) latest = String(v);
      return original.call(this, k, v);
    };
  } catch { /* cannot patch: fall back */ }
  return {
    latest: () => latest,
    stop: () => { try { store.setItem = original; } catch { /* ignore */ } },
  };
}

/** True when the server answered and may have stored this request's new flow state (429 or 5xx). */
function serverKeptNewFlowState(err: unknown): boolean {
  const status = Number((err as any)?.status ?? 0);
  return status === 429 || (status >= 500 && status <= 599);
}

let queue: Promise<unknown> = Promise.resolve();

/** resetPasswordForEmail for web that keeps the verifier the already-emailed link will need if the request fails. */
export function requestWebPasswordReset(
  auth: ResetAuthLike,
  email: string,
  options?: { redirectTo?: string },
): Promise<ResetResult> {
  const run = async (): Promise<ResetResult> => {
    const previous = readVerifier();
    const watch = watchVerifierWrites();
    let result: ResetResult;
    try {
      result = options ? await auth.resetPasswordForEmail(email, options) : await auth.resetPasswordForEmail(email);
    } catch (e) {
      watch.stop();
      // No response from the server: the earlier flow state is unchanged.
      restoreAfterFailure(previous, watch.latest(), false);
      throw e;
    }
    watch.stop();
    if (result && result.error) restoreAfterFailure(previous, watch.latest(), serverKeptNewFlowState(result.error));
    return result;
  };
  const next = queue.then(run, run);
  queue = next.catch(() => undefined);
  return next;
}

function restoreAfterFailure(previous: string | null, attempted: string | null, keepAttempted: boolean): void {
  if (keepAttempted && attempted !== null) writeVerifier(attempted);
  else writeVerifier(previous);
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
