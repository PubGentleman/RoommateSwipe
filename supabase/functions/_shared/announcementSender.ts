/**
 * CTO-246: send-announcement core logic. Pure TypeScript (no Deno APIs) so vitest can test it
 * with a mocked database and a mocked Resend / Expo / Twilio fetch.
 *
 * Nothing here runs on its own. The Edge Function is only invoked by a super admin (or the
 * service role acting for one) for one announcement that the admin already moved to 'sending'
 * with admin_send_announcement. There is no cron or trigger.
 */

import { announcementPlainText } from './announcementMarkdown.ts';

export const ANNOUNCEMENT_FROM = 'Rhome <noreply@rhomeapp.io>'; // same sender as the existing Resend mailers
export const SITE_URL = 'https://rhomeapp.io';
export const COMPANY_NAME = 'Always Rhome Inc.';
/** Corporate address approved by Errol on Dec 31, 2026. Footers prefix the company name. */
export const POSTAL_ADDRESS = '101 Bedford Ave, Suite B402, Brooklyn, NY 11211';
export const INVITE_OPTOUT_URL = SITE_URL + '/invite-optout';
export const MARKETING_OPTOUT_RPC = 'is_marketing_email_opted_out';

// Resend limits (https://resend.com/docs/api-reference/rate-limit and
// https://resend.com/docs/api-reference/emails/send-batch-emails, read Dec 30, 2026):
// default 10 requests/second per team; POST /emails/batch sends up to 100 emails per request.
export const RESEND_BATCH_MAX = 100;
export const RESEND_MIN_REQUEST_GAP_MS = 250; // <= 4 requests/second, well under 10/s
export const EXPO_PUSH_BATCH_MAX = 100; // Expo push API accepts up to 100 messages per request
export const CLAIM_BATCH = 100;
export const MAX_ATTEMPTS = 5;
export const STALE_CLAIM_MINUTES = 10;

export type Channel = 'email' | 'in_app' | 'push' | 'sms';

export interface Env {
  RESEND_API_KEY?: string;
  ANNOUNCEMENT_SMS_ENABLED?: string;
  TWILIO_ACCOUNT_SID?: string;
  TWILIO_AUTH_TOKEN?: string;
  TWILIO_FROM_NUMBER?: string;
  SUPABASE_URL?: string;
}

export interface Announcement {
  id: string;
  title: string;
  body_markdown: string;
  audience: 'all' | 'renters' | 'hosts' | 'self';
  channels: Channel[];
  status: 'draft' | 'sending' | 'sent' | 'cancelled';
  is_test: boolean;
  created_by: string | null;
  cta_label?: string | null;
  cta_url?: string | null;
  image_url?: string | null;
}

export interface Delivery {
  id: string;
  announcement_id: string;
  user_id: string;
  channel: Channel;
  attempts: number;
}

export interface Recipient {
  id: string;
  email: string | null;
  role: string | null;
  is_deleted: boolean | null;
  purged_at: string | null;
  account_restricted: boolean | null;
  status: string | null;
  auth_deleted_at?: string | null;
  auth_banned_until?: string | null;
}

export interface Prefs {
  user_id: string;
  email_marketing: boolean;
  sms_marketing: boolean;
  sms_consent_at: string | null;
  unsubscribed_at: string | null;
  unsubscribe_token: string;
  push_marketing?: boolean | null;
  sms_phone?: string | null;
  sms_consent_phone?: string | null;
  sms_consent_text_version?: string | null;
}

export type DeliveryPatch = {
  status: 'sent' | 'failed' | 'skipped' | 'queued';
  skip_reason?: string | null;
  provider_id?: string | null;
  notification_id?: string | null;
  last_error?: string | null;
};

