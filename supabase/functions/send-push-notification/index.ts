// DRAFT (not deployed). Replaces send-push-notification. Fixes (security):
//  (1) any signed-in user could push ANY title/body to ANY user id;
//  (2) the DB-webhook branch ({type:'INSERT', table, record}) had NO authentication at all, so anyone on the internet could
//      forge a "new message" push from any sender to any match.
// New rules:
//  - Webhook branch: caller must present the service-role key as Bearer token OR the shared secret header
//    `x-webhook-secret` equal to env PUSH_WEBHOOK_SECRET. Otherwise 401.
//  - Client branch (user JWT): only these templates, text is fixed server-side (client title/body ignored), and the caller must have a
//    real relationship with the recipient:
//       interest_received -> caller has an interest_cards row sender=caller, recipient=userId
//       interest_accepted / match -> caller and userId are the two sides of a match
//  - Shared helper fixed too: push_tokens has no is_active column live (the old filter made every push 'no_tokens').
// Keep verify_jwt = true (as deployed today). Anon-key JWTs pass the gateway, so the function itself decides: webhook branch needs the service-role key or PUSH_WEBHOOK_SECRET; client branch checks the user JWT. Use verify_jwt = false only if a DB webhook must send PUSH_WEBHOOK_SECRET instead of a JWT.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { notifyUser, sendPushToUser } from '../_shared/pushNotifications.ts';
import { displayNameOf, NAME_COLUMNS } from '../_shared/displayName.ts';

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

    // ---------- webhook branch (DB webhook on messages / group_messages) ----------
    if (!isServer) return json({ error: 'Unauthorized' }, 401);
    const { type, record, table } = payload;
    if (type !== 'INSERT' || !record) return json({ ok: true, skipped: 'not an insert' });

    const preview = (content: string, mt?: string) => {
      let body = content || '';
      if (mt === 'image') body = 'Sent a photo';
      if (mt === 'file') body = 'Sent a file';
      if (mt === 'visit_request') body = 'Sent a visit request';
      if (mt === 'booking_offer') body = 'Sent a booking offer';
      return body.length > 100 ? body.slice(0, 97) + '...' : body;
    };

    if (table === 'messages') {
      const { match_id, sender_id, content, message_type } = record;
      const { data: match } = await admin.from('matches').select('user_id_1, user_id_2').eq('id', match_id).maybeSingle();
      if (!match || ![match.user_id_1, match.user_id_2].includes(sender_id)) return json({ ok: true, skipped: 'sender not in match' });
      const recipientId = match.user_id_1 === sender_id ? match.user_id_2 : match.user_id_1;
      const { data: sender } = await admin.from('users').select(NAME_COLUMNS).eq('id', sender_id).maybeSingle();
      await sendPushToUser(admin, recipientId, 'message', {
        title: displayNameOf(sender, 'Someone'),
        body: preview(content, message_type),
        data: { type: 'new_message', matchId: match_id, senderId: sender_id },
        channelId: 'messages',
      });
    } else if (table === 'group_messages') {
      const { group_id, sender_id, content } = record;
      const { data: members } = await admin.from('group_members').select('user_id').eq('group_id', group_id).eq('status', 'active').neq('user_id', sender_id);
      if (!members?.length) return json({ ok: true, skipped: 'no recipients' });
      const { data: group } = await admin.from('groups').select('name, listing_address').eq('id', group_id).maybeSingle();
      const { data: sender } = await admin.from('users').select(NAME_COLUMNS).eq('id', sender_id).maybeSingle();
      const groupName = group?.name || group?.listing_address || 'Group';
      for (const m of members) {
        await sendPushToUser(admin, m.user_id, 'message', {
          title: groupName,
          body: `${displayNameOf(sender, 'Someone')}: ${preview(content)}`,
          data: { type: 'new_group_message', groupId: group_id, senderId: sender_id },
          channelId: 'messages',
        });
      }
    }
    return json({ success: true });
  } catch (e) {
    console.error('push error', e);
    return json({ error: 'Internal error' }, 500);
  }
});
