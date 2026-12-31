import { supabase } from '../lib/supabase';
import { getAuthUser } from '../lib/authUser';
import { fillAvatarFallbacks } from './avatarFallback';
import { canAccessMessages, canAccessConversation } from '../utils/messagingAccess';
import { withRetry } from '../utils/retry';
import { checkMessageText, friendlyMessageError } from '../utils/messageLimits';

import { fetchMyUserRow } from '../lib/publicColumns';
import { displayNameOf } from '../utils/displayName';
import { assertRoommateChatAllowed } from './renterPaywallService';
import { fetchDirectUnreadCounts, sumCounts } from './renterEliteService';
import { formatGroupInvitePreview } from '../utils/groupInvite';
/** CTO-63 (Dec 11): a free agent/company may reply once the other side has written in this chat. */
async function otherSideHasWritten(userId: string, conversationId: string): Promise<boolean> {
  try {
    const direct = await supabase
      .from('messages')
      .select('id')
      .eq('match_id', conversationId)
      .neq('sender_id', userId)
      .limit(1);
    if (!direct.error && (direct.data || []).length > 0) return true;
    const group = await supabase
      .from('group_messages')
      .select('id')
      .eq('group_id', conversationId)
      .neq('sender_id', userId)
      .limit(1);
    return !group.error && (group.data || []).length > 0;
  } catch {
    // Let the server rule decide if the check itself fails.
    return true;
  }
}

async function checkMessagingPaywall(userId: string, conversationId?: string) {
  if (!userId) return;

  // Own row incl. private plan/unlock columns -> get_my_user() RPC.
  const { data: userRow } = await fetchMyUserRow();

  if (!userRow) return;

  let hostPlan = 'free';
  if (userRow.agent_plan) hostPlan = userRow.agent_plan;
  if (userRow.company_plan) hostPlan = userRow.company_plan;

  const fakeUser = {
    role: userRow.role,
    hostType: userRow.host_type,
    agentPlan: userRow.agent_plan,
    freeMessageUnlockUsed: userRow.free_message_unlock_used,
    freeMessageUnlockConversationId: userRow.free_message_unlock_conversation_id,
    hostSubscription: { plan: hostPlan },
  } as any;

  if (!canAccessMessages(fakeUser)) {
    if (conversationId && canAccessConversation(fakeUser, conversationId)) {
      return;
    }
    // Only cold outbound is blocked. A reply to someone who wrote first is allowed (server enforces the same rule).
    if (conversationId && await otherSideHasWritten(userId, conversationId)) {
      return;
    }
    throw new Error('Messaging is locked. Upgrade your plan to send messages.');
  }
}

// Pass13 Bug #2: deduplicate overlapping concurrent inbox loads (e.g. WebMessagesScreen + SidebarPanel mounting together)
// without caching stale results after the promise settles.
const inflightDirect = new Map<string, Promise<any[]>>();
const inflightHost = new Map<string, Promise<any[]>>();
const inflightGroups = new Map<string, Promise<any[]>>();

function dedupeInflight<T>(map: Map<string, Promise<T>>, key: string, run: () => Promise<T>): Promise<T> {
  const existing = map.get(key);
  if (existing) return existing;
  const p = run().finally(() => { if (map.get(key) === p) map.delete(key); });
  map.set(key, p);
  return p;
}

export async function getConversations(userId: string) {
  if (!userId) return [];
  return dedupeInflight(inflightDirect, userId, () => loadConversationsFresh(userId));
}

