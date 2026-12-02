// beta-waitlist-join (verify_jwt = true: the web app calls it with the public anon key)
// Adds an email to public.beta_waitlist. Sends NO email or SMS. Duplicate emails are accepted silently
// (same response as a new sign-up) so the endpoint cannot be used to check who is on the list.
// Abuse controls: honeypot, format/length limits, per-IP rate limit (10 / hour, keyed hash only).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(Deno.env.get('SUPABASE_URL')!, SERVICE_KEY);

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const HONEYPOT_FIELD = 'company_website';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_PER_HOUR = 10;
const OK = { success: true, message: "You're on the list. We'll email you when your invite is ready." };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

async function ipHash(req: Request): Promise<string | null> {
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('cf-connecting-ip') || '';
  if (!ip) return null;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(SERVICE_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(ip));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ success: false, message: 'Method not allowed' }, 405);

  let b: any;
  try { b = await req.json(); } catch { return json({ success: false, message: 'Invalid request.' }, 400); }
  if (!b || typeof b !== 'object') return json({ success: false, message: 'Invalid request.' }, 400);

  if (typeof b[HONEYPOT_FIELD] === 'string' && b[HONEYPOT_FIELD].trim() !== '') return json(OK);

  const email = (typeof b.email === 'string' ? b.email.trim() : '');
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    return json({ success: false, message: 'Please enter a valid email address.' }, 400);
  }
  const source = typeof b.source === 'string' ? b.source.trim().slice(0, 50) || null : null;

  try {
    const hash = await ipHash(req);
    if (hash) {
      const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const { count, error: cErr } = await admin
        .from('beta_waitlist').select('id', { count: 'exact', head: true }).eq('ip_hash', hash).gte('created_at', since);
      if (cErr) throw cErr;
      if ((count ?? 0) >= MAX_PER_HOUR) return json({ success: false, message: 'Too many sign-ups from your connection. Please try again later.' }, 429);
    }
    const ua = (req.headers.get('user-agent') || '').slice(0, 300) || null;
    const { error } = await admin.from('beta_waitlist').insert({ email, source, user_agent: ua, ip_hash: hash });
    if (error && error.code !== '23505') throw error; // 23505 = already on the list: treat as success
    return json(OK);
  } catch (err: any) {
    console.error('beta-waitlist-join error:', err?.message || err);
    return json({ success: false, message: 'We could not save your email. Please try again in a moment.' }, 500);
  }
});