/** Database access used by the sender. Implemented with a service-role Supabase client in index.ts. */
export interface Store {
  getAnnouncement(id: string): Promise<Announcement | null>;
  /** queued -> processing (attempts + 1), also re-claims stale processing rows. Returns claimed rows. */
  claim(announcementId: string, channel: Channel, limit: number): Promise<Delivery[]>;
  finish(deliveryId: string, patch: DeliveryPatch): Promise<void>;
  getRecipients(userIds: string[]): Promise<Recipient[]>;
  /** Returns prefs, creating missing rows (with a fresh unsubscribe token). */
  ensurePrefs(userIds: string[]): Promise<Prefs[]>;
  getPushTokens(userIds: string[]): Promise<{ user_id: string; token: string }[]>;
  /** Inserts an in-app notification unless one already exists for (announcement, user). Returns its id. */
  insertNotification(userId: string, a: Announcement): Promise<string | null>;
  /** Calls public.is_marketing_email_opted_out(email). 'missing' when the function does not exist. */
  marketingOptOut(email: string): Promise<boolean | 'missing' | 'error'>;
  countOpen(announcementId: string): Promise<number>;
  markSent(announcementId: string): Promise<void>;
  refreshCounts(announcementId: string): Promise<void>;
  /** Reads announcement_email_ready and announcement_sms_enabled from app_feature_flags (fail closed). */
  getChannelFlags?(): Promise<{ emailReady: boolean; smsEnabled: boolean }>;
}

export function isTestEmail(email: string | null | undefined): boolean {
  const e = (email ?? '').toLowerCase();
  return e.includes('+xplat2-') || e.endsWith('@mail.grokbot.com');
}

