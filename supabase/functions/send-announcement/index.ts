// @ts-nocheck -- Deno Edge Function; type-checked with deno check instead (keeps the app tsc baseline).
// send-announcement (CTO-246). NOT DEPLOYED.
// Processes the queued deliveries of ONE announcement that a super admin already moved to
// 'sending' via admin_send_announcement. Nothing calls this automatically.
//
// Callers:
//   POST { announcement_id }  with a super-admin user JWT, or the service-role key.
//   POST ?t=<unsubscribe token>  (RFC 8058 one-click from mail clients; no auth, same response always).
// Deploy with verify_jwt = false because one-click POSTs carry no JWT; auth is checked below.
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY, RESEND_API_KEY.
// Flags: ANNOUNCEMENT_SMS_ENABLED (default false).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { aalFromJwt } from '../_shared/adminTicketReply.ts';
import {
  processAnnouncement, MARKETING_OPTOUT_RPC,
  type Store, type Channel, type DeliveryPatch, type Announcement, type Recipient,
} from '../_shared/announcementSender.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

function timingSafeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function authorize(req: Request, admin: any): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const bearer = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!bearer) return { ok: false, status: 401, error: 'unauthorized' };
  if (timingSafeEqual(bearer, SERVICE_KEY)) return { ok: true };
  const { data, error } = await admin.auth.getUser(bearer);
  const uid = data?.user?.id;
  if (error || !uid) return { ok: false, status: 401, error: 'unauthorized' };
  const { data: row } = await admin.from('admin_users').select('role').eq('user_id', uid).maybeSingle();
  const role = row?.role === 'admin' ? 'super_admin' : row?.role;
  if (role !== 'super_admin') return { ok: false, status: 403, error: 'forbidden' };
  // Same MFA rule as require_admin_role: if MFA is enrolled, the session must be aal2. Fail closed.
  try {
    const { data: u, error: uErr } = await admin.auth.admin.getUserById(uid);
    if (uErr || !u?.user) return { ok: false, status: 500, error: 'auth_check_failed' };
    const enrolled = (((u.user as any).factors ?? []) as any[]).some((f) => f.status === 'verified');
    if (enrolled && (aalFromJwt(bearer) ?? 'aal1') !== 'aal2') return { ok: false, status: 403, error: 'mfa_required' };
  } catch {
    return { ok: false, status: 500, error: 'auth_check_failed' };
  }
  return { ok: true };
}

