// DRAFT (not deployed). Rewrite of send-group-invite for the live groups model (groups / group_members / group_invites /
// group_invite_codes + RPCs). The deployed v18 checked `preformed_groups.group_lead_id`, so it refused every real group, took the
// recipient address from the request body (an open email/SMS relay) and linked to a rhome.app URL that does not exist.
// New behaviour:
//  - caller (JWT) must be the inviter on a pending `group_invites` row (readable to them by RLS) and an ACTIVE member of that group;
//  - the recipient email/phone is read from that DB row, never from the request body;
//  - the link carries the group's shareable join code (group_invite_codes, enabled) -> /groups/accept?code=CODE, which the app
//    already redeems through the join_group_by_code RPC (capacity, archived and verified-email checks live there);
//  - max 20 invites / 24h per caller; delivery_status becomes 'sent' or 'failed'.
// Secrets used if present: RESEND_API_KEY, TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_FROM_NUMBER; SITE_URL (default: preview host).
// Deploy with verify_jwt = true. Request body: { inviteId: string }
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { notifyUser } from '../_shared/pushNotifications.ts';
import { eitherRestricted } from '../_shared/restricted.ts';
import { displayNameOf, NAME_COLUMNS } from '../_shared/displayName.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: cors });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^\+?[0-9][0-9\s().-]{6,18}$/;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  let resolvedAdmin: ReturnType<typeof createClient> | null = null;
  let resolvedInviteId: string | null = null;
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Unauthorized' }, 401);
    const url = Deno.env.get('SUPABASE_URL')!;
    const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authHeader } } });
    const { data: { user: caller } } = await asUser.auth.getUser();
    if (!caller) return json({ error: 'Unauthorized' }, 401);

    const { inviteId } = await req.json().catch(() => ({}));
    if (!inviteId || typeof inviteId !== 'string') return json({ error: 'inviteId required' }, 400);

    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    resolvedAdmin = admin;
    resolvedInviteId = inviteId;
    const { data: invite } = await admin.from('group_invites')
      .select('id, group_id, inviter_id, invitee_id, invite_email, invite_phone, is_couple, status')
      .eq('id', inviteId).maybeSingle();
    if (!invite || invite.inviter_id !== caller.id || invite.status !== 'pending') return json({ error: 'Invite not found' }, 404);
    // Paused accounts (e.g. under 18) neither send invites nor receive them (draft 17/20 policy, enforced here for the service role).
    if (await eitherRestricted(admin, caller.id, invite.invitee_id)) return json({ error: 'This action is not available.' }, 403);

    const { data: member } = await admin.from('group_members').select('id')
      .eq('group_id', invite.group_id).eq('user_id', caller.id).eq('status', 'active').maybeSingle();
    if (!member) return json({ error: 'Not authorized to send invites for this group' }, 403);

    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { count } = await admin.from('group_invites').select('id', { count: 'exact', head: true })
      .eq('inviter_id', caller.id).gte('created_at', since);
    if ((count ?? 0) > 20) return json({ error: 'Invite limit reached for today. Try again tomorrow.' }, 429);

    const { data: codeRow } = await admin.from('group_invite_codes').select('code, enabled').eq('group_id', invite.group_id).maybeSingle();
    if (!codeRow?.code || !codeRow.enabled) return json({ error: 'The group invite link is turned off. Turn it on first.' }, 409);

    const { data: group } = await admin.from('groups').select('name').eq('id', invite.group_id).maybeSingle();
    const { data: inviterRow } = await admin.from('users').select(NAME_COLUMNS).eq('id', caller.id).maybeSingle();
    const inviterName = displayNameOf(inviterRow, 'Someone');   // outside invitees see "First L.", never the full name (Elon decision 3)
    const groupName = group?.name || 'a group';
    const site = (Deno.env.get('SITE_URL') || 'https://rhomeapp.io').replace(/\/$/, '');
    const joinLink = `${site}/groups/accept?code=${encodeURIComponent(codeRow.code)}`;

    let delivered = false;
    let failureReason: string | null = null;
    if (invite.invite_email && EMAIL_RE.test(invite.invite_email)) {
      const resendKey = Deno.env.get('RESEND_API_KEY');
      if (!resendKey) {
        failureReason = 'RESEND_API_KEY not configured';
        console.warn('[send-group-invite] RESEND_API_KEY missing for invite', invite.id);
      } else {
        const r = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${resendKey}` },
          body: JSON.stringify({
            from: 'Rhome <hello@rhomeapp.io>',
            to: invite.invite_email,
            subject: `${inviterName} invited you to a roommate group on Rhome`,
            html: `<div style="font-family:-apple-system,sans-serif;max-width:480px;margin:0 auto;padding:32px">
              <h2 style="color:#333">You're invited</h2>
              <p>${esc(inviterName)} invited you to join <strong>${esc(groupName)}</strong> on Rhome.</p>
              <a href="${esc(joinLink)}" style="display:inline-block;background:#ff6b5b;color:#fff;padding:14px 28px;border-radius:12px;text-decoration:none;font-weight:600;margin:16px 0">Join the group</a>
              <p style="color:#666;font-size:13px">Or enter this invite code in the app: <strong>${esc(codeRow.code)}</strong></p>
              <p style="color:#888;font-size:12px">If you don't know ${esc(inviterName)}, ignore this email.</p></div>`,
          }),
        });
        if (!r.ok) {
          failureReason = `Resend HTTP ${r.status}`;
          console.error('[send-group-invite] Resend failed', r.status, invite.id);
        }
        delivered = r.ok;
      }
    }
    if (invite.invite_phone && PHONE_RE.test(invite.invite_phone)) {
      const sid = Deno.env.get('TWILIO_ACCOUNT_SID'), tok = Deno.env.get('TWILIO_AUTH_TOKEN'), from = Deno.env.get('TWILIO_FROM_NUMBER');
      if (!sid || !tok || !from) {
        failureReason = failureReason || 'Twilio not configured';
      } else {
        const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
          method: 'POST',
          headers: { Authorization: `Basic ${btoa(`${sid}:${tok}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ To: invite.invite_phone, From: from, Body: `${inviterName} invited you to a roommate group on Rhome. Join: ${joinLink}` }).toString(),
        });
        if (!r.ok) {
          failureReason = failureReason || `Twilio HTTP ${r.status}`;
          console.error('[send-group-invite] Twilio failed', r.status, invite.id);
        }
        delivered = delivered || r.ok;
      }
    }

    await admin.from('group_invites').update({ delivery_status: delivered ? 'sent' : 'failed' }).eq('id', invite.id);

    if (invite.invitee_id) {
      await notifyUser(admin, invite.invitee_id, {
        type: 'group_invite', title: 'Group invite', body: `${inviterName} invited you to join "${groupName}"`,
        data: { groupId: invite.group_id, inviterId: caller.id },
      });
    }
    return json({ success: delivered, delivery_status: delivered ? 'sent' : 'failed', ...(failureReason && !delivered ? { reason: failureReason } : {}) }, delivered ? 200 : 502);
  } catch (e) {
    console.error('send-group-invite error', e);
    if (resolvedAdmin && resolvedInviteId) {
      try { await resolvedAdmin.from('group_invites').update({ delivery_status: 'failed' }).eq('id', resolvedInviteId).eq('delivery_status', 'pending'); } catch { /* ignore */ }
    }
    return json({ error: 'Failed to send invite' }, 500);
  }
});
