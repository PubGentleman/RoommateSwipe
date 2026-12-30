#!/usr/bin/env node
/**
 * LIVE nonce test for website Google Sign-In on rhomeapp.io. NOT RUN YET.
 * Run only after https://rhomeapp.io/auth/google/callback is registered on the Google web client
 * and the web branch is deployed (with approval).
 *
 * Checks that Supabase refuses a VALID Google id_token when:
 *   1. the nonce sent to Supabase is wrong, and
 *   2. no nonce is sent to Supabase.
 * A control call with the correct nonce must succeed, otherwise the refusals prove nothing.
 *
 * Usage (test account only):
 *   TEST_ACCOUNT_EMAIL=<google test account email> node scripts/live-google-nonce-test.mjs
 *
 * The Google id_token is captured from the browser's own request to Supabase and is never printed,
 * logged or written to disk. The Supabase session from the control call is signed out (local scope).
 * Env: EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY (public anon key).
 */
import { chromium } from 'playwright';

const email = process.env.TEST_ACCOUNT_EMAIL || '';
if (!email) { console.error('Set TEST_ACCOUNT_EMAIL to the Google test account.'); process.exit(2); }
if (!/test|qa|example/i.test(email)) { console.error('Refusing: TEST_ACCOUNT_EMAIL does not look like a test account.'); process.exit(2); }
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const ANON = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
if (!SUPABASE_URL || !ANON) { console.error('Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.'); process.exit(2); }

const b64u = (s) => JSON.parse(Buffer.from(s.split('.')[1], 'base64url').toString('utf8'));

const browser = await chromium.launch({ headless: false });
const ctx = await browser.newContext();
const page = await ctx.newPage();

let captured = null; // { id_token, nonce }
await ctx.route(/\/auth\/v1\/token\?grant_type=id_token/, async (route, req) => {
  try {
    const body = JSON.parse(req.postData() || '{}');
    if (body.provider === 'google' && body.id_token) captured = { id_token: body.id_token, nonce: body.nonce || '' };
  } catch { /* ignore */ }
  await route.abort(); // the app itself does not sign in; we replay the token ourselves below
});

await page.goto('https://rhomeapp.io/login');
console.log('In the browser, click "Continue with Google" and sign in with the TEST account:', email);
const deadline = Date.now() + 5 * 60 * 1000;
while (!captured && Date.now() < deadline) await new Promise((r) => setTimeout(r, 500));
await browser.close();
if (!captured) { console.error('No Google id_token captured.'); process.exit(1); }

const claims = b64u(captured.id_token);
console.log('Captured a Google id_token. Token has nonce claim:', Boolean(claims.nonce), '| app sent nonce:', Boolean(captured.nonce));
if (claims.email && claims.email.toLowerCase() !== email.toLowerCase()) {
  console.error('Refusing: the Google account used is not the test account.');
  process.exit(2);
}

async function callSupabase(nonce) {
  const body = { provider: 'google', id_token: captured.id_token };
  if (nonce !== undefined) body.nonce = nonce;
  const res = await fetch(SUPABASE_URL + '/auth/v1/token?grant_type=id_token', {
    method: 'POST',
    headers: { apikey: ANON, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  let data = {};
  try { data = await res.json(); } catch { /* ignore */ }
  return { status: res.status, code: data.error_code || data.error || '', msg: data.msg || data.error_description || '', session: data.access_token ? data : null };
}

const wrong = await callSupabase('wrong-' + Math.random().toString(16).slice(2));
const missing = await callSupabase(undefined);
const control = captured.nonce ? await callSupabase(captured.nonce) : { status: 0, msg: 'app sent no nonce' };

if (control.session) {
  await fetch(SUPABASE_URL + '/auth/v1/logout?scope=local', {
    method: 'POST',
    headers: { apikey: ANON, authorization: 'Bearer ' + control.session.access_token },
  }).catch(() => {});
}

const refused = (r) => r.status >= 400 && r.status < 500;
console.log('wrong nonce  ->', wrong.status, wrong.code, wrong.msg, refused(wrong) ? 'REFUSED (pass)' : 'ACCEPTED (FAIL)');
console.log('missing nonce->', missing.status, missing.code, missing.msg, refused(missing) ? 'REFUSED (pass)' : 'ACCEPTED (FAIL)');
console.log('control      ->', control.status, control.session ? 'accepted (pass)' : 'refused (FAIL) ' + control.msg);
captured = null;
process.exit(refused(wrong) && refused(missing) && control.session ? 0 : 1);
