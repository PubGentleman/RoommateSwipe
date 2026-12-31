import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { isRestrictedUser } from './restricted.ts';

interface PushPayload {
  title: string;
  body: string;
  data?: Record<string, any>;
  sound?: string;
  badge?: number;
  channelId?: string;
  /** CTO-248: collapse a burst in one chat into one notification (Android / FCM) */
  collapseId?: string;
  /** CTO-248: group notifications from one chat together (iOS) */
  threadId?: string;
}

export async function sendPushToUser(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  notificationType: string,
  payload: PushPayload
): Promise<{ sent: number; skipped: string | null }> {
  // A paused (restricted) account gets no pushes at all (draft 17 / residual 3).
  if (await isRestrictedUser(supabase, userId)) return { sent: 0, skipped: 'restricted' };

  const { data: userData } = await supabase
    .from('users')
    .select('notification_preferences')
    .eq('id', userId)
    .single();

  if (userData?.notification_preferences) {
    const prefs = userData.notification_preferences;
    const prefMap: Record<string, string> = {
      'match': 'matches',
      'super_like': 'superLikes',
      'interest_received': 'matches',
      'interest_accepted': 'matches',
      'message': 'messages',
      'meetup_suggestion': 'messages',
      'group_invite': 'groupInvites',
      'group_suggestion': 'groupInvites',
      'group_accepted': 'groupUpdates',
      'group_complete': 'groupUpdates',
      'pi_group_assembled': 'groupUpdates',
      'pi_member_accepted': 'groupUpdates',
      'pi_group_confirmed': 'groupUpdates',
      'pi_member_declined': 'groupUpdates',
      'pi_group_expired': 'groupUpdates',
      'pi_deadline_reminder': 'groupUpdates',
      'property_update': 'propertyUpdates',
      'property_rented': 'propertyUpdates',
      'background_check': 'systemAlerts',
      'system': 'systemAlerts',
      'host_high_match': 'hostMatchAlerts', // the digest function also applies the matches fallback (hostAlertsWanted)
    };

    const prefKey = prefMap[notificationType];
    if (prefKey && prefs[prefKey] === false) {
      return { sent: 0, skipped: 'preference_disabled' };
    }
  }

  const { data: tokens, error } = await supabase
    .from('push_tokens')
    .select('token')
    .eq('user_id', userId); // push_tokens has no is_active column (live schema)

  if (error || !tokens || tokens.length === 0) {
    return { sent: 0, skipped: 'no_tokens' };
  }

  const messages = tokens.map((t: any) => ({
    to: t.token,
    title: payload.title,
    body: payload.body,
    data: { type: notificationType, ...(payload.data || {}) },
    sound: payload.sound || 'default',
    badge: payload.badge || 1,
    ...(payload.channelId ? { channelId: payload.channelId } : {}),
    ...(payload.collapseId ? { collapseId: payload.collapseId } : {}),
    ...(payload.threadId ? { threadId: payload.threadId } : {}),
  }));

  try {
    const response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messages),
    });

    const result = await response.json();

    if (result.data) {
      for (let i = 0; i < result.data.length; i++) {
        const ticket = result.data[i];
        if (ticket.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') {
          // No is_active column live: a dead token is simply removed.
          await supabase
            .from('push_tokens')
            .delete()
            .eq('token', tokens[i].token);
        }
      }
    }

    return { sent: messages.length, skipped: null };
  } catch (err) {
    console.error('[Push] Send error:', err);
    return { sent: 0, skipped: 'send_failed' };
  }
}

export async function notifyUser(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  notification: {
    type: string;
    title: string;
    body: string;
    data?: Record<string, any>;
  }
): Promise<void> {
  // No in-app notification row for a paused account either (the database trigger in draft 19 enforces the same for direct inserts).
  if (await isRestrictedUser(supabase, userId)) return;

  await supabase.from('notifications').insert({
    user_id: userId,
    type: notification.type,
    title: notification.title,
    body: notification.body,
    data: notification.data || {},
    read: false,
  });

  await sendPushToUser(supabase, userId, notification.type, {
    title: notification.title,
    body: notification.body,
    data: notification.data,
  });
}
