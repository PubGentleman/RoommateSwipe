// DRAFT (not deployed). Replaces send-push-notification. Fixes (security):
//  (1) any signed-in user could push ANY title/body to ANY user id;
//  (2) the DB-webhook branch ({type:'INSERT', table, record}) had NO authentication at all, so anyone on the internet could
//      forge a "new message" push from any sender to any match.
// New rules:
//  - Webhook branch: caller must present the service-role key as Bearer token OR the shared secret header
//    `x-webhook-secret` equal to env PUSH_WEBHOOK_SECRET, or (CTO-248) equal to the DB hook secret created by migration
//    20261231270000_message_push_triggers (checked via message_push_hook_secret_matches). Otherwise 401.
//    CTO-248 rules: sender never notified; blocks, messages preference, group mute, restricted accounts and a 60 s
//    per-conversation throttle are applied by message_push_claim_recipients; push only (no in-app notification row).
//  - Client branch (user JWT): only these templates, text is fixed server-side (client title/body ignored), and the caller must have a
//    real relationship with the recipient:
//       interest_received -> caller has an interest_cards row sender=caller, recipient=userId
//       interest_accepted / match -> caller and userId are the two sides of a match
//  - Shared helper fixed too: push_tokens has no is_active column live (the old filter made every push 'no_tokens').
// Keep verify_jwt = true (as deployed today). Anon-key JWTs pass the gateway, so the function itself decides: webhook branch needs the service-role key or PUSH_WEBHOOK_SECRET; client branch checks the user JWT. Use verify_jwt = false only if a DB webhook must send PUSH_WEBHOOK_SECRET instead of a JWT.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { notifyUser, sendPushToUser } from '../_shared/pushNotifications.ts';
import { displayNameOf, firstNameOf, NAME_COLUMNS } from '../_shared/displayName.ts';
import { collapseKey, groupConversationId, messagePushBody } from '../_shared/messagePushLogic.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-webhook-secret',
  'Content-Type': 'application/json',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: cors });

