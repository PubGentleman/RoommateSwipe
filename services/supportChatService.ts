import { fetchAdminNames } from './adminNames';
import { supabase } from '../lib/supabase';
import { withTimeout } from '../utils/asyncHelpers';

const SUPPORT_USER_ID = '00000000-0000-0000-0000-000000000001';
const WELCOME_MESSAGE = "Hi! How can we help you today? We typically respond within a few hours.";
const CLOSED_BY_USER_MESSAGE = "This conversation has been closed. Tap Contact Support in Settings to start a new one.";
const CLOSED_BY_ADMIN_MESSAGE = "This conversation has been resolved and closed. If you need more help, tap Contact Support in Settings.";
const TIMEOUT = 10000;

export { SUPPORT_USER_ID };

export async function findOpenSupportThread(userId: string) {
  const { data } = await withTimeout(
    supabase
      .from('matches')
      .select('id, support_status, created_at')
      .eq('is_support_thread', true)
      .eq('support_status', 'open')
      .or(`user_id_1.eq.${userId},user_id_2.eq.${userId}`)
      .limit(1)
      .single(),
    TIMEOUT,
    'findOpenSupportThread'
  );
  return data;
}

export async function findOrCreateSupportThread(userId: string) {
  const existing = await findOpenSupportThread(userId);
  if (existing) return existing.id;

  const { data: thread, error } = await withTimeout(
    supabase
      .from('matches')
      .insert({
        user_id_1: userId,
        user_id_2: SUPPORT_USER_ID,
        match_type: 'support',
        status: 'matched',
        is_support_thread: true,
        support_status: 'open',
      })
      .select('id')
      .single(),
    TIMEOUT,
    'createSupportThread'
  );

  if (error) throw new Error('Failed to create support thread: ' + error.message);

  await withTimeout(
    supabase.from('messages').insert({
      match_id: thread.id,
      sender_id: SUPPORT_USER_ID,
      content: WELCOME_MESSAGE,
      message_type: 'text',
    }),
    TIMEOUT,
    'insertWelcomeMessage'
  );

  return thread.id;
}

export async function closeSupportThread(threadId: string, closedByUserId: string, isAdmin: boolean) {
  const autoMessage = isAdmin ? CLOSED_BY_ADMIN_MESSAGE : CLOSED_BY_USER_MESSAGE;

  const { error: msgError } = await withTimeout(
    supabase.from('messages').insert({
      match_id: threadId,
      sender_id: SUPPORT_USER_ID,
      content: autoMessage,
      message_type: 'system',
    }),
    TIMEOUT,
    'insertCloseMessage'
  );
  if (msgError) throw new Error('Failed to insert close message: ' + msgError.message);

  const { error: updateError } = await withTimeout(
    supabase
      .from('matches')
      .update({
        support_status: 'closed',
        closed_at: new Date().toISOString(),
        closed_by: closedByUserId,
      })
      .eq('id', threadId),
    TIMEOUT,
    'closeSupportThread'
  );
  if (updateError) throw new Error('Failed to close support thread: ' + updateError.message);
}

export async function reopenSupportThread(threadId: string) {
  const { error: updateError } = await withTimeout(
    supabase
      .from('matches')
      .update({ support_status: 'open', closed_at: null, closed_by: null })
      .eq('id', threadId),
    TIMEOUT,
    'reopenSupportThread'
  );
  if (updateError) throw new Error('Failed to reopen support thread: ' + updateError.message);

  await withTimeout(
    supabase.from('messages').insert({
      match_id: threadId,
      sender_id: SUPPORT_USER_ID,
      content: "This conversation has been reopened. How can we help?",
      message_type: 'system',
    }),
    TIMEOUT,
    'insertReopenMessage'
  );
}

export async function getAllSupportThreads(statusFilter: 'open' | 'closed' | 'all' = 'all') {
  let query = supabase
    .from('matches')
    .select(`
      id, support_status, created_at, closed_at, user_id_1, user_id_2
    `)
    .eq('is_support_thread', true)
    .order('created_at', { ascending: false });

  if (statusFilter !== 'all') {
    query = query.eq('support_status', statusFilter);
  }

  const { data } = await withTimeout(query, TIMEOUT, 'getAllSupportThreads');
  if (!data) return [];

  const threadIds = data.map(t => t.id);
  if (threadIds.length === 0) return [];

  // Staff-only names through admin_user_names (draft 23); the users embed needed full_name/email, which a direct select cannot read.
  const names = await fetchAdminNames(data.flatMap((t: any) => [t.user_id_1, t.user_id_2]));
  const refOf = (id: string) => ({ id, full_name: names[id]?.full_name ?? null, avatar_url: names[id]?.avatar_url ?? null, email: names[id]?.email ?? null });
  data.forEach((t: any) => { t.user1 = refOf(t.user_id_1); t.user2 = refOf(t.user_id_2); });

  const { data: lastMessages } = await withTimeout(
    supabase
      .from('messages')
      .select('match_id, content, sender_id, created_at, read')
      .in('match_id', threadIds)
      .order('created_at', { ascending: false }),
    TIMEOUT,
    'getSupportThreadMessages'
  );

  const lastMsgMap: Record<string, any> = {};
  const unreadMap: Record<string, number> = {};
  (lastMessages || []).forEach(m => {
    if (!lastMsgMap[m.match_id]) lastMsgMap[m.match_id] = m;
    if (!m.read && m.sender_id !== SUPPORT_USER_ID) {
      unreadMap[m.match_id] = (unreadMap[m.match_id] || 0) + 1;
    }
  });

  return data.map(t => {
    const user = (t.user1 as any)?.id === SUPPORT_USER_ID ? t.user2 : t.user1;
    return {
      id: t.id,
      status: t.support_status,
      user: user as any,
      lastMessage: lastMsgMap[t.id]?.content || '',
      lastMessageAt: lastMsgMap[t.id]?.created_at || t.created_at,
      unreadCount: unreadMap[t.id] || 0,
      createdAt: t.created_at,
      closedAt: t.closed_at,
    };
  });
}

export async function archiveChat(matchId: string) {
  const { error } = await withTimeout(
    supabase
      .from('matches')
      .update({ support_status: 'archived' })
      .eq('id', matchId),
    TIMEOUT,
    'archiveChat'
  );
  if (error) throw new Error('Failed to archive chat: ' + error.message);
}

export async function unarchiveChat(matchId: string) {
  const { error } = await withTimeout(
    supabase
      .from('matches')
      .update({ support_status: 'open' })
      .eq('id', matchId),
    TIMEOUT,
    'unarchiveChat'
  );
  if (error) throw new Error('Failed to unarchive chat: ' + error.message);
}