async function loadConversationsFresh(userId: string) {
  const { data: matches, error: matchesError } = await supabase
    .from('matches')
    .select(`
      id,
      user_id_1,
      user_id_2,
      match_type,
      status,
      compatibility_score,
      created_at,
      listing_id,
      user1:users!user_id_1(id, display_name, avatar_url, city, role),
      user2:users!user_id_2(id, display_name, avatar_url, city, role)
    `)
    .eq('status', 'matched')
    .or(`user_id_1.eq.${userId},user_id_2.eq.${userId}`)
    .order('created_at', { ascending: false });
  // CTO-63 Phase B: no created_at page limit here. The inbox is sorted by latest activity below, so an older
  // match with a recent message is not dropped.

  if (matchesError) throw matchesError;
  if (!matches || matches.length === 0) return [];

  const matchIds = matches.map((m: any) => m.id);

  const listingIds = Array.from(new Set(matches.map((m: any) => m.listing_id).filter(Boolean)));
  const [lastMsgsResult, unreadByMatch, listingsResult] = await Promise.all([
    supabase
      .from('messages')
      .select('id, content, created_at, sender_id, match_id, message_type')
      .in('match_id', matchIds)
      .order('created_at', { ascending: false })
      .limit(1000),
    // Paid renter plans (draft 02): counts the reader's own read position when a non-Elite sender's receipt is held back.
    // Falls back to the old "read = false" query before draft 02 is applied; same numbers while the switch is OFF.
    fetchDirectUnreadCounts(userId, matchIds),
    listingIds.length > 0
      ? supabase.from('listings').select('id, title').in('id', listingIds)
      : Promise.resolve({ data: [] as any[] }),
  ]);
  const listingTitleById = new Map<string, string>();
  for (const row of ((listingsResult as any)?.data || [])) {
    if (row?.id && row?.title) listingTitleById.set(row.id, String(row.title));
  }

  const lastMsgByMatch = new Map<string, any>();
  for (const msg of (lastMsgsResult.data || [])) {
    if (!lastMsgByMatch.has(msg.match_id)) {
      lastMsgByMatch.set(msg.match_id, msg);
    }
  }


  await fillAvatarFallbacks(matches.map((m: any) => (m.user_id_1 === userId ? m.user2 : m.user1)));

  const conversationData = matches.map((match: any) => {
    const otherUser = match.user_id_1 === userId ? match.user2 : match.user1;
    const lastMsg = lastMsgByMatch.get(match.id);

    return {
      matchId: match.id,
      matchType: match.match_type,
      compatibilityScore: match.compatibility_score,
      participant: otherUser,
      // fixes-1215b: "Contact host" threads are matches with a listing_id. Callers use this to show them in the host
      // inbox and to tag them "Host" for the renter.
      listingId: match.listing_id || null,
      listingTitle: match.listing_id ? (listingTitleById.get(match.listing_id) || null) : null,
      lastMessage: formatGroupInvitePreview(lastMsg?.content || null, lastMsg?.sender_id, userId, lastMsg?.message_type) || null,
      lastMessageSenderId: lastMsg?.sender_id || null,
      lastMessageType: lastMsg?.message_type || null,
      lastMessageAt: lastMsg?.created_at || match.created_at,
      unreadCount: unreadByMatch.get(match.id) || 0,
    };
  });

  return conversationData.sort((a: any, b: any) =>
    new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
  );
}

export async function getMessages(matchId: string, limit = 50, offset = 0, options?: { beforeCursor?: string }) {
  const run = async (selectExpr: string) => {
    let query = supabase
      .from('messages')
      .select(selectExpr)
      .eq('match_id', matchId)
      .order('created_at', { ascending: true });

    if (options?.beforeCursor) {
      query = query.lt('created_at', options.beforeCursor).range(0, limit - 1);
    } else {
      query = query.range(offset, offset + limit - 1);
    }
    return query;
  };

  let { data, error } = await run(`
      *,
      reply_to:reply_to_id(id, content, sender_id),
      reactions:message_reactions(id, emoji, user_id)
    `);
  if (error) {
    // Fallback to flat select if an embedded relation (e.g. reply_to / reactions) fails in PostgREST.
    console.warn('[messageService.getMessages] Embedded select failed, retrying flat:', error.message || error);
    const flat = await run('*');
    if (flat.error) throw flat.error;
    data = flat.data;
  }
  return data || [];
}

async function checkEmailVerification() {
  const { data: { user: authUser } } = await getAuthUser();
  if (authUser && !authUser.email_confirmed_at) {
    throw new Error('Please verify your email before sending messages.');
  }
}

