// staff-alert (DRAFT - not deployed). Emails staff when a contact message or beta-waitlist signup arrives.
// Wiring (needs Errol): create a Database Webhook in the Supabase dashboard for INSERT on public.contact_messages and public.beta_waitlist
// that POSTs to this function with the header  Authorization: Bearer <STAFF_ALERT_SECRET>.
// Secrets needed: STAFF_ALERT_SECRET (any 32+ char random string), RESEND_API_KEY, STAFF_ALERT_TO (comma list, e.g. the ops mailbox),
// STAFF_ALERT_FROM (a sender on a domain verified in Resend). Nothing is sent until all four exist.
// The email carries only: which form, the time, and a link to the admin console Inbox. It does NOT copy the visitor's message or email
// into the alert (keeps personal data out of mailboxes/logs); staff read it in the audited admin console.
const ADMIN_URL = Deno.env.get('ADMIN_INBOX_URL') ?? 'https://rhome-web-preview.pages.dev/admin';

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('STAFF_ALERT_SECRET') ?? '';
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
  if (secret.length < 32 || !timingSafeEqual(token, secret)) return new Response('Unauthorized', { status: 401 });

  const key = Deno.env.get('RESEND_API_KEY'), to = Deno.env.get('STAFF_ALERT_TO'), from = Deno.env.get('STAFF_ALERT_FROM');
  if (!key || !to || !from) return new Response(JSON.stringify({ skipped: 'alert secrets not configured' }), { status: 200 });

  const payload = await req.json().catch(() => ({}));
  const table = payload?.table === 'beta_waitlist' ? 'beta waitlist signup' : payload?.table === 'contact_messages' ? 'contact message' : 'form submission';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from, to: to.split(',').map((s) => s.trim()).filter(Boolean),
      subject: `New Rhome ${table}`,
      text: `A new ${table} arrived at ${new Date().toISOString()}.\n\nOpen the admin Inbox: ${ADMIN_URL}\n`,
    }),
  });
  return new Response(JSON.stringify({ ok: res.ok, status: res.status }), { status: res.ok ? 200 : 502 });
});
