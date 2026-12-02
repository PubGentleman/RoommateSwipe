// contact-submit (verify_jwt = true: the web app calls it with the public anon key)
// Stores a contact-form message in public.contact_messages. Sends NO email or SMS.
// Abuse controls: honeypot field, length/format limits (also CHECK constraints in the DB),
// per-IP rate limit (5 messages / hour; the IP is only stored as a keyed hash).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(Deno.env.get('SUPABASE_URL')!, SERVICE_KEY);

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const HONEYPOT_FIELD = 'company_website';
const ALLOWED_SUBJECTS = ['General Inquiry', 'Support Request', 'Partnerships', 'Press Inquiry', 'Feedback', 'Report a Bug'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_PER_HOUR = 5;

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

  // Bots that fill the hidden field get a fake success and nothing is stored.
  if (typeof b[HONEYPOT_FIELD] === 'string' && b[HONEYPOT_FIELD].trim() !== '') {
    return json({ success: true, message: 'Thanks! We received your message.' });
  }

  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const name = str(b.name), email = str(b.email), subject = str(b.subject), message = str(b.message);
  if (!name || !email || !subject || !message) return json({ success: false, message: 'Please fill out every field.' }, 400);
  if (name.length > 100) return json({ success: false, message: 'Name is too long (100 characters max).' }, 400);
  if (email.length > 254 || !EMAIL_RE.test(email)) return json({ success: false, message: 'Please enter a valid email address.' }, 400);
  if (!ALLOWED_SUBJECTS.includes(subject)) return json({ success: false, message: 'Please choose a subject from the list.' }, 400);
  if (message.length > 5000) return json({ success: false, message: 'Message is too long (5000 characters max).' }, 400);

  try {
    const hash = await ipHash(req);
    if (hash) {
      const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const { count, error: cErr } = await admin
        .from('contact_messages').select('id', { count: 'exact', head: true }).eq('ip_hash', hash).gte('created_at', since);
      if (cErr) throw cErr;
      if ((count ?? 0) >= MAX_PER_HOUR) {
        return json({ success: false, message: 'You have sent a few messages already. Please try again later.' }, 429);
      }
    }
    const ua = (req.headers.get('user-agent') || '').slice(0, 300) || null;
    const { error } = await admin.from('contact_messages').insert({ name, email, subject, message, user_agent: ua, ip_hash: hash });
    if (error) throw error;
    return json({ success: true, message: 'Thanks! We received your message.' });
  } catch (err: any) {
    console.error('contact-submit error:', err?.message || err);
    return json({ success: false, message: 'We could not save your message. Please try again in a moment.' }, 500);
  }
});