export async function sendMessage(userId: string, matchId: string, rawContent: string) {
  if (!userId) throw new Error('Not authenticated');
  const checked = checkMessageText(rawContent);
  if (!checked.ok) throw new Error(checked.error);
  const content = checked.text;

  await checkEmailVerification();
  await checkMessagingPaywall(userId, matchId);
  await assertRoommateChatAllowed(userId, { matchId });   // paid renter plans; no-op while RENTER_PAYWALL_ENABLED is OFF

  const { data: sub } = await supabase
    .from('subscriptions')
    .select('plan')
    .eq('user_id', userId)
    .maybeSingle();

  const { BETA_MODE } = require('../constants/betaConfig');
  const plan = BETA_MODE ? 'elite' : (sub?.plan || 'basic');

  if (plan !== 'elite') {
    const DAILY_LIMITS: Record<string, number> = { basic: 20, plus: 200 };
    const limit = DAILY_LIMITS[plan] ?? 20;

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const { count, error: countError } = await supabase
      .from('messages')
      .select('*', { count: 'exact', head: true })
      .eq('sender_id', userId)
      .gte('created_at', todayStart.toISOString());

    if (countError) throw new Error('Failed to check message limit');

    if (count !== null && count >= limit) {
      throw new Error('Daily message limit reached. Upgrade your plan for more messages.');
    }
  }

  const { data, error } = await withRetry(
    () =>
      supabase
        .from('messages')
        .insert({
          match_id: matchId,
          sender_id: userId,
          content,
        })
        .select()
        .single(),
    // A refused message (too long / too fast) is final: do not retry it.
    { maxRetries: 2, shouldRetry: (e: any) => !['23514', 'P0001', '42501'].includes(String(e?.code ?? '')) }
  );

  if (error) throw new Error(friendlyMessageError(error));
  return data;
}