const CLIENT_TEMPLATES: Record<string, { title: string; body: string }> = {
  interest_received: { title: 'Someone likes you!', body: 'Open Rhome to see who sent you interest' },
  interest_accepted: { title: "It's a match!", body: 'You have a new match. Start chatting!' },
  match: { title: "It's a match!", body: 'You have a new match. Start chatting!' },
};

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(url, serviceKey);
    const bearer = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const secret = Deno.env.get('PUSH_WEBHOOK_SECRET') ?? '';
    const sentSecret = req.headers.get('x-webhook-secret') ?? '';
    const isServer = (!!bearer && timingSafeEqual(bearer, serviceKey)) || (!!secret && !!sentSecret && timingSafeEqual(sentSecret, secret));

    const payload = await req.json().catch(() => ({}));

    // ---------- client branch ----------
    if (payload && payload.userId && payload.type && !payload.record) {
      if (!bearer) return json({ error: 'Missing authorization' }, 401);
      const { data: { user }, error: authError } = isServer ? { data: { user: null }, error: null } : await admin.auth.getUser(bearer);
      if (!isServer && (authError || !user)) return json({ error: 'Unauthorized' }, 401);
      const recipient = String(payload.userId);

      if (isServer) {
        // trusted server caller may send any notification
        if (!payload.title || !payload.body) return json({ error: 'title and body required' }, 400);
        if (payload.pushOnly === true) {
          // the in-app notification row already exists (e.g. inserted by a database trigger): only deliver the push
          await sendPushToUser(admin, recipient, String(payload.type), { title: payload.title, body: payload.body, data: payload.data || {} });
        } else {
          await notifyUser(admin, recipient, { type: payload.type, title: payload.title, body: payload.body, data: payload.data || {} });
        }
        return json({ success: true });
      }

      // group-invites-1215: push for an in-app group invite / member suggestion. The notification row was written by the
      // invite_to_group / respond_to_group_suggestion / suggest_group_member RPC, so this only delivers the push, and only for a
      // pending row the caller created in the last 10 minutes. Text is built here, never taken from the client.
      if (payload.type === 'group_invite' || payload.type === 'group_suggestion') {
        if (recipient === user!.id) return json({ error: 'Not allowed' }, 403);
        const id = String(payload.data?.inviteId ?? payload.data?.suggestionId ?? '');
        if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'Not allowed' }, 403);
        const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
        const { data: caller } = await admin.from('users').select(NAME_COLUMNS).eq('id', user!.id).maybeSingle();
        const who = displayNameOf(caller, 'Someone');
        if (payload.type === 'group_invite') {
          const { data: inv } = await admin.from('group_invites').select('id, group_id, status, created_at')
            .eq('id', id).eq('inviter_id', user!.id).eq('invitee_id', recipient).eq('status', 'pending').gte('created_at', since).maybeSingle();
          if (!inv) return json({ error: 'Not allowed' }, 403);
          const { data: g } = await admin.from('groups').select('name').eq('id', inv.group_id).maybeSingle();
          await sendPushToUser(admin, recipient, 'group_invite', {
            title: 'Group invite', body: `${who} invited you to join "${g?.name || 'a group'}"`,
            data: { inviteId: inv.id, groupId: inv.group_id },
          });
        } else {
          const { data: sg } = await admin.from('group_member_suggestions').select('id, group_id, status, created_at')
            .eq('id', id).eq('suggester_id', user!.id).eq('status', 'pending').gte('created_at', since).maybeSingle();
          if (!sg) return json({ error: 'Not allowed' }, 403);
          const { data: adm } = await admin.from('group_members').select('user_id')
            .eq('group_id', sg.group_id).eq('user_id', recipient).eq('role', 'admin').eq('status', 'active').maybeSingle();
          if (!adm) return json({ error: 'Not allowed' }, 403);
          const { data: g } = await admin.from('groups').select('name').eq('id', sg.group_id).maybeSingle();
          await sendPushToUser(admin, recipient, 'group_suggestion', {
            title: 'New member suggestion', body: `${who} suggested someone for "${g?.name || 'your group'}"`,
            data: { suggestionId: sg.id, groupId: sg.group_id },
          });
        }
        return json({ success: true });
      }

      const tpl = CLIENT_TEMPLATES[String(payload.type)];
      if (!tpl) return json({ error: 'Notification type not allowed' }, 403);
      if (recipient === user!.id) return json({ error: 'Not allowed' }, 403);

      let related = false;
      if (payload.type === 'interest_received') {
        const { data } = await admin.from('interest_cards').select('id').eq('sender_id', user!.id).eq('recipient_id', recipient).limit(1);
        related = !!data?.length;
      } else {
        const { data } = await admin.from('matches').select('id')
          .or(`and(user_id_1.eq.${user!.id},user_id_2.eq.${recipient}),and(user_id_1.eq.${recipient},user_id_2.eq.${user!.id})`).limit(1);
        related = !!data?.length;
      }
      if (!related) return json({ error: 'Not allowed' }, 403);

      const data: Record<string, unknown> = {};
      if (typeof payload.data?.matchId === 'string' && /^[0-9a-f-]{36}$/i.test(payload.data.matchId)) data.matchId = payload.data.matchId;
      if (payload.type === 'interest_accepted' || payload.type === 'match') {
        // check_mutual_match() already inserts the in-app 'match' notification with other_user_id;
        // send push only here so /WebNotifications never gets a duplicate nameless row.
        await sendPushToUser(admin, recipient, String(payload.type), { title: tpl.title, body: tpl.body, data });
      } else {
        await notifyUser(admin, recipient, { type: String(payload.type), title: tpl.title, body: tpl.body, data });
      }
      return json({ success: true });
    }

    // ---------- webhook branch (DB trigger on messages / group_messages, CTO-248) ----------
    // Callers: service-role Bearer, x-webhook-secret = PUSH_WEBHOOK_SECRET, or x-webhook-secret = the random hook secret in
    // private.message_push_config (checked by message_push_hook_secret_matches, which never returns the secret).
    let hookOk = isServer;
    if (!hookOk && sentSecret) {
      const { data: match } = await admin.rpc('message_push_hook_secret_matches', { p_secret: sentSecret });
      hookOk = match === true;
    }
    if (!hookOk) return json({ error: 'Unauthorized' }, 401);
    const { type, record, table } = payload;
    if (type !== 'INSERT' || !record) return json({ ok: true, skipped: 'not an insert' });
    // Trust only record.id and table from the request. Everything else (sender, conversation, content, type) is re-read
    // from the database, so a forged body cannot change who a push appears to come from or what it says.
    const messageId = String(record.id ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(messageId)) return json({ ok: true, skipped: 'no message id' });
    if (table !== 'messages' && table !== 'group_messages') return json({ success: true, skipped: 'unknown table' });

    let row: any = null;
    if (table === 'messages') {
      const { data } = await admin.from('messages').select('id, match_id, sender_id, content, message_type, deleted_at').eq('id', messageId).maybeSingle();
      row = data;
    } else {
      const { data } = await admin.from('group_messages').select('id, group_id, sender_id, content, message_type, deleted_at').eq('id', messageId).maybeSingle();
      row = data;
    }
    if (!row) return json({ ok: true, skipped: 'message not found' });
    if (row.deleted_at) return json({ ok: true, skipped: 'deleted' });

    const senderId = String(row.sender_id ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(senderId)) return json({ ok: true, skipped: 'no sender' });
    const { data: sender } = await admin.from('users').select(NAME_COLUMNS).eq('id', senderId).maybeSingle();
    const firstName = firstNameOf(sender, 'Someone');

    const deliver = async (recipients: string[], kind: 'match' | 'group', conversationId: string, title: string, data: Record<string, unknown>) => {
      if (!recipients.length) return [] as string[];
      const { data: allowed, error } = await admin.rpc('message_push_claim_recipients', {
        p_kind: kind, p_conversation: conversationId, p_sender: senderId, p_recipients: recipients,
      });
      if (error) {
        console.error('[message-push] claim failed', error.message);
        return [] as string[];
      }
      const ids: string[] = Array.isArray(allowed) ? allowed : [];
      const results: Record<string, unknown>[] = [];
      for (const rid of ids) {
        const res = await sendPushToUser(admin, rid, 'message', {
          title,
          body: messagePushBody(firstName, row.content, row.message_type),
          data,
          channelId: 'messages',
          collapseId: collapseKey(kind, conversationId),
          threadId: collapseKey(kind, conversationId),
        });
        results.push({ recipient: rid, sent: res.sent, skipped: res.skipped });
      }
      // ids and counts only: never the message text
      console.log('[message-push]', JSON.stringify({ table, messageId, kind, conversationId, candidates: recipients.length, claimed: ids.length, results }));
      return ids;
    };

    if (table === 'messages') {
      const matchId = String(row.match_id ?? '');
      if (!/^[0-9a-f-]{36}$/i.test(matchId)) return json({ ok: true, skipped: 'no match' });
      const { data: match } = await admin.from('matches').select('user_id_1, user_id_2').eq('id', matchId).maybeSingle();
      if (!match || ![match.user_id_1, match.user_id_2].includes(senderId)) return json({ ok: true, skipped: 'sender not in match' });
      const recipientId = match.user_id_1 === senderId ? match.user_id_2 : match.user_id_1;
      const pushed = await deliver([recipientId], 'match', matchId, 'New message', { type: 'new_message', matchId, senderId });
      return json({ success: true, pushed: pushed.length });
    } else {
      const groupId = String(row.group_id ?? '');
      if (!/^[0-9a-f-]{36}$/i.test(groupId)) return json({ ok: true, skipped: 'no group' });
      const { data: members } = await admin.from('group_members').select('user_id').eq('group_id', groupId).eq('status', 'active').neq('user_id', senderId);
      if (!members?.length) return json({ ok: true, skipped: 'no recipients' });
      const { data: group } = await admin.from('groups').select('name, listing_address, listing_id, host_id, inquiry_status, type').eq('id', groupId).maybeSingle();
      const groupName = group?.name || group?.listing_address || 'Group chat';
      const pushed = await deliver(members.map((m: any) => m.user_id), 'group', groupId, groupName, {
        type: 'new_group_message', groupId, senderId, conversationId: groupConversationId(group, groupId),
      });
      return json({ success: true, pushed: pushed.length });
    }
    return json({ success: true, skipped: 'unknown table' });
  } catch (e) {
    console.error('push error', e);
    return json({ error: 'Internal error' }, 500);
  }
});