/** Returns a skip reason, or null if the recipient may receive the announcement. */
export function recipientSkipReason(r: Recipient | undefined, isTest: boolean, now = Date.now()): string | null {
  if (!r) return 'user_missing';
  if (r.is_deleted || r.purged_at || r.auth_deleted_at) return 'deleted';
  if (r.account_restricted) return 'restricted';
  if (['banned', 'suspended', 'deleted', 'disabled'].includes((r.status ?? '').toLowerCase())) return 'banned';
  if (r.auth_banned_until && Date.parse(r.auth_banned_until) > now) return 'banned';
  if (!isTest && isTestEmail(r.email)) return 'test_account';
  return null;
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Small, safe markdown subset: escape first, then **bold**, *italic*, [text](https://...), paragraphs and line breaks. */
export function markdownToHtml(md: string): string {
  const safe = escapeHtml(md.replace(/\r\n/g, '\n'));
  const inline = (t: string) =>
    t.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>')
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  return safe.split(/\n{2,}/).map((p) => '<p>' + inline(p).replace(/\n/g, '<br>') + '</p>').join('\n');
}

export function markdownToText(md: string): string {
  return md.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1 ($2)').replace(/\*\*/g, '');
}

export function unsubscribeUrl(token: string): string {
  return SITE_URL + '/unsubscribe?t=' + encodeURIComponent(token);
}

/** One-click (RFC 8058) endpoint: the Edge Function accepts the POST from mail clients. */
export function oneClickUrl(supabaseUrl: string, token: string): string {
  return supabaseUrl.replace(/\/$/, '') + '/functions/v1/send-announcement?t=' + encodeURIComponent(token);
}

export function postalAddressReady(addr = POSTAL_ADDRESS): boolean {
  return !!addr && !addr.includes('{POSTAL_ADDRESS}') && !addr.includes('ADDRESS_PENDING') && addr.trim().length > 5;
}

export const EMAIL_LOGO_URL = SITE_URL + '/rhome-logo-onlight.png';
export const SMS_WELCOME_TEXT = "Rhome: You're subscribed to Rhome updates. Msg frequency varies. Msg & data rates may apply. Reply HELP for help, STOP to cancel.";

/** Button links may only point at rhomeapp.io. Returns an absolute https URL or null. */
export function safeCtaUrl(u: string | null | undefined): string | null {
  const t = (u ?? '').trim();
  if (!t) return null;
  if (/^\/[A-Za-z0-9/_?=&.%#-]*$/.test(t)) return SITE_URL + t;
  const m = /^(?:https:\/\/)?((?:www\.)?rhomeapp\.io(?:\/[A-Za-z0-9/_?=&.%#-]*)?)$/.exec(t);
  return m ? 'https://' + m[1] : null;
}

function ctaHref(u: string): string {
  const abs = safeCtaUrl(u)!;
  try {
    const url = new URL(abs);
    if (url.pathname === '/' || url.pathname === '') return SITE_URL + '/places';
  } catch { /* ignore */ }
  return abs;
}

/**
 * Designer's announcement email (14-announcements/email/announcement-email.html) with Legal's footer
 * (Dec 30, 2026), in this order: "This is a marketing email from Rhome." / "Stop marketing email from Rhome"
 * (link to /invite-optout) / "Always Rhome Inc., {POSTAL_ADDRESS}" / "Account and security emails will still be sent."
 * Dark mode: the unsubscribe link is #FF8A7E.
 */
export function buildEmail(a: Announcement, token: string, supabaseUrl: string, postal = POSTAL_ADDRESS) {
  const unsub = unsubscribeUrl(token);
  const cta = a.cta_label && a.cta_url ? safeCtaUrl(a.cta_url) : null;
  const img = a.image_url && /^https:\/\//.test(a.image_url) ? a.image_url : null;
  const title = escapeHtml(a.title);
  const preheader = escapeHtml(markdownToText(a.body_markdown).replace(/\s+/g, ' ').trim().slice(0, 120));
  const bodyHtml = markdownToHtml(a.body_markdown).replace(/<p>/g, '<p style="margin:0 0 12px 0">').replace(/<a /g, '<a style="color:#C62F28" ');
  const html = `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${title}</title>
<style>
  @media only screen and (max-width: 620px) {
    .container { width: 100% !important; }
    .px { padding-left: 20px !important; padding-right: 20px !important; }
    .hero { font-size: 26px !important; line-height: 32px !important; }
  }
  @media (prefers-color-scheme: dark) {
    .bg { background: #1C1C1E !important; }
    .card { background: #2C2C2E !important; }
    .ink, .ink a { color: #F2F3F5 !important; }
    .body-text { color: #D9DCE1 !important; }
    .muted, .muted a { color: #C7CBD1 !important; }
    .rule { border-top-color: #48484A !important; }
    .logo-plate { background: #FFFFFF !important; }
    .unsub, .muted a.unsub { color: #FF8A7E !important; }
  }
  [data-ogsc] .ink, [data-ogsc] .ink a { color: #F2F3F5 !important; }
  [data-ogsc] .body-text { color: #D9DCE1 !important; }
  [data-ogsc] .muted, [data-ogsc] .muted a { color: #C7CBD1 !important; }
  [data-ogsc] .unsub, [data-ogsc] .muted a.unsub { color: #FF8A7E !important; }
  [data-ogsb] .card { background: #2C2C2E !important; }
  [data-ogsb] .bg { background: #1C1C1E !important; }
</style>
</head>
<body class="bg" style="margin:0;padding:0;background:#F2F3F5;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#F2F3F5;">${preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="bg" style="background:#F2F3F5;">
  <tr>
    <td align="center" style="padding:24px 12px;">
      <!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="container card" style="width:100%;max-width:600px;background:#FFFFFF;border-radius:16px;">
        <tr>
          <td class="px" style="padding:28px 32px 8px 32px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
              <td class="logo-plate" style="background:#FFFFFF;border-radius:8px;padding:4px 6px;">
                <img src="${EMAIL_LOGO_URL}" width="132" alt="Rhome" style="display:block;width:132px;height:auto;border:0;font-family:Arial,Helvetica,sans-serif;font-size:20px;font-weight:bold;color:#111111;">
              </td>
            </tr></table>
          </td>
        </tr>${img ? `
        <tr>
          <td class="px" style="padding:16px 32px 0 32px;">
            <img src="${escapeHtml(img)}" width="536" alt="" style="display:block;width:100%;max-width:536px;height:auto;border:0;border-radius:12px;">
          </td>
        </tr>` : ''}
        <tr>
          <td class="px ink" style="padding:24px 32px 0 32px;font-family:Arial,Helvetica,sans-serif;font-size:30px;line-height:36px;font-weight:bold;color:#111111;">
            <h1 class="hero ink" style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:30px;line-height:36px;font-weight:bold;color:#111111;">${a.is_test ? '[Test] ' : ''}${title}</h1>
          </td>
        </tr>
        <tr>
          <td class="px body-text" style="padding:14px 32px 0 32px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:25px;color:#3C4043;">
            ${bodyHtml}
          </td>
        </tr>${cta ? `
        <tr>
          <td class="px" style="padding:24px 32px 32px 32px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td align="center" bgcolor="#FF5A4A" style="background:#FF5A4A;border-radius:999px;mso-padding-alt:15px 28px;">
                  <a href="${escapeHtml(cta)}" target="_blank" style="display:inline-block;padding:15px 28px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:22px;font-weight:bold;color:#111111;text-decoration:none;border-radius:999px;">${escapeHtml(a.cta_label!)}</a>
                </td>
              </tr>
            </table>
          </td>
        </tr>` : `
        <tr><td style="padding:0 0 32px 0;font-size:0;line-height:0;">&nbsp;</td></tr>`}
        <tr>
          <td class="px" style="padding:0 32px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
              <td class="rule" style="border-top:1px solid #E1E3E7;font-size:0;line-height:0;">&nbsp;</td>
            </tr></table>
          </td>
        </tr>
        <tr>
          <td class="px muted" style="padding:18px 32px 28px 32px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:21px;color:#55595E;">
            This is a marketing email from Rhome.<br>
            <a class="unsub" href="${INVITE_OPTOUT_URL}" target="_blank" style="color:#C62F28;text-decoration:underline;font-weight:bold;">Stop marketing email from Rhome</a><br>
            ${escapeHtml(COMPANY_NAME)}, ${escapeHtml(postal)}<br>
            Account and security emails will still be sent.
          </td>
        </tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td>
  </tr>
</table>
</body>
</html>`;
  const footerText = [
    '', '--',
    'This is a marketing email from Rhome.',
    'Stop marketing email from Rhome: ' + INVITE_OPTOUT_URL,
    COMPANY_NAME + ', ' + postal,
    'Account and security emails will still be sent.',
  ].join('\n');
  return {
    from: ANNOUNCEMENT_FROM,
    subject: (a.is_test ? '[Test] ' : '') + a.title,
    html,
    text: markdownToText(a.body_markdown) + (cta ? '\n\n' + a.cta_label + ': ' + cta : '') + '\n' + footerText,
    headers: {
      'List-Unsubscribe': '<' + oneClickUrl(supabaseUrl, token) + '>, <' + unsub + '>',
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  };
}

/** Marketing texts may only go out 9:00 AM to 7:59 PM America/New_York. */
export function inSmsSendWindow(nowMs: number): boolean {
  const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' })
    .formatToParts(new Date(nowMs)).find((p) => p.type === 'hour')?.value ?? '0');
  return h >= 9 && h < 20;
}

export function buildSms(a: Announcement): string {
  const body = markdownToText(a.body_markdown).replace(/\s+/g, ' ').trim();
  const head = 'Rhome: ' + a.title + '. ';
  const tail = ' Reply STOP to opt out.';
  return (head + body).slice(0, Math.max(0, 320 - tail.length)) + tail;
}

export function smsEnabled(env: Env): boolean {
  return (env.ANNOUNCEMENT_SMS_ENABLED ?? 'false').toLowerCase() === 'true';
}

type FetchLike = (url: string, init?: any) => Promise<{ ok: boolean; status: number; json(): Promise<any>; text(): Promise<string> }>;

export interface Deps {
  store: Store;
  env: Env;
  fetch: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  log?: (msg: string, extra?: Record<string, unknown>) => void;
  now?: () => number;
  /** Test-only override of POSTAL_ADDRESS. Production uses the constant. */
  postalAddress?: string;
}

export interface RunResult {
  ok: boolean;
  status: string;
  processed: Record<string, number>;
  sent: Record<string, number>;
  skipped: Record<string, number>;
  failed: Record<string, number>;
  remaining: number;
  notes: string[];
}

const bump = (m: Record<string, number>, k: string, n = 1) => { m[k] = (m[k] ?? 0) + n; };

/**
 * Processes queued deliveries for one announcement. Safe to call repeatedly:
 * deliveries are claimed atomically, finished rows are never re-claimed, and each
 * Resend batch carries an Idempotency-Key derived from the delivery ids.
 */
export async function processAnnouncement(announcementId: string, deps: Deps, maxBatches = 20): Promise<RunResult> {
  const { store, env } = deps;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const log = deps.log ?? (() => {});
  const res: RunResult = { ok: true, status: 'ok', processed: {}, sent: {}, skipped: {}, failed: {}, remaining: 0, notes: [] };

  const a = await store.getAnnouncement(announcementId);
  if (!a) return { ...res, ok: false, status: 'not_found' };
  if (a.status !== 'sending') return { ...res, ok: false, status: 'not_sending', notes: ['announcement is ' + a.status] };

  const supabaseUrl = env.SUPABASE_URL ?? '';
  let lastResendAt = 0;

  const finishAll = async (ds: Delivery[], patch: DeliveryPatch, bucket: 'sent' | 'skipped' | 'failed') => {
    for (const d of ds) {
      await store.finish(d.id, patch);
      bump(res[bucket], d.channel);
    }
  };

  const loadContext = async (ds: Delivery[]) => {
    const ids = [...new Set(ds.map((d) => d.user_id))];
    const [recips, prefs] = await Promise.all([store.getRecipients(ids), store.ensurePrefs(ids)]);
    return {
      r: new Map(recips.map((x) => [x.id, x])),
      p: new Map(prefs.map((x) => [x.user_id, x])),
    };
  };

  let channelFlags = { emailReady: true, smsEnabled: true };
  if (store.getChannelFlags) {
    try {
      channelFlags = await store.getChannelFlags();
    } catch {
      channelFlags = { emailReady: false, smsEnabled: false };
    }
  }

  let hold = false;
  for (let batch = 0; batch < maxBatches && !hold; batch++) {
    let claimedAny = false;

    // ---- in-app
    if (a.channels.includes('in_app')) {
      const ds = await store.claim(a.id, 'in_app', CLAIM_BATCH);
      if (ds.length) {
        claimedAny = true;
        const { r } = await loadContext(ds);
        for (const d of ds) {
          bump(res.processed, 'in_app');
          const reason = recipientSkipReason(r.get(d.user_id), a.is_test);
          if (reason) { await finishAll([d], { status: 'skipped', skip_reason: reason }, 'skipped'); continue; }
          try {
            const nid = await store.insertNotification(d.user_id, a);
            await finishAll([d], { status: 'sent', notification_id: nid }, 'sent');
          } catch (e) {
            await retryOrFail(store, d, String(e), res);
          }
        }
      }
    }

    // ---- email
    if (a.channels.includes('email') && !channelFlags.emailReady) {
      res.notes.push('EMAIL_FLAG_OFF');
    } else if (a.channels.includes('email')) {
      const ds = await store.claim(a.id, 'email', RESEND_BATCH_MAX);
      if (ds.length) {
        claimedAny = true;
        ds.forEach(() => bump(res.processed, 'email'));
        if (!postalAddressReady(deps.postalAddress ?? POSTAL_ADDRESS)) {
          // Not a failure: release back to queued so it can go out once the address is set.
          for (const d of ds) await store.finish(d.id, { status: 'queued', last_error: 'ADDRESS_PENDING' });
          res.notes.push('ADDRESS_PENDING');
          res.ok = false;
          res.status = 'ADDRESS_PENDING';
          hold = true;
        } else if (!env.RESEND_API_KEY) {
          for (const d of ds) await store.finish(d.id, { status: 'queued', last_error: 'RESEND_API_KEY missing' });
          res.notes.push('email_not_configured');
          hold = true;
        } else {
          const { r, p } = await loadContext(ds);
          const sendable: { d: Delivery; email: string; token: string }[] = [];
          let optOutUnavailable = false;
          for (const d of ds) {
            const rc = r.get(d.user_id);
            const pr = p.get(d.user_id);
            let reason = recipientSkipReason(rc, a.is_test);
            if (!reason && (!rc?.email)) reason = 'no_email';
            if (!reason && pr && (!pr.email_marketing || pr.unsubscribed_at)) reason = 'unsubscribed';
            if (!reason && rc?.email) {
              const o = await store.marketingOptOut(rc.email);
              if (o === 'missing' || o === 'error') {
                // Fail closed for marketing email.
                optOutUnavailable = true;
                reason = '__hold__';
              } else if (o === true) {
                reason = 'marketing_opt_out';
              }
            }
            if (reason === '__hold__') {
              await store.finish(d.id, { status: 'queued', last_error: 'OPTOUT_CHECK_UNAVAILABLE' });
            } else if (reason) {
              await finishAll([d], { status: 'skipped', skip_reason: reason }, 'skipped');
            } else {
              sendable.push({ d, email: rc!.email!, token: pr!.unsubscribe_token });
            }
          }
          if (optOutUnavailable) {
            log('marketing opt-out check unavailable (' + MARKETING_OPTOUT_RPC + '); marketing email held, nothing sent');
            res.notes.push('OPTOUT_CHECK_UNAVAILABLE');
            hold = true;
          }
          if (sendable.length) {
            const gap = RESEND_MIN_REQUEST_GAP_MS - ((deps.now ?? Date.now)() - lastResendAt);
            if (lastResendAt && gap > 0) await sleep(gap);
            lastResendAt = (deps.now ?? Date.now)();
            const payload = sendable.map((s) => ({ to: [s.email], ...buildEmail(a, s.token, supabaseUrl, deps.postalAddress ?? POSTAL_ADDRESS) }));
            const idem = 'announcement-' + a.id + '-' + (await sha256Hex(sendable.map((s) => s.d.id + ':' + s.d.attempts).sort().join('.')));
            let resp: Awaited<ReturnType<FetchLike>> | null = null;
            try {
              resp = await deps.fetch('https://api.resend.com/emails/batch', {
                method: 'POST',
                headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json', 'Idempotency-Key': idem },
                body: JSON.stringify(payload),
              });
            } catch (e) {
              resp = null;
              log('resend request error', { error: String(e) });
            }
            if (resp && resp.ok) {
              const body = await resp.json().catch(() => ({}));
              const ids: { id?: string }[] = Array.isArray(body?.data) ? body.data : [];
              for (let i = 0; i < sendable.length; i++) {
                await finishAll([sendable[i].d], { status: 'sent', provider_id: ids[i]?.id ?? null }, 'sent');
              }
            } else if (!resp || resp.status === 429 || resp.status >= 500) {
              const retryAfter = resp?.status === 429 ? 1000 : 0;
              if (retryAfter) await sleep(retryAfter);
              for (const s of sendable) await retryOrFail(store, s.d, 'resend_' + (resp?.status ?? 'network'), res, true);
              hold = true; // stop this run; a later invocation retries
            } else {
              const txt = await resp.text().catch(() => '');
              for (const s of sendable) await finishAll([s.d], { status: 'failed', last_error: ('resend_' + resp!.status + ' ' + txt).slice(0, 300) }, 'failed');
            }
          }
        }
      }
    }

    // ---- push (Expo), only to users who have a token
    if (a.channels.includes('push')) {
      const ds = await store.claim(a.id, 'push', EXPO_PUSH_BATCH_MAX);
      if (ds.length) {
        claimedAny = true;
        const { r, p: pushPrefs } = await loadContext(ds);
        const tokens = await store.getPushTokens([...new Set(ds.map((d) => d.user_id))]);
        const byUser = new Map<string, string[]>();
        for (const t of tokens) byUser.set(t.user_id, [...(byUser.get(t.user_id) ?? []), t.token]);
        const msgs: any[] = [];
        const owners: Delivery[] = [];
        for (const d of ds) {
          bump(res.processed, 'push');
          const reason = recipientSkipReason(r.get(d.user_id), a.is_test);
          const tk = byUser.get(d.user_id) ?? [];
          if (reason) { await finishAll([d], { status: 'skipped', skip_reason: reason }, 'skipped'); continue; }
          // Legal (Dec 30, 2026): marketing push is opt-in. OS permission alone is not consent.
          if (pushPrefs.get(d.user_id)?.push_marketing !== true) { await finishAll([d], { status: 'skipped', skip_reason: 'no_push_consent' }, 'skipped'); continue; }
          if (!tk.length) { await finishAll([d], { status: 'skipped', skip_reason: 'no_tokens' }, 'skipped'); continue; }
          for (const to of tk) msgs.push({ to, title: a.title, body: announcementPlainText(a.body_markdown).slice(0, 240), data: { type: 'announcement', announcementId: a.id }, sound: 'default' });
          owners.push(d);
        }
        if (msgs.length) {
          let resp: Awaited<ReturnType<FetchLike>> | null = null;
          try {
            resp = await deps.fetch('https://exp.host/--/api/v2/push/send', {
              method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(msgs),
            });
          } catch { resp = null; }
          if (resp && resp.ok) {
            const body = await resp.json().catch(() => ({}));
            const tickets: any[] = Array.isArray(body?.data) ? body.data : [];
            let k = 0;
            for (const d of owners) {
              const n = (byUser.get(d.user_id) ?? []).length;
              const mine = tickets.slice(k, k + n); k += n;
              const okTicket = mine.find((t) => t?.status === 'ok');
              if (okTicket || !tickets.length) await finishAll([d], { status: 'sent', provider_id: okTicket?.id ?? null }, 'sent');
              else await finishAll([d], { status: 'failed', last_error: String(mine[0]?.details?.error ?? 'push_error') }, 'failed');
            }
          } else {
            for (const d of owners) await retryOrFail(store, d, 'expo_' + (resp?.status ?? 'network'), res, true);
            hold = true;
          }
        }
      }
    }

    // ---- sms (Phase B, disabled by default). Behind ANNOUNCEMENT_SMS_ENABLED.
    // TODO(CTO-246 SMS): inbound STOP/HELP handling is a Twilio webhook, also behind the SMS flag. Not built yet.
    // TODO(CTO-246 SMS): drain public.marketing_sms_outbox welcome texts (SMS_WELCOME_TEXT) under the same flag and window.
    if (a.channels.includes('sms') && !channelFlags.smsEnabled) {
      res.notes.push('SMS_FLAG_OFF');
    } else if (a.channels.includes('sms')) {
      const ds = await store.claim(a.id, 'sms', CLAIM_BATCH);
      if (ds.length) {
        claimedAny = true;
        ds.forEach(() => bump(res.processed, 'sms'));
        if (!smsEnabled(env)) {
          await finishAll(ds, { status: 'skipped', skip_reason: 'sms_disabled' }, 'skipped');
        } else if (!inSmsSendWindow((deps.now ?? Date.now)())) {
          // Outside 9 AM - 8 PM America/New_York: leave queued for a later run inside the window.
          await finishAll(ds, { status: 'queued', last_error: 'deferred_quiet_hours' }, 'skipped');
          res.notes.push('SMS_DEFERRED_QUIET_HOURS');
          hold = true;
        } else {
          const { r, p } = await loadContext(ds);
          for (const d of ds) {
            const pr = p.get(d.user_id);
            let reason = recipientSkipReason(r.get(d.user_id), a.is_test);
            // Consent is checked at send time: opted in, consent recorded, and consent given for this same number.
            if (!reason && (!pr || !pr.sms_marketing || !pr.sms_consent_at || !pr.sms_consent_text_version)) reason = 'no_sms_consent';
            if (!reason && pr?.sms_consent_phone && pr.sms_consent_phone !== pr.sms_phone) reason = 'no_sms_consent';
            if (!reason && !pr?.sms_phone) reason = 'no_phone_on_file';
            if (reason) { await finishAll([d], { status: 'skipped', skip_reason: reason }, 'skipped'); continue; }
            const sid = env.TWILIO_ACCOUNT_SID, tok = env.TWILIO_AUTH_TOKEN, from = env.TWILIO_FROM_NUMBER;
            if (!sid || !tok || !from) { await finishAll([d], { status: 'skipped', skip_reason: 'sms_not_configured' }, 'skipped'); continue; }
            let resp: Awaited<ReturnType<FetchLike>> | null = null;
            try {
              resp = await deps.fetch('https://api.twilio.com/2010-04-01/Accounts/' + sid + '/Messages.json', {
                method: 'POST',
                headers: { Authorization: 'Basic ' + btoa(sid + ':' + tok), 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({ To: pr!.sms_phone!, From: from, Body: buildSms(a) }).toString(),
              });
            } catch { resp = null; }
            if (resp && resp.ok) {
              const b = await resp.json().catch(() => ({}));
              await finishAll([d], { status: 'sent', provider_id: b?.sid ?? null }, 'sent');
            } else {
              await retryOrFail(store, d, 'twilio_' + (resp?.status ?? 'network'), res, true);
            }
          }
        }
      }
    }

    if (!claimedAny) break;
  }

  await store.refreshCounts(a.id);
  res.remaining = await store.countOpen(a.id);
  const cur = await store.getAnnouncement(a.id);
  if (res.remaining === 0 && cur?.status === 'sending') {
    await store.markSent(a.id);
    res.status = res.status === 'ok' ? 'sent' : res.status;
  } else if (res.remaining > 0 && res.status === 'ok') {
    res.status = 'sending';
  }
  res.notes = [...new Set(res.notes)];
  return res;
}

async function retryOrFail(store: Store, d: Delivery, err: string, res: RunResult, requeue = false) {
  if (requeue && d.attempts < MAX_ATTEMPTS) {
    await store.finish(d.id, { status: 'queued', last_error: err.slice(0, 300) });
  } else if (!requeue && d.attempts < MAX_ATTEMPTS) {
    await store.finish(d.id, { status: 'queued', last_error: err.slice(0, 300) });
  } else {
    await store.finish(d.id, { status: 'failed', last_error: err.slice(0, 300) });
    bump(res.failed, d.channel);
  }
}

export async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