export async function sendStructuredMessage(
  userId: string,
  matchId: string,
  messageType: string,
  metadata: Record<string, any>,
  displayContent: string
) {
  if (!userId) throw new Error('Not authenticated');

  await checkEmailVerification();
  await checkMessagingPaywall(userId, matchId);

  const { data, error } = await supabase
    .from('messages')
    .insert({
      match_id: matchId,
      sender_id: userId,
      content: displayContent,
      message_type: messageType,
      metadata,
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateMessageMetadata(
  messageId: string,
  metadataUpdates: Record<string, any>
) {
  const { data: existing } = await supabase
    .from('messages')
    .select('metadata')
    .eq('id', messageId)
    .single();

  const merged = { ...(existing?.metadata || {}), ...metadataUpdates };

  const { error } = await supabase
    .from('messages')
    .update({ metadata: merged })
    .eq('id', messageId);

  if (error) throw error;
}

export async function markMessagesAsRead(userId: string, matchId: string) {
  if (!userId || !matchId) return;

  const { error } = await supabase
    .from('messages')
    .update({ read: true, read_at: new Date().toISOString() })
    .eq('match_id', matchId)
    .neq('sender_id', userId)
    .or('read.eq.false,read.is.null');

  if (error) {
    console.warn('[markMessagesAsRead] failed', error.message || error);
  }
}

export async function sendColdMessage(userId: string, recipientId: string, rawContent: string) {
  if (!userId) throw new Error('Not authenticated');
  await assertRoommateChatAllowed(userId, { recipientId });   // paid renter plans; no-op while OFF (renter-to-host stays free)
  const checked = checkMessageText(rawContent);
  if (!checked.ok) throw new Error(checked.error);
  const content = checked.text;

  await checkEmailVerification();

  const { data: sub } = await supabase
    .from('subscriptions')
    .select('plan')
    .eq('user_id', userId)
    .maybeSingle();

  const plan = sub?.plan || 'basic';
  const COLD_LIMITS: Record<string, number> = { basic: 3, plus: 10, elite: 99999 };
  const limit = COLD_LIMITS[plan] ?? 3;

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const { count, error: countError } = await supabase
    .from('matches')
    .select('*', { count: 'exact', head: true })
    .eq('match_type', 'cold')
    .gte('created_at', todayStart.toISOString())
    .or(`user_id_1.eq.${userId},user_id_2.eq.${userId}`);

  if (!countError && count !== null && count >= limit) {
    throw new Error('Daily cold message limit reached. Upgrade your plan for more.');
  }

  // One thread per pair: reuse any existing match between the two people (either order) before creating a cold one.
  const { data: existingMatch } = await supabase
    .from('matches')
    .select('*')
    .or(`and(user_id_1.eq.${userId},user_id_2.eq.${recipientId}),and(user_id_1.eq.${recipientId},user_id_2.eq.${userId})`)
    .maybeSingle();

  let match: any = existingMatch;
  if (!match) {
    // user_id_1 = the sender: valid under the current insert policy (auth.uid() = user_id_1) and under the draft 06 policy.
    const { data: created, error: matchError } = await supabase
      .from('matches')
      .insert({
        user_id_1: userId,
        user_id_2: recipientId,
        match_type: 'cold',
        status: 'matched',
      })
      .select()
      .single();
    if (matchError) throw matchError;
    match = created;
  }

  const { data: message, error: msgError } = await supabase
    .from('messages')
    .insert({
      match_id: match.id,
      sender_id: userId,
      content,
    })
    .select()
    .single();

  if (msgError) throw new Error(friendlyMessageError(msgError));

  return { match, message };
}

export function subscribeToMessages(matchId: string, onMessage: (message: any) => void) {
  const channel = supabase
    .channel(`match-${matchId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `match_id=eq.${matchId}`,
      },
      (payload) => {
        onMessage(payload.new);
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

/**
 * Read-state changes on one direct chat's messages (paid renter plans: Elite read receipts on web). Server side, a read
 * only lands on a message when its sender may see receipts (draft 02, renter_paywall_receipts), so every UPDATE that
 * arrives here is one the sender is allowed to see.
 */
export function subscribeToMessageReads(matchId: string, onRead: (row: { id: string; read?: boolean; read_at?: string | null }) => void) {
  const channel = supabase
    .channel(`match-reads-${matchId}`)
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'messages', filter: `match_id=eq.${matchId}` },
      (payload) => {
        const row = payload.new as any;
        if (row?.id) onRead({ id: row.id, read: row.read, read_at: row.read_at ?? null });
      }
    )
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

export function subscribeToAllMessages(userId: string, onUpdate: () => void) {
  const channel = supabase
    .channel(`user-messages-${userId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
      },
      (payload) => {
        const msg = payload.new as any;
        if (msg.sender_id !== userId) {
          onUpdate();
        }
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export async function getHostConversations(hostId: string): Promise<any[]> {
  if (!hostId) return [];
  return dedupeInflight(inflightHost, hostId, () => loadHostConversationsFresh(hostId));
}

async function loadHostConversationsFresh(hostId: string): Promise<any[]> {
  try {
    const { data: inquiryGroups, error } = await supabase
      .from('groups')
      .select(`
        id,
        host_id,
        listing_id,
        listing_address,
        inquiry_status,
        created_at,
        updated_at,
        members:group_members(
          user_id,
          users:user_id(id, display_name, avatar_url)
        )
      `)
      .eq('host_id', hostId)
      .eq('type', 'listing_inquiry')
      .order('updated_at', { ascending: false })
      .limit(50);

    if (error || !inquiryGroups || inquiryGroups.length === 0) return [];

    const groupIds = inquiryGroups.map((g: any) => g.id);

    const [lastMsgsResult, unreadMsgsResult] = await Promise.all([
      supabase
        .from('group_messages')
        .select('id, content, sender_id, created_at, group_id')
        .in('group_id', groupIds)
        .order('created_at', { ascending: false })
        .limit(1000),
      supabase
        .from('group_messages')
        .select('id, read_by, group_id')
        .in('group_id', groupIds)
        .neq('sender_id', hostId),
    ]);

    const lastMsgByGroup = new Map<string, any>();
    for (const msg of (lastMsgsResult.data || [])) {
      if (!lastMsgByGroup.has(msg.group_id)) {
        lastMsgByGroup.set(msg.group_id, msg);
      }
    }

    const unreadByGroup = new Map<string, number>();
    for (const msg of (unreadMsgsResult.data || [])) {
      if (!msg.read_by || !msg.read_by.includes(hostId)) {
        unreadByGroup.set(msg.group_id, (unreadByGroup.get(msg.group_id) || 0) + 1);
      }
    }

    await fillAvatarFallbacks(inquiryGroups.map((g: any) => g.members?.[0]?.users));

    const results = inquiryGroups.map((group: any) => {
      const lastMsg = lastMsgByGroup.get(group.id);
      const unread = unreadByGroup.get(group.id) || 0;
      const memberUser = group.members?.[0]?.users;

      return {
        id: `conv-interest-${group.id}`,
        hostId: group.host_id,
        listingId: group.listing_id,
        listingAddress: group.listing_address,
        isInquiryThread: true,
        inquiryStatus: group.inquiry_status,
        name: displayNameOf(memberUser, 'Renter'),
        avatar: memberUser?.avatar_url || null,
        participant: memberUser || null,
        lastMessage: lastMsg?.content || '',
        timestamp: lastMsg?.created_at || group.updated_at,
        unread,
        messages: [],
      };
    });

    return results;
  } catch (e) {
    console.warn('[messageService] Failed to load host conversations:', e);
    return [];
  }
}

/**
 * fixes-1215b: roommate group chats for the web Messages list. Groups I'm an active member of (not listing inquiry
 * groups, not archived), with the last message and my unread count. RLS (is_group_member) already limits
 * group_messages to active members, so a removed or departed member gets nothing here.
 * Row shape matches getConversations; matchId is 'group-<id>' (same id the phone uses, see utils/chatRoute).
 */
export async function getGroupConversations(userId: string): Promise<any[]> {
  if (!userId) return [];
  return dedupeInflight(inflightGroups, userId, () => loadGroupConversationsFresh(userId));
}

async function loadGroupConversationsFresh(userId: string): Promise<any[]> {
  const { data: memberships, error } = await supabase
    .from('group_members')
    .select('group_id, role, groups:group_id(id, name, type, is_archived, max_members, created_at, updated_at)')
    .eq('user_id', userId)
    .eq('status', 'active')
    .limit(100);
  if (error) throw error;
  const groups = (memberships || [])
    .map((m: any) => (Array.isArray(m.groups) ? m.groups[0] : m.groups))
    .filter((g: any) => g?.id && g.type !== 'listing_inquiry' && !g.is_archived);
  if (groups.length === 0) return [];
  const ids = groups.map((g: any) => g.id);
  const [lastRes, unreadRes, countRes] = await Promise.all([
    supabase.from('group_messages').select('id, group_id, sender_id, content, created_at').in('group_id', ids)
      .is('deleted_at', null).order('created_at', { ascending: false }).limit(500),
    supabase.from('group_messages').select('id, group_id').in('group_id', ids).neq('sender_id', userId)
      .is('deleted_at', null).not('read_by', 'cs', '{' + userId + '}').limit(1000),
    supabase.from('group_members').select('group_id').in('group_id', ids).eq('status', 'active'),
  ]);
  const last = new Map<string, any>();
  for (const m of lastRes.data || []) if (!last.has(m.group_id)) last.set(m.group_id, m);
  const unread = new Map<string, number>();
  for (const m of unreadRes.data || []) unread.set(m.group_id, (unread.get(m.group_id) || 0) + 1);
  const members = new Map<string, number>();
  for (const m of countRes.data || []) members.set(m.group_id, (members.get(m.group_id) || 0) + 1);
  return groups.map((g: any) => {
    const lm = last.get(g.id);
    return {
      matchId: 'group-' + g.id,
      groupId: g.id,
      isGroup: true,
      matchType: 'group',
      participant: { id: undefined, display_name: g.name || 'Group chat', avatar_url: null, city: null },
      memberCount: members.get(g.id) || null,
      lastMessage: lm?.content || null,
      lastMessageAt: lm?.created_at || g.updated_at || g.created_at,
      unreadCount: unread.get(g.id) || 0,
    };
  });
}

export async function searchMessages(userId: string, query: string, limit = 20) {
  if (!userId || !query || query.length < 2) return [];

  const { data: matches } = await supabase
    .from('matches')
    .select('id, user_id_1, user_id_2')
    .eq('status', 'matched')
    .or(`user_id_1.eq.${userId},user_id_2.eq.${userId}`);

  if (!matches || matches.length === 0) return [];

  const matchIds = matches.map(m => m.id);

  const { data: messages, error } = await supabase
    .from('messages')
    .select(`
      id,
      match_id,
      sender_id,
      content,
      message_type,
      created_at,
      sender:users!sender_id(id, display_name, avatar_url)
    `)
    .in('match_id', matchIds)
    .ilike('content', `%${query}%`)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error || !messages) return [];

  return messages.map((msg: any) => {
    const match = matches.find(m => m.id === msg.match_id);
    const otherUserId = match
      ? (match.user_id_1 === userId ? match.user_id_2 : match.user_id_1)
      : null;

    return {
      messageId: msg.id,
      matchId: msg.match_id,
      content: msg.content,
      messageType: msg.message_type,
      senderName: displayNameOf(msg.sender, 'Unknown'),
      senderPhoto: msg.sender?.avatar_url,
      senderId: msg.sender_id,
      createdAt: msg.created_at,
      otherUserId,
      isMine: msg.sender_id === userId,
    };
  });
}

export async function searchGroupMessages(userId: string, query: string, limit = 10) {
  if (!userId || !query || query.length < 2) return [];

  const { data: memberships } = await supabase
    .from('group_members')
    .select('group_id')
    .eq('user_id', userId)
    .eq('status', 'active');

  if (!memberships || memberships.length === 0) return [];

  const groupIds = memberships.map(m => m.group_id);

  const { data: messages, error } = await supabase
    .from('group_messages')
    .select(`
      id,
      group_id,
      sender_id,
      content,
      created_at,
      group:groups!group_id(id, name, type, listing_address)
    `)
    .in('group_id', groupIds)
    .ilike('content', `%${query}%`)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error || !messages) return [];

  return messages.map((msg: any) => ({
    messageId: msg.id,
    groupId: msg.group_id,
    groupName: msg.group?.name || msg.group?.listing_address || 'Group',
    groupType: msg.group?.type,
    content: msg.content,
    senderId: msg.sender_id,
    createdAt: msg.created_at,
  }));
}

export function joinChatPresence(
  matchId: string,
  userId: string,
  onTypingChange: (isTyping: boolean, typingUserId: string) => void
) {
  const channel = supabase.channel(`chat-presence-${matchId}`, {
    config: { presence: { key: userId } },
  });

  channel
    .on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState();
      let otherTyping = false;
      let typingUid = '';
      for (const [uid, presences] of Object.entries(state)) {
        if (uid !== userId) {
          const latest = (presences as any[])?.[0];
          if (latest?.typing) {
            otherTyping = true;
            typingUid = uid;
            break;
          }
        }
      }
      onTypingChange(otherTyping, typingUid);
    })
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await channel.track({ typing: false });
      }
    });

  return {
    setTyping: async (isTyping: boolean) => {
      await channel.track({ typing: isTyping });
    },
    unsubscribe: () => {
      channel.untrack();
      supabase.removeChannel(channel);
    },
  };
}