function makeStore(admin: any): Store {
  return {
    async getAnnouncement(id) {
      const { data } = await admin.from('announcements').select('*').eq('id', id).maybeSingle();
      return (data as Announcement) ?? null;
    },
    async claim(announcementId, channel: Channel, limit) {
      const { data, error } = await admin.rpc('announcement_worker_claim', { p_id: announcementId, p_channel: channel, p_limit: limit });
      if (error) throw new Error('claim failed: ' + error.message);
      return data ?? [];
    },
    async finish(deliveryId, patch: DeliveryPatch) {
      const upd: Record<string, unknown> = { ...patch, updated_at: new Date().toISOString() };
      if (patch.status === 'sent') upd.sent_at = new Date().toISOString();
      const { error } = await admin.from('announcement_deliveries').update(upd).eq('id', deliveryId).eq('status', 'processing');
      if (error) throw new Error('finish failed: ' + error.message);
    },
    async getRecipients(ids) {
      if (!ids.length) return [];
      const { data } = await admin.from('users')
        .select('id,email,role,is_deleted,purged_at,account_restricted,status').in('id', ids);
      const out: Recipient[] = [];
      for (const u of data ?? []) {
        const { data: a, error } = await admin.auth.admin.getUserById(u.id);
        if (error || !a?.user) {
          // Auth row missing or unreadable: treat as deleted (fail closed).
          out.push({ ...u, auth_deleted_at: new Date(0).toISOString() });
        } else {
          out.push({ ...u, auth_deleted_at: (a.user as any).deleted_at ?? null, auth_banned_until: (a.user as any).banned_until ?? null });
        }
      }
      return out;
    },
    async ensurePrefs(ids) {
      if (!ids.length) return [];
      const { data, error } = await admin.rpc('announcement_worker_ensure_prefs', { p_users: ids });
      if (error) throw new Error('prefs failed: ' + error.message);
      return data ?? [];
    },
    async getPushTokens(ids) {
      if (!ids.length) return [];
      const { data } = await admin.from('push_tokens').select('user_id,token').in('user_id', ids);
      return data ?? [];
    },
    async insertNotification(_userId, _a) {
      throw new Error('use insertNotificationFor');
    },
    async marketingOptOut(email) {
      const { data, error } = await admin.rpc(MARKETING_OPTOUT_RPC, { email });
      if (error) {
        const code = String(error.code ?? '');
        if (code === 'PGRST202' || code === '42883' || /could not find the function|does not exist/i.test(error.message ?? '')) return 'missing';
        return 'error';
      }
      return data === true;
    },
    async countOpen(id) {
      const { count } = await admin.from('announcement_deliveries').select('id', { count: 'exact', head: true })
        .eq('announcement_id', id).in('status', ['queued', 'processing']);
      return count ?? 0;
    },
    async markSent(id) {
      await admin.rpc('announcement_worker_finish', { p_id: id });
    },
    async refreshCounts(id) {
      // Counts are refreshed by announcement_worker_finish; recompute here through the same function
      // is not possible without marking sent, so compute directly.
      const { data } = await admin.from('announcement_deliveries').select('status').eq('announcement_id', id);
      const rows: { status: string }[] = data ?? [];
      const c = (f: (s: string) => boolean) => rows.filter((r) => f(r.status)).length;
      await admin.from('announcements').update({
        queued_count: c((s) => s === 'queued' || s === 'processing'),
        sent_count: c((s) => s === 'sent'),
        failed_count: c((s) => s === 'failed'),
        skipped_count: c((s) => s === 'skipped' || s === 'cancelled'),
        updated_at: new Date().toISOString(),
      }).eq('id', id);
    },
    async getChannelFlags() {
      const { data, error } = await admin
        .from('app_feature_flags')
        .select('key,value_type,value')
        .in('key', ['announcement_email_ready', 'announcement_sms_enabled']);
      if (error || !Array.isArray(data)) return { emailReady: false, smsEnabled: false };
      const isOn = (k: string) => data.some((r: any) => r.key === k && r.value_type === 'boolean' && r.value === true);
      return { emailReady: isOn('announcement_email_ready'), smsEnabled: isOn('announcement_sms_enabled') };
    },
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405);
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const url = new URL(req.url);

  // RFC 8058 one-click unsubscribe. Always the same response.
  const token = url.searchParams.get('t');
  if (token !== null) {
    try { await admin.rpc('unsubscribe_by_token', { token }); } catch { /* same response */ }
    return json({ ok: true, status: 'unsubscribed' });
  }

  const auth = await authorize(req, admin);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);

  let body: any = {};
  try { body = await req.json(); } catch { body = {}; }
  const id = typeof body?.announcement_id === 'string' ? body.announcement_id : '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ ok: false, error: 'invalid_announcement_id' }, 400);

  const store = makeStore(admin);
  // in-app notifications go through the idempotent worker RPC keyed by delivery id
  const deliveryByUser = new Map<string, string>();
  const origClaim = store.claim.bind(store);
  store.claim = async (aid, ch, limit) => {
    const rows = await origClaim(aid, ch, limit);
    if (ch === 'in_app') for (const r of rows) deliveryByUser.set(r.user_id, r.id);
    return rows;
  };
  store.insertNotification = async (userId) => {
    const did = deliveryByUser.get(userId);
    if (!did) throw new Error('delivery not claimed');
    const { data, error } = await admin.rpc('announcement_worker_notify', { p_delivery: did });
    if (error) throw new Error('notify failed: ' + error.message);
    return data ?? null;
  };

  try {
    const result = await processAnnouncement(id, {
      store,
      env: {
        RESEND_API_KEY: Deno.env.get('RESEND_API_KEY') ?? '',
        ANNOUNCEMENT_SMS_ENABLED: Deno.env.get('ANNOUNCEMENT_SMS_ENABLED') ?? 'false',
        SUPABASE_URL,
      },
      fetch: (u, init) => fetch(u, init),
      log: (m, extra) => console.warn('[send-announcement] ' + m, extra ?? ''),
    });
    return json(result, result.status === 'not_found' ? 404 : 200);
  } catch (e) {
    console.error('[send-announcement] error', String(e));
    return json({ ok: false, error: 'internal_error' }, 500);
  }
});
