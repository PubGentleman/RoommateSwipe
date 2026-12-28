/**
 * Google Sign-In callback on the Rhome domain (free flow, no Supabase custom domain).
 *
 * Google posts back here (response_mode=form_post, response_type=id_token) with
 * id_token + state, or error + error_description.
 *
 *   state "n.<random>"  -> native app (iOS / Android): 303 See Other to the FIXED
 *                          deep link rhome://auth/google/callback with the params.
 *                          The redirect target is never derived from state.
 *   state "w.<random>"  -> web (desktop + mobile browsers): a tiny HTML page that
 *                          checks state against sessionStorage, stashes
 *                          { id_token, state } (or the error) in sessionStorage and
 *                          returns to the saved in-app path. The SPA then calls
 *                          supabase.auth.signInWithIdToken() with its own client
 *                          (services/socialAuthService.ts), so no Supabase key or
 *                          storage format lives in this file.
 *
 * Nothing from the request is logged. The id_token is never written to a URL on web.
 */

const NATIVE_CALLBACK = 'rhome://auth/google/callback';
const STATE_KEY = 'rhome_google_oauth_state';
const NONCE_KEY = 'rhome_google_oauth_nonce';
const RETURN_KEY = 'rhome_google_oauth_return';
const PENDING_KEY = 'rhome_google_oauth_pending';
const MAX_BODY_BYTES = 16 * 1024;
const MAX_TOKEN_CHARS = 8192;
const STATE_RE = /^[wn]\.[A-Za-z0-9_-]{16,128}$/;

const BASE_HEADERS = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

function redirect(location, status = 303) {
  return new Response(null, { status, headers: { ...BASE_HEADERS, Location: location } });
}

function clip(value, max) {
  if (typeof value !== 'string') return '';
  return value.slice(0, max);
}

/** JSON for an inline <script>: escape <, >, &, U+2028 and U+2029 so no value can close the tag or break the string. */
export function safeJsonForScript(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function nativeRedirect(params) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  const qs = q.toString();
  return redirect(NATIVE_CALLBACK + (qs ? '?' + qs : ''));
}

function webPage(payload) {
  const data = safeJsonForScript(payload);
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<title>Signing you in to Rhome…</title>
<style>body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;color:#1f2937;background:#fff}p{font-size:16px}</style>
</head>
<body>
<p>Signing you in to Rhome… <a href="/login">Continue to sign in</a></p>
<script>
(function () {
  var P = ${data};
  var STATE_KEY = ${JSON.stringify(STATE_KEY)};
  var NONCE_KEY = ${JSON.stringify(NONCE_KEY)};
  var RETURN_KEY = ${JSON.stringify(RETURN_KEY)};
  var PENDING_KEY = ${JSON.stringify(PENDING_KEY)};
  function go(path) { window.location.replace(path); }
  function safePath(p) {
    if (typeof p !== 'string' || p.charAt(0) !== '/' || p.charAt(1) === '/' || p.charCodeAt(1) === 92) return '/';
    for (var i = 0; i < p.length; i++) { var c = p.charCodeAt(i); if (c < 32 || c === 92) return '/'; }
    if (p.indexOf('/auth/google/callback') === 0) return '/';
    return p;
  }
  try {
    var ss = window.sessionStorage;
    var expected = ss.getItem(STATE_KEY);
    var rawNonce = ss.getItem(NONCE_KEY);
    var returnPath = safePath(ss.getItem(RETURN_KEY) || '/');
    if (!expected || !rawNonce || !P.state || P.state !== expected) {
      ss.removeItem(STATE_KEY); ss.removeItem(NONCE_KEY); ss.removeItem(RETURN_KEY); ss.removeItem(PENDING_KEY);
      go('/login?error=google_session_expired');
      return;
    }
    if (P.error || !P.id_token) {
      ss.removeItem(PENDING_KEY);
      ss.setItem(PENDING_KEY, JSON.stringify({ state: P.state, error: P.error || 'invalid_response', error_description: P.error_description || '' }));
      go('/login');
      return;
    }
    ss.setItem(PENDING_KEY, JSON.stringify({ state: P.state, id_token: P.id_token }));
    go(returnPath);
  } catch (e) {
    go('/login?error=google_session_expired');
  }
})();
</script>
<noscript><p>Please enable JavaScript to finish signing in, then <a href="/login">return to sign in</a>.</p></noscript>
</body>
</html>
`;
  return new Response(html, {
    status: 200,
    headers: { ...BASE_HEADERS, 'Content-Type': 'text/html; charset=utf-8' },
  });
}

async function readParams(request) {
  const type = (request.headers.get('content-type') || '').toLowerCase();
  if (!type.includes('application/x-www-form-urlencoded') && !type.includes('multipart/form-data')) return null;
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return null;
  if (type.includes('multipart/form-data')) {
    try {
      const form = await new Response(text, { headers: { 'content-type': type } }).formData();
      const out = {};
      for (const k of ['id_token', 'state', 'error', 'error_description']) {
        const v = form.get(k);
        if (typeof v === 'string') out[k] = v;
      }
      return out;
    } catch {
      return null;
    }
  }
  const form = new URLSearchParams(text);
  const out = {};
  for (const k of ['id_token', 'state', 'error', 'error_description']) {
    const v = form.get(k);
    if (typeof v === 'string') out[k] = v;
  }
  return out;
}

export async function onRequestPost({ request }) {
  let params = null;
  try {
    params = await readParams(request);
  } catch {
    params = null;
  }
  if (!params) return redirect('/login?error=google_session_expired');

  const state = clip(params.state, 256);
  const idToken = clip(params.id_token, MAX_TOKEN_CHARS);
  const error = clip(params.error, 100);
  const errorDescription = clip(params.error_description, 300);

  if (state.startsWith('n.')) {
    if (!STATE_RE.test(state)) return nativeRedirect({ error: 'invalid_state', error_description: 'The sign-in response was invalid.' });
    if (error) return nativeRedirect({ state, error, error_description: errorDescription });
    if (!idToken) return nativeRedirect({ state, error: 'invalid_response', error_description: 'No identity token received from Google.' });
    return nativeRedirect({ state, id_token: idToken });
  }

  if (state.startsWith('w.') && STATE_RE.test(state)) {
    return webPage({ state, id_token: error ? '' : idToken, error, error_description: errorDescription });
  }

  // Unknown or missing state: cannot tell which surface started this. Send the browser to sign in.
  return redirect('/login?error=google_session_expired');
}

export async function onRequestGet() {
  // Direct navigation (or a reload) carries no Google response: go back to sign in.
  return redirect('/login', 303);
}

export async function onRequestHead() {
  return redirect('/login', 303);
}

export async function onRequest(context) {
  const method = (context.request.method || 'GET').toUpperCase();
  if (method === 'POST') return onRequestPost(context);
  if (method === 'GET' || method === 'HEAD') return onRequestGet();
  return new Response('Method Not Allowed', { status: 405, headers: { ...BASE_HEADERS, Allow: 'GET, HEAD, POST' } });
}