export async function addReaction(messageId: string, userId: string, emoji: string) {
  const { error } = await supabase
    .from('message_reactions')
    .upsert({ message_id: messageId, user_id: userId, emoji }, { onConflict: 'message_id,user_id,emoji', ignoreDuplicates: true });
  if (error) throw error;
}

export async function removeReaction(messageId: string, userId: string, emoji: string) {
  const { error } = await supabase
    .from('message_reactions')
    .delete()
    .eq('message_id', messageId)
    .eq('user_id', userId)
    .eq('emoji', emoji);
  if (error) throw error;
}

export async function getReactions(messageIds: string[]) {
  if (!messageIds.length) return {};
  const { data, error } = await supabase
    .from('message_reactions')
    .select('id, message_id, user_id, emoji')
    .in('message_id', messageIds);
  if (error) throw error;

  const grouped: Record<string, { emoji: string; userIds: string[]; count: number }[]> = {};
  (data || []).forEach((r: any) => {
    if (!grouped[r.message_id]) grouped[r.message_id] = [];
    const existing = grouped[r.message_id].find((e: any) => e.emoji === r.emoji);
    if (existing) {
      existing.userIds.push(r.user_id);
      existing.count++;
    } else {
      grouped[r.message_id].push({ emoji: r.emoji, userIds: [r.user_id], count: 1 });
    }
  });
  return grouped;
}

