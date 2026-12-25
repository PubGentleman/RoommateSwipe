// admin-reply-ticket: sends an outbound support ticket reply by email through Resend and records it
// in public.support_ticket_replies with the Resend message id and an honest delivery status.
//
// Auth: caller's JWT (verified with auth.getUser) + a row in public.admin_users with a write-capable
// role (super_admin | moderator | support). read_only admins and non-admins are refused. Admins with
// verified MFA enrolled must use an aal2 session.
// Secrets (Supabase Edge Function secrets, by name): SUPABASE_URL, SUPABASE_ANON_KEY,
// SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY.
// Requires migration 20261225140000_admin_phase2_products_ticket_email_legacy_rls.sql.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  TICKET_REPLY_FROM,
  TICKET_REPLY_TO_SUPPORT,
  aalFromJwt,
  authorizeTicketReply,
  buildTicketReplyEmail,
  interpretResendResponse,
  validateTicketReplyPayload,
} from '../_shared/adminTicketReply.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const resendKey = Deno.env.get('RESEND_API_KEY') ?? '';

  const authHeader = req.headers.get('Authorization') ?? '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) return json({ ok: false, error: 'unauthorized', message: 'Sign in required.' }, 401);

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const authClient = createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: userData, error: userErr } = await authClient.auth.getUser(token);
  const caller = userData?.user;
  if (userErr || !caller) return json({ ok: false, error: 'unauthorized', message: 'Sign in required.' }, 401);

  const { data: adminRow, error: adminErr } = await admin
    .from('admin_users')
    .select('role')
    .eq('user_id', caller.id)
    .maybeSingle();
  if (adminErr) return json({ ok: false, error: 'auth_check_failed', message: 'Could not verify admin access.' }, 500);

  // MFA parity with public.require_admin_role(): if the admin has a verified factor, the session must be aal2.
  // Fail closed if the factor list cannot be read.
  let mfaEnrolled = false;
  try {
    const { data: u, error: uErr } = await admin.auth.admin.getUserById(caller.id);
    if (uErr || !u?.user) return json({ ok: false, error: 'auth_check_failed', message: 'Could not verify admin access.' }, 500);
    const list = (((u.user as any).factors ?? []) as any[]);
    mfaEnrolled = list.some((f) => f.status === 'verified');
  } catch {
    return json({ ok: false, error: 'auth_check_failed', message: 'Could not verify admin access.' }, 500);
  }

  const authz = authorizeTicketReply(caller.id, adminRow as any, { mfaEnrolled, aal: aalFromJwt(token) });
  if (!authz.ok) {
    const message = authz.error === 'read_only_admin'
      ? 'Your admin account is read-only.'
      : authz.error === 'mfa_required'
        ? 'Sign in with your second step before sending replies.'
        : 'You do not have access.';
    return json({ ok: false, error: authz.error, message }, authz.status);
  }

  let payload: any;
  try {
    payload = await req.json();
  } catch {
    return json({ ok: false, error: 'bad_request', message: 'Invalid JSON body.' }, 400);
  }

  const ticketId = typeof payload?.ticket_id === 'string' ? payload.ticket_id.trim() : '';
  let ticket: any = null;
  if (/^[0-9a-f-]{36}$/i.test(ticketId)) {
    const { data: t, error: tErr } = await admin
      .from('support_tickets')
      .select('id, ticket_number, source, subject, contact_email, user_id, status')
      .eq('id', ticketId)
      .maybeSingle();
    if (tErr) return json({ ok: false, error: 'ticket_lookup_failed', message: 'Could not load the ticket.' }, 500);
    ticket = t;
    if (ticket && !ticket.contact_email && ticket.user_id) {
      const { data: u } = await admin.from('users').select('email').eq('id', ticket.user_id).maybeSingle();
      ticket.user_email = u?.email ?? null;
    }
  }

  const valid = validateTicketReplyPayload(payload ?? {}, ticket);
  if (!valid.ok) return json({ ok: false, error: valid.error, message: valid.message }, valid.status);
  const v = valid.value;

  // Retrying an existing queued/failed reply: it must belong to this ticket and not already be sent.
  if (v.replyId) {
    const { data: existing } = await admin
      .from('support_ticket_replies')
      .select('id, ticket_id, delivery_status')
      .eq('id', v.replyId)
      .maybeSingle();
    if (!existing || existing.ticket_id !== v.ticketId) {
      return json({ ok: false, error: 'not_found', message: 'That reply no longer exists.' }, 404);
    }
    if (!['pending_email', 'failed_email'].includes(existing.delivery_status)) {
      return json({ ok: false, error: 'already_sent', message: 'That reply was already delivered.' }, 409);
    }
  }

  if (!resendKey) {
    return json({ ok: false, error: 'email_not_configured', message: 'Email sending is not configured (RESEND_API_KEY missing). Nothing was sent.' }, 503);
  }

  const mail = buildTicketReplyEmail(v.body, ticket.ticket_number);
  let resendStatus = 0;
  let resendPayload: unknown = null;
  let networkError: string | null = null;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + resendKey },
      body: JSON.stringify({
        from: TICKET_REPLY_FROM,
        to: [v.recipient],
        reply_to: TICKET_REPLY_TO_SUPPORT,
        subject: v.subject,
        html: mail.html,
        text: mail.text,
      }),
    });
    resendStatus = res.status;
    const text = await res.text();
    try { resendPayload = JSON.parse(text); } catch { resendPayload = { message: text.slice(0, 300) }; }
  } catch (e) {
    networkError = 'Could not reach Resend: ' + String((e as Error)?.message ?? e).slice(0, 300);
  }

  const outcome = networkError ? { ok: false as const, error: networkError } : interpretResendResponse(resendStatus, resendPayload);

  const { data: recorded, error: recErr } = await admin.rpc('admin_record_ticket_email_reply', {
    p_ticket_id: v.ticketId,
    p_actor_id: caller.id,
    p_body: v.body,
    p_recipient_email: v.recipient,
    p_subject: v.subject,
    p_delivery_status: outcome.ok ? 'sent_email' : 'failed_email',
    p_resend_message_id: outcome.ok ? outcome.id : null,
    p_delivery_error: outcome.ok ? null : outcome.error,
    p_reply_id: v.replyId,
  });

  if (!outcome.ok) {
    return json({
      ok: false,
      error: 'resend_failed',
      message: outcome.error + (recErr ? ' (The failed attempt could not be recorded in the ticket thread.)' : ''),
      recorded: !recErr,
      reply: recErr ? null : recorded,
    }, 502);
  }

  if (recErr) {
    // The email went out, but we could not record it. Say so plainly instead of claiming a clean send.
    return json({
      ok: false,
      error: 'sent_but_not_recorded',
      message: 'The email was accepted by Resend (id ' + outcome.id + ') but could not be saved to the ticket thread. Do not resend; check the ticket.',
      resend_message_id: outcome.id,
    }, 500);
  }

  return json({ ok: true, delivery_status: 'sent_email', resend_message_id: outcome.id, recipient: v.recipient, reply: recorded });
});
