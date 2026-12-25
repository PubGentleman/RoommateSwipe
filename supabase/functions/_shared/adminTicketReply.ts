/**
 * Outbound support ticket email replies (Admin Dashboard Phase 2).
 * Pure validation + authorization helpers shared by the admin-reply-ticket Edge Function and vitest.
 * No Deno or network APIs here.
 */

export const TICKET_REPLY_WRITER_ROLES = ['super_admin', 'moderator', 'support'] as const;
export const MAX_REPLY_BODY = 4000;
export const MAX_SUBJECT = 200;
export const TICKET_REPLY_FROM = 'Rhome Support <support@rhomeapp.io>';
export const TICKET_REPLY_TO_SUPPORT = 'support@rhomeapp.io';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Conservative single-address check; rejects lists, display names, and whitespace.
const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

export function hasHeaderInjection(value: string): boolean {
  return /[\r\n\u0000-\u001f\u007f]/.test(value);
}

export function isValidEmailAddress(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const v = value.trim();
  if (!v || v.length > 320 || hasHeaderInjection(v)) return false;
  if (/[,;<>"\s]/.test(v)) return false;
  return EMAIL_RE.test(v);
}

export function normalizeAdminRoleForReply(raw: unknown): string | null {
  if (raw === 'admin' || raw === 'super_admin') return 'super_admin';
  if (raw === 'moderator' || raw === 'support' || raw === 'read_only') return raw;
  return null;
}

export interface AdminAuthRow { role: string | null | undefined }

/**
 * Authorization guard: caller must be signed in and present in public.admin_users with a
 * write-capable role (super_admin, moderator, support). read_only and non-admins are refused.
 * If the admin has verified MFA enrolled, the session must be aal2 (same rule as require_admin_role).
 */
export function authorizeTicketReply(
  callerId: string | null | undefined,
  adminRow: AdminAuthRow | null | undefined,
  opts: { mfaEnrolled?: boolean; aal?: string | null } = {},
): { ok: true; role: string } | { ok: false; status: number; error: string } {
  if (!callerId) return { ok: false, status: 401, error: 'unauthorized' };
  if (!adminRow) return { ok: false, status: 403, error: 'forbidden' };
  const role = normalizeAdminRoleForReply(adminRow.role);
  if (!role) return { ok: false, status: 403, error: 'forbidden' };
  if (!(TICKET_REPLY_WRITER_ROLES as readonly string[]).includes(role)) {
    return { ok: false, status: 403, error: 'read_only_admin' };
  }
  if (opts.mfaEnrolled && (opts.aal ?? 'aal1') !== 'aal2') return { ok: false, status: 403, error: 'mfa_required' };
  return { ok: true, role };
}

/** Reads the aal claim from a JWT payload without verifying (verification is done by auth.getUser). */
export function aalFromJwt(token: string): string | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const json = typeof atob === 'function' ? atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)) : '';
    const payload = JSON.parse(json);
    return typeof payload?.aal === 'string' ? payload.aal : null;
  } catch {
    return null;
  }
}

export interface TicketReplyInput {
  ticket_id?: unknown;
  body?: unknown;
  subject?: unknown;
  recipient_email?: unknown;
  reply_id?: unknown;
}

export interface TicketForReply {
  id: string;
  ticket_number: number;
  source: 'in_app_chat' | 'contact_form' | string;
  subject: string | null;
  contact_email: string | null;
  user_email?: string | null;
}

export interface ValidatedTicketReply {
  ticketId: string;
  body: string;
  subject: string;
  recipient: string;
  replyId: string | null;
}

export function defaultReplySubject(ticket: Pick<TicketForReply, 'subject' | 'ticket_number'>): string {
  const base = (ticket.subject || 'Your Rhome support request').replace(/[\r\n\u0000-\u001f\u007f]+/g, ' ').trim();
  const subj = (/^re:/i.test(base) ? base : 'Re: ' + base) + ' [#' + ticket.ticket_number + ']';
  return subj.slice(0, MAX_SUBJECT);
}

/** The address a ticket reply goes to: the contact-form email, else the linked user's email. */
export function ticketRecipient(ticket: TicketForReply): string | null {
  const candidate = (ticket.contact_email || ticket.user_email || '').trim();
  return isValidEmailAddress(candidate) ? candidate.toLowerCase() : null;
}