export async function sendReplyMessage(
  userId: string, matchId: string, rawContent: string, replyToId: string
) {
  const checked = checkMessageText(rawContent);
  if (!checked.ok) throw new Error(checked.error);
  const content = checked.text;
  await checkMessagingPaywall(userId, matchId);
  const { data, error } = await supabase
    .from('messages')
    .insert({ match_id: matchId, sender_id: userId, content, reply_to_id: replyToId })
    .select()
    .single();
  if (error) throw new Error(friendlyMessageError(error));
  return data;
}

export async function deleteMessage(messageId: string, userId: string) {
  const { error } = await supabase
    .from('messages')
    .update({ deleted_at: new Date().toISOString(), content: 'This message was deleted' })
    .eq('id', messageId)
    .eq('sender_id', userId);
  if (error) throw error;
}

export async function editMessage(messageId: string, userId: string, newContent: string) {
  const { error } = await supabase
    .from('messages')
    .update({ content: newContent, edited_at: new Date().toISOString() })
    .eq('id', messageId)
    .eq('sender_id', userId);
  if (error) throw error;
}

export async function sendVoiceMessage(
  userId: string, matchId: string, audioUri: string, durationMs: number
) {
  await checkMessagingPaywall(userId, matchId);

  const fileName = `voice_${userId}_${Date.now()}.m4a`;
  const filePath = `voice-messages/${matchId}/${fileName}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  let response: Response;
  try {
    response = await fetch(audioUri, { signal: controller.signal });
    clearTimeout(timeout);
  } catch {
    clearTimeout(timeout);
    throw new Error('Audio fetch timed out');
  }
  const blob = await response.blob();

  const { error: uploadError } = await supabase.storage
    .from('chat-media')
    .upload(filePath, blob, { contentType: 'audio/m4a' });
  if (uploadError) throw uploadError;

  const { data: signedUrlData, error: signedUrlError } = await supabase.storage
    .from('chat-media')
    .createSignedUrl(filePath, 60 * 60 * 24 * 7);
  const audioUrl = signedUrlData?.signedUrl || filePath;

  const { data, error } = await supabase
    .from('messages')
    .insert({
      match_id: matchId,
      sender_id: userId,
      content: 'Voice message',
      message_type: 'voice',
      metadata: { audioUrl, durationMs, filePath },
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}


/**
 * CTO-63 (Wave 1): the Messages tab badge counts unread MESSAGES (1:1 + group/inquiry threads), not notifications.
 * 1:1: messages.read = false from the other person in my matches. Groups: group_messages from others whose read_by lacks me,
 * in groups I belong to. Returns 0 on any error (the badge just hides).
 */
export async function getUnreadMessageCount(userId: string): Promise<number> {
  if (!userId) return 0;
  // CTO-63: one server count for the Messages badge (my_unread_message_count). Falls back to the older client count
  // until that draft migration is applied.
  try {
    const { data, error } = await supabase.rpc('my_unread_message_count');
    if (!error && typeof data === 'number') return data;
  } catch {
    // fall through
  }
  try {
    const [{ data: matches }, { data: memberships }] = await Promise.all([
      supabase.from('matches').select('id').or('user_id_1.eq.' + userId + ',user_id_2.eq.' + userId).limit(500),
      supabase.from('group_members').select('group_id').eq('user_id', userId).limit(200),
    ]);
    const matchIds = (matches || []).map((m: any) => m.id);
    const groupIds = (memberships || []).map((g: any) => g.group_id);
    const [direct, group] = await Promise.all([
      matchIds.length
        ? fetchDirectUnreadCounts(userId, matchIds).then((m) => ({ count: sumCounts(m) }))
        : Promise.resolve({ count: 0 } as any),
      groupIds.length
        ? supabase.from('group_messages').select('id', { count: 'exact', head: true }).in('group_id', groupIds).neq('sender_id', userId)
            .not('read_by', 'cs', '{' + userId + '}')
        : Promise.resolve({ count: 0 } as any),
    ]);
    return ((direct as any)?.count || 0) + ((group as any)?.count || 0);
  } catch {
    return 0;
  }
}
