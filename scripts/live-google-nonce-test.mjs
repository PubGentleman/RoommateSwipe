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
 *   TEST_ACCOUNT_EMAIL=<google test account email> node scripts/live-google-nonce-test.mjs --chrome
 *
 * --chrome (or GOOGLE_TEST_BROWSER=chrome) uses the normally installed Google Chrome, because Google may block
 * Playwright's bundled Chromium. It still uses a temporary browser context, not the user's Chrome profile.
 *
 * The Google id_token is captured from the browser's own request to Supabase and is never printed,
 * logged or written to disk. Every Supabase session returned by any of the three calls (wrong nonce, missing nonce,
 * control) is signed out (local scope).
 *
 * Before running, record the number of users in Supabase Auth. If this run creates a new Rhome user, delete that
 * throwaway account afterwards and confirm that the user count matches the count recorded before the run.
 * Signing out does not delete the account.
 * Env: EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY (public anon key).
 */
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const unknown = args.filter((arg) => arg !== '--chrome');
const browserChoice = process.env.GOOGLE_TEST_BROWSER || '';
if (unknown.length || (browserChoice && !['chrome', 'chromium'].includes(browserChoice))) {
  console.error('Usage: node scripts/live-google-nonce-test.mjs [--chrome] (GOOGLE_TEST_BROWSER may be chrome or chromium)');
  process.exit(2);
}
const useChrome = args.includes('--chrome') || browserChoice === 'chrome';

const email = process.env.TEST_ACCOUNT_EMAIL || '';
if (!email) { console.error('Set TEST_ACCOUNT_EMAIL to the Google test account.'); process.exit(2); }
if (!/test|qa|example/i.test(email)) { console.error('Refusing: TEST_ACCOUNT_EMAIL does not look like a test account.'); process.exit(2); }
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const ANON = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
if (!SUPABASE_URL || !ANON) { console.error('Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.'); process.exit(2); }

const b64u = (s) => JSON.parse(Buffer.from(s.split('.')[1], 'base64url').toString('utf8'));

const browser = await chromium.launch(useChrome ? { channel: 'chrome', headless: false } : { headless: false });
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

const sessions = [];
async function trackedCall(nonce) {
  const result = await callSupabase(nonce);
  if (result.session) sessions.push(result.session);
  return result;
}

let wrong = { status: 0, msg: 'request failed' };
let missing = { status: 0, msg: 'request failed' };
let control = { status: 0, msg: captured.nonce ? 'request failed' : 'app sent no nonce' };
let signOutFailed = false;
try {
  wrong = await trackedCall('wrong-' + Math.random().toString(16).slice(2));
  missing = await trackedCall(undefined);
  if (captured.nonce) control = await trackedCall(captured.nonce);
} catch {
  console.error('A Supabase nonce test request failed.');
} finally {
  for (const session of sessions) {
    try {
      const res = await fetch(SUPABASE_URL + '/auth/v1/logout?scope=local', {
        method: 'POST',
        headers: { apikey: ANON, authorization: 'Bearer ' + session.access_token },
      });
      if (!res.ok) signOutFailed = true;
    } catch {
      signOutFailed = true;
    }
  }
  sessions.length = 0;
  if (signOutFailed) console.error('Could not sign out every test session. Check the test account sessions.');
}

const refused = (r) => r.status >= 400 && r.status < 500;
console.log('wrong nonce  ->', wrong.status, wrong.code, wrong.msg, refused(wrong) ? 'REFUSED (pass)' : 'ACCEPTED (FAIL)');
console.log('missing nonce->', missing.status, missing.code, missing.msg, refused(missing) ? 'REFUSED (pass)' : 'ACCEPTED (FAIL)');
console.log('control      ->', control.status, control.session ? 'accepted (pass)' : 'refused (FAIL) ' + control.msg);
captured = null;
console.log('Check the Supabase user count. If this run created a new Rhome user, delete that throwaway account and confirm the counts match.');
process.exit(refused(wrong) && refused(missing) && control.session && !signOutFailed ? 0 : 1);