export function validateTicketReplyPayload(
  input: TicketReplyInput,
  ticket: TicketForReply | null,
): { ok: true; value: ValidatedTicketReply } | { ok: false; status: number; error: string; message: string } {
  const fail = (status: number, error: string, message: string) => ({ ok: false as const, status, error, message });
  if (!input || typeof input !== 'object') return fail(400, 'bad_request', 'Missing request body.');
  const ticketId = typeof input.ticket_id === 'string' ? input.ticket_id.trim() : '';
  if (!UUID_RE.test(ticketId)) return fail(400, 'bad_ticket_id', 'Ticket id is not valid.');
  if (!ticket || ticket.id !== ticketId) return fail(404, 'not_found', 'That ticket no longer exists.');

  if (typeof input.body !== 'string') return fail(400, 'empty_body', 'Write a reply before sending.');
  const body = input.body.replace(/\r\n/g, '\n').trim();
  if (!body) return fail(400, 'empty_body', 'Write a reply before sending.');
  if (body.length > MAX_REPLY_BODY) return fail(400, 'body_too_long', 'Reply must be ' + MAX_REPLY_BODY + ' characters or fewer.');
  if (/\u0000/.test(body)) return fail(400, 'bad_body', 'Reply contains invalid characters.');

  let subject: string;
  if (input.subject === undefined || input.subject === null || input.subject === '') {
    subject = defaultReplySubject(ticket);
  } else {
    if (typeof input.subject !== 'string') return fail(400, 'bad_subject', 'Subject is not valid.');
    if (hasHeaderInjection(input.subject)) return fail(400, 'bad_subject', 'Subject cannot contain line breaks.');
    subject = input.subject.trim();
    if (!subject) subject = defaultReplySubject(ticket);
    if (subject.length > MAX_SUBJECT) return fail(400, 'bad_subject', 'Subject must be ' + MAX_SUBJECT + ' characters or fewer.');
  }

  const expected = ticketRecipient(ticket);
  if (!expected) return fail(422, 'no_recipient', 'This ticket has no valid email address to reply to.');
  let recipient = expected;
  if (input.recipient_email !== undefined && input.recipient_email !== null && input.recipient_email !== '') {
    if (typeof input.recipient_email !== 'string' || !isValidEmailAddress(input.recipient_email)) {
      return fail(400, 'bad_recipient', 'Recipient email is not valid.');
    }
    recipient = input.recipient_email.trim().toLowerCase();
    if (recipient !== expected) {
      return fail(400, 'recipient_mismatch', 'Recipient must be the email address on this ticket.');
    }
  }

  let replyId: string | null = null;
  if (input.reply_id !== undefined && input.reply_id !== null && input.reply_id !== '') {
    if (typeof input.reply_id !== 'string' || !UUID_RE.test(input.reply_id.trim())) {
      return fail(400, 'bad_reply_id', 'Reply id is not valid.');
    }
    replyId = input.reply_id.trim();
  }

  return { ok: true, value: { ticketId, body, subject, recipient, replyId } };
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function buildTicketReplyEmail(body: string, ticketNumber: number): { html: string; text: string } {
  const safe = escapeHtml(body).replace(/\n/g, '<br>');
  const html = '<div style="font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#111111;">'
    + '<p style="font-size:15px;line-height:1.6;margin:0 0 20px;">' + safe + '</p>'
    + '<hr style="border:none;border-top:1px solid #E5E5E5;margin:20px 0;">'
    + '<p style="color:#666;font-size:12px;margin:0;">Rhome Support · Ticket #' + ticketNumber
    + ' · Reply to this email to continue the conversation.<br>Always Rhome Inc. · support@rhomeapp.io</p></div>';
  const text = body + '\n\n--\nRhome Support · Ticket #' + ticketNumber + ' · Reply to this email to continue the conversation.';
  return { html, text };
}

/** Interpret a Resend API response. Only a 2xx with an id counts as sent. */
export function interpretResendResponse(
  status: number,
  payload: unknown,
): { ok: true; id: string } | { ok: false; error: string } {
  const p = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
  if (status >= 200 && status < 300 && typeof p.id === 'string' && p.id) return { ok: true, id: p.id };
  const msg = typeof p.message === 'string' ? p.message : typeof p.error === 'string' ? p.error : 'HTTP ' + status;
  return { ok: false, error: ('Resend rejected the email: ' + msg).slice(0, 500) };
}
