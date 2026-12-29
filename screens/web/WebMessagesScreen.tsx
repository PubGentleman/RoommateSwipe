import { HostRenterGender } from '../../components/HostRenterGender';
import { a11yState } from '../../utils/a11y';
import { AIFloatingButton } from '../../components/AIFloatingButton';
import { GroupChatShareBar } from '../../components/groupShare/GroupChatShareBar';
import { chatRowTag } from '../../utils/chatRowTag';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RenterInvitesPanel } from '../../components/RenterInvitesPanel';
import { View, Text, Pressable, StyleSheet, ScrollView, TextInput, Platform, ActivityIndicator, useWindowDimensions } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { C, R, Avatar, Badge, WebPage } from './_shell';
import { resolveAppRole, isHostSide } from '../../utils/roleAccess';
import { isWholeRenterProfile, isGroupSeekerProfile } from '../../utils/wholeApartment';
import { HostShell } from './host/_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import {
  getConversations,
  getHostConversations,
  getMessages,
  sendMessage,
  subscribeToMessages,
  subscribeToMessageReads,
  markMessagesAsRead,
  getGroupConversations,
} from '../../services/messageService';
import { getGroupMessages, sendGroupMessage, subscribeToGroupMessages, markGroupMessagesAsRead } from '../../services/groupService';
import { supabase } from '../../lib/supabase';
import { mergeHostInbox, isHostThread } from '../../utils/hostInbox';
import { displayNameOf, safeInitials } from '../../utils/displayName';
import { HOST_D3, filterHostMessages, type HostMessageFilter } from '../../utils/hostTabsD3';
import { ReportBlockSheet } from '../../components/ReportBlockSheet';
import { WebReadReceipt, isMessageRead } from '../../components/renterPaywall/WebReadReceipt';
import { useConversationTyping } from '../../hooks/useConversationTyping';
import { SuperMessageRequestsPanel } from '../../components/superMessage/SuperMessageRequestsPanel';
import {
  listMySuperMessageRequests,
  listMySentSuperMessages,
  type SuperMessageRequestItem,
  type SentSuperMessageItem,
} from '../../services/superMessageService';
import { reportUser, blockUser, getBlockedUserIds, reportGroup } from '../../services/moderationService';
import { MESSAGE_MAX_LENGTH, charactersLeft, checkMessageText } from '../../utils/messageLimits';
import { notifySidebarRefresh, notifySidebarUnread } from '../../utils/sidebarRefresh';
import { applyUnreadToSidebarCache } from '../../services/sidebarService';
import { withTimeout } from '../../utils/asyncHelpers';
import { sumUnread } from '../../utils/sidebarStats';
import { chatReportDetails, isAlreadyBlockedError } from '../../utils/chatSafety';
import { WebSafeChatBanner } from '../../components/WebChatSafety';
import { WebGroupAddActions, WebGroupInviteCard } from './_groupInvite';
import { getInviteStatuses } from '../../services/groupInviteService';
import { formatGroupInvitePreview, hasUnresolvedPendingInvite, supersededInviteCardIds, type InviteStatus } from '../../utils/groupInvite';
import { fetchRoomLabelForListingUsers } from '../../services/listingRoomsService';

import { palette } from '../../constants/tokens';
import { GroupListingMessageBlock } from '../../components/groupShare/GroupListingMessageBlock';
import { GroupChatListingPicker } from '../../components/groupShare/GroupChatListingPicker';
import { Feather } from '@expo/vector-icons';
import { sharedListingIdOf, splitListingLinks, hasListingLink } from '../../utils/groupListingShare';
import { ListingLinkText, openListing } from '../../components/groupShare/GroupListingMessageCard';
type Conversation = {
  matchId: string;
  matchType?: string | null;
  compatibilityScore?: number | null;
  participant?: { id?: string; full_name?: string | null; avatar_url?: string | null; city?: string | null; role?: string | null } | null;
  lastMessage?: string | null;
  lastMessageSenderId?: string | null;
  lastMessageType?: string | null;
  lastMessageAt?: string | null;
  unreadCount?: number;
  /** fixes-1215b: set for group threads (roommate groups and host listing-inquiry groups); they read/write group_messages. */
  groupId?: string | null;
  isGroup?: boolean;
  memberCount?: number | null;
  listingId?: string | null;
  listingTitle?: string | null;
  isInquiryThread?: boolean;
  hostId?: string | null;
};

type DBMessage = {
  id: string;
  match_id: string;
  sender_id: string;
  content: string;
  created_at: string;
  read?: boolean;
  read_at?: string | null;
  message_type?: string;
  /** Group threads only: who sent it ("First L."). */
  sender_name?: string;
  /** 1:1 rows: card data (e.g. group_invite: inviteId, groupId, groupName). */
  metadata?: any;
};

function groupRowToDB(m: { id: string; groupId: string; senderId: string; senderName?: string; content: string; createdAt: string; messageType?: string; metadata?: any }): DBMessage {
  return { id: m.id, match_id: 'group-' + m.groupId, sender_id: m.senderId, sender_name: m.senderName, content: m.content, created_at: m.createdAt, message_type: m.messageType || 'text', metadata: m.metadata || undefined };
}

const byNewest = (a: { lastMessageAt?: string | null }, b: { lastMessageAt?: string | null }) =>
  (new Date(b.lastMessageAt || 0).getTime() || 0) - (new Date(a.lastMessageAt || 0).getTime() || 0);

const GRADIENTS: Array<[string, string]> = [
  ['#15803D', '#166534'],
  ['#FFA500', palette.coral],
  [palette.amber, palette.coral],
  ['#15803D', '#3ECF8E'],
  ['#374151', palette.amber],
  [palette.coral, '#FFA500'],
];

function pickGradient(seed: string): [string, string] {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return GRADIENTS[h % GRADIENTS.length];
}

function initialsFor(name?: string | null): string {
  return safeInitials(name);
}

function formatRelativeTime(iso?: string | null): string {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const diffMs = Date.now() - t;
  const m = Math.floor(diffMs / 60000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d`;
  return new Date(iso).toLocaleDateString();
}

function formatBubbleTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/**
 * Page frame for Messages. Defined at module level on purpose: a component created inside WebMessagesScreen
 * is a new component type on every render, so React remounted the whole page (and the composer lost focus)
 * after every keystroke.
 */
function MessagesShell({ isHost, children, focusedChat = false }: { isHost: boolean; children: React.ReactNode; focusedChat?: boolean }) {
  return isHost
    ? <HostShell activeKey="WebMessages" noPadding focusedChat={focusedChat}>{children}</HostShell>
    : <WebPage focusedChat={focusedChat}>{children}</WebPage>;
}

export default function WebMessagesScreen() {
  const { user } = useAuth();
  const nav = useNavigation<any>();
  const { width } = useWindowDimensions();
  const isNarrow = width < 768;
  const [mobileShowChat, setMobileShowChat] = useState(false);
  const isHost = useMemo(() => isHostSide(resolveAppRole(user as any)), [user]);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [convLoading, setConvLoading] = useState(true);
  const [convError, setConvError] = useState<string | null>(null);
  const [activeMatchId, setActiveMatchId] = useState<string | null>(null);
  const tab = 'all' as 'all' | 'roommates' | 'hosts' | 'groups';
  const [search, setSearch] = useState('');
  const [inboxSegment, setInboxSegment] = useState<'chats' | 'requests'>('chats');
  const [superRequests, setSuperRequests] = useState<SuperMessageRequestItem[]>([]);
  const [undeliveredSent, setUndeliveredSent] = useState<SentSuperMessageItem[]>([]);
  const [superReqLoading, setSuperReqLoading] = useState(false);

  const loadSuperRequests = useCallback(async () => {
    if (!user?.id) return;
    setSuperReqLoading(true);
    try {
      const [reqs, sent] = await Promise.all([
        listMySuperMessageRequests(),
        listMySentSuperMessages(),
      ]);
      setSuperRequests(reqs);
      setUndeliveredSent(sent.filter((s) => s.status === 'undelivered' && s.creditReturned));
    } finally {
      setSuperReqLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void loadSuperRequests();
  }, [loadSuperRequests]);

  const [messages, setMessages] = useState<DBMessage[]>([]);
  const [msgLoading, setMsgLoading] = useState(false);
  const [msgError, setMsgError] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [listingPickerOpen, setListingPickerOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const isHostViewer = isHostSide(resolveAppRole(user));
  const [hostFilter, setHostFilter] = useState<HostMessageFilter>('all');

  const scrollRef = useRef<ScrollView | null>(null);
  const inputRef = useRef<TextInput | null>(null);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [groupSafetyOpen, setGroupSafetyOpen] = useState(false);

  const convReqRef = useRef(0);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const syncSidebarUnreadFromRows = useCallback((rows: Conversation[]) => {
    if (!user?.id) return;
    const total = sumUnread(rows as any[]);
    applyUnreadToSidebarCache(user.id, total);
    notifySidebarUnread(user.id, total);
  }, [user?.id]);

  const loadConversations = useCallback(async () => {
    const reqId = ++convReqRef.current;
    if (!user?.id) {
      setConversations([]);
      setConvLoading(false);
      return;
    }
    setConvError(null);
    setConversations((curr) => {
      if (curr.length === 0) setConvLoading(true);
      return curr;
    });
    const isStale = () => !mountedRef.current || reqId !== convReqRef.current;
    try {
      // Pass13 Bug #2: use cancellable per-source timeouts (no leaked 10s Promise.race timer overwriting newer loads),
      // keep secondary reads fail-soft so one slow source never breaks the whole inbox, and retry the primary read once
      // if it times out during a cold-load auth-lock stall.
      const fetchPrimary = () => withTimeout(getConversations(user.id), 15000, 'Loading conversations');
      const loadPrimaryWithRetry = async () => {
        try {
          return await fetchPrimary();
        } catch (err: any) {
          if (isStale()) throw err;
          if (/timed out/i.test(String(err?.message || ''))) {
            return await fetchPrimary();
          }
          throw err;
        }
      };
      const [hostGroups, matchConvs, groupConvs, blockedIds] = await Promise.all([
        isHost ? withTimeout(getHostConversations(user.id), 12000, 'Host conversations').catch(() => [] as any[]) : Promise.resolve([] as any[]),
        loadPrimaryWithRetry(),
        withTimeout(getGroupConversations(user.id), 12000, 'Group conversations').catch(() => [] as any[]),
        withTimeout(getBlockedUserIds(user.id), 8000, 'Blocked users').catch(() => [] as string[]),
      ]);
      if (isStale()) return;
      const blockedSet = new Set((blockedIds || []).map(String));
      const directAll: Conversation[] = isHost
        ? (mergeHostInbox(user.id, hostGroups, matchConvs, (p, f) => displayNameOf(p, f)) as Conversation[])
        : ((matchConvs || []) as Conversation[]);
      // Hide 1:1 DMs with users the viewer has blocked; keep group chats visible.
      const direct = directAll.filter((c) => c.isGroup || !c.participant?.id || !blockedSet.has(String(c.participant.id)));
      const openId = activeMatchRef.current;
      const rows: Conversation[] = [...direct, ...((groupConvs || []) as Conversation[])]
        .sort(byNewest)
        .map((r) => (openId && r.matchId === openId && r.unreadCount ? { ...r, unreadCount: 0 } : r));
      setConversations(rows);
      syncSidebarUnreadFromRows(rows);
      setActiveMatchId((curr) => {
        const stillExists = curr && rows.some((r) => r.matchId === curr);
        if (stillExists) return curr;
        // Pass 9 fix: don't auto-open an unread top thread on inbox load before the user selects it.
        const first = rows[0];
        if (first && (first.unreadCount || 0) > 0) return null;
        return first?.matchId || null;
      });
    } catch (e: any) {
      if (isStale()) return;
      setConvError(e?.message || 'Could not load conversations');
    } finally {
      if (!isStale()) setConvLoading(false);
    }
  }, [user?.id, isHost, syncSidebarUnreadFromRows]);

  useFocusEffect(useCallback(() => { loadConversations(); }, [loadConversations]));

  const route = useRoute<any>();
  const targetMatchId: string | undefined = route.params?.matchId;
  const targetGroupId: string | undefined = route.params?.groupId;
  const targetListingId: string | undefined = route.params?.listingId;
  const targetListingTitle: string | undefined = route.params?.listingTitle;
  const targetParticipantId: string | undefined = route.params?.participantId || route.params?.renterId || route.params?.hostId;
  useEffect(() => {
    if (!targetMatchId && !targetGroupId && !targetParticipantId) return;
    if (conversations.length === 0) return;
    if (targetMatchId) {
      const hit = conversations.find((c) => c.matchId === targetMatchId);
      if (hit) { setActiveMatchId(hit.matchId); if (isNarrow) setMobileShowChat(true); }
      return;
    }
    if (targetGroupId) {
      const hit = conversations.find((c: any) => c.groupId === targetGroupId);
      if (hit) { setActiveMatchId(hit.matchId); if (isNarrow) setMobileShowChat(true); return; }
    }
    if (targetParticipantId) {
      const hit = conversations.find((c: any) => c.participant?.id === targetParticipantId || c.hostId === targetParticipantId);
      if (hit) { setActiveMatchId(hit.matchId); if (isNarrow) setMobileShowChat(true); }
    }
  }, [targetMatchId, targetGroupId, targetParticipantId, conversations]);

  const activeMatchRef = useRef<string | null>(null);
  useEffect(() => { activeMatchRef.current = activeMatchId; }, [activeMatchId]);
  const [loadedForMatchId, setLoadedForMatchId] = useState<string | null>(null);
  const [inviteStatuses, setInviteStatuses] = useState<Record<string, InviteStatus | null>>({});
  const [inviteStatusesLoadedKey, setInviteStatusesLoadedKey] = useState<string>('');
  const [inviteTick, setInviteTick] = useState(0);
  // bugfix-batch-1222: older cards of an invite that was sent again.
  const supersededInviteCards = useMemo(() => supersededInviteCardIds(messages as any[]), [messages]);
  const inviteIdsKey = useMemo(
    () => messages
      .filter((m) => m.message_type === 'group_invite' && m.metadata?.inviteId)
      .map((m) => String(m.metadata.inviteId))
      .sort()
      .join(','),
    [messages],
  );
  useEffect(() => {
    if (!inviteIdsKey) return;
    const ids = inviteIdsKey.split(',');
    let alive = true;
    getInviteStatuses(ids)
      .then((res) => { if (alive) { setInviteStatuses(res); setInviteStatusesLoadedKey(`${inviteIdsKey}#${inviteTick}`); } })
      .catch(() => { if (alive) setInviteStatusesLoadedKey(`${inviteIdsKey}#${inviteTick}`); });
    return () => { alive = false; };
  }, [inviteIdsKey, inviteTick]);
  const inviteStatusesReady = !inviteIdsKey || inviteStatusesLoadedKey === `${inviteIdsKey}#${inviteTick}`;
  const hasPendingInviteCard = useMemo(
    () => hasUnresolvedPendingInvite(messages, user?.id, inviteStatuses, supersededInviteCards),
    [messages, user?.id, inviteStatuses, supersededInviteCards],
  );
  const pendingInviteRef = useRef(false);
  useEffect(() => { pendingInviteRef.current = hasPendingInviteCard; }, [hasPendingInviteCard]);
  const isTabVisible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';
  const canMarkActiveChatRead = (!isNarrow || mobileShowChat) && isTabVisible();
  const canMarkReadRef = useRef(canMarkActiveChatRead);
  useEffect(() => { canMarkReadRef.current = canMarkActiveChatRead; }, [canMarkActiveChatRead]);

  // fixes-1215b: group threads (roommate group chats + listing-inquiry groups) use group_messages.
  const activeGroupId = useMemo(
    () => conversations.find((c) => c.matchId === activeMatchId)?.groupId || null,
    [conversations, activeMatchId],
  );
  // CTO-63: typing state, same presence channel as native. Rendering waits for Designer's Messages spec.
  const typing = useConversationTyping(activeGroupId ? null : (activeMatchId || null), user?.id);

  const reloadGroupMessages = useCallback(async (groupId: string, threadId: string) => {
    const rows = await getGroupMessages(groupId, { limit: 200 });
    if (activeMatchRef.current !== threadId) return;
    setMessages(rows.map(groupRowToDB));
  }, []);

  useEffect(() => {
    if (!activeMatchId || !user?.id || !activeGroupId) return;
    const threadId = activeMatchId;
    const groupId = activeGroupId;
    let cancelled = false;
    setMsgError(null);
    setMsgLoading(true);
    setMessages([]);
    reloadGroupMessages(groupId, threadId)
      .catch((e: any) => { if (!cancelled && activeMatchRef.current === threadId) setMsgError(e?.message || 'Could not load messages'); })
      .finally(() => { if (!cancelled && activeMatchRef.current === threadId) setMsgLoading(false); });
    setConversations((curr) => {
      const next = curr.map((c) => (c.matchId === threadId && c.unreadCount ? { ...c, unreadCount: 0 } : c));
      syncSidebarUnreadFromRows(next);
      return next;
    });
    markGroupMessagesAsRead(user.id, groupId)
      .then(() => {
        if (!cancelled) {
          setConversations((curr) => {
            const next = curr.map((c) => (c.matchId === threadId && c.unreadCount ? { ...c, unreadCount: 0 } : c));
            syncSidebarUnreadFromRows(next);
            return next;
          });
        }
        notifySidebarRefresh();
      })
      .catch(() => { /* no-op */ });
    const sub = subscribeToGroupMessages(groupId, (incoming) => {
      if (cancelled || activeMatchRef.current !== threadId) return;
      const row = groupRowToDB(incoming);
      setMessages((curr) => {
        if (curr.some((m) => m.id === row.id)) return curr;
        const tempIdx = curr.findIndex((m) => m.id.startsWith('temp-') && m.sender_id === row.sender_id && m.content === row.content);
        if (tempIdx >= 0) { const next = curr.slice(); next[tempIdx] = row; return next; }
        return [...curr, row];
      });
      setConversations((curr) => curr.map((c) => (c.matchId === threadId ? { ...c, lastMessage: formatGroupInvitePreview(row.content, row.sender_id, user.id, row.message_type), lastMessageSenderId: row.sender_id, lastMessageType: row.message_type, lastMessageAt: row.created_at } : c)));
      if (row.sender_id !== user.id) {
        setConversations((curr) => curr.map((c) => (c.matchId === threadId && c.unreadCount ? { ...c, unreadCount: 0 } : c)));
        markGroupMessagesAsRead(user.id, groupId).then(() => notifySidebarRefresh()).catch(() => { /* no-op */ });
      }
    });
    return () => {
      cancelled = true;
      try { sub.unsubscribe(); } catch { /* no-op */ }
    };
  }, [activeMatchId, activeGroupId, user?.id, reloadGroupMessages]);

  // CTO-63: live read receipts (free for everyone).
  useEffect(() => {
    if (!activeMatchId || activeGroupId || !user?.id) return;
    const cleanup = subscribeToMessageReads(activeMatchId, (row) => {
      setMessages((curr) => curr.map((m) => (m.id === row.id ? { ...m, read: row.read ?? m.read, read_at: row.read_at ?? m.read_at } : m)));
    });
    return () => { try { cleanup(); } catch { /* no-op */ } };
  }, [activeMatchId, activeGroupId, user?.id]);

  useEffect(() => {
    if (!activeMatchId || !user?.id) {
      setMessages([]);
      return;
    }
    if (activeGroupId || activeMatchId.startsWith('group-') || activeMatchId.startsWith('conv-interest-')) return;   // group thread: handled above
    let cancelled = false;
    setMsgError(null);
    setMsgLoading(true);
    setMessages([]);
    const threadId = activeMatchId;
    setLoadedForMatchId(null);
    setInviteStatuses({});
    setInviteStatusesLoadedKey('');
    (async () => {
      try {
        const rows = await getMessages(activeMatchId, 100, 0);
        if (cancelled || activeMatchRef.current !== activeMatchId) return;
        setMessages(rows as DBMessage[]);
        setLoadedForMatchId(threadId);
      } catch (e: any) {
        if (cancelled || activeMatchRef.current !== activeMatchId) return;
        setMsgError(e?.message || 'Could not load messages');
      } finally {
        if (!cancelled && activeMatchRef.current === activeMatchId) setMsgLoading(false);
      }
    })();

    const cleanup = subscribeToMessages(activeMatchId, (incoming: any) => {
      if (incoming.sender_id === user.id) {
        setMessages((curr) => {
          if (curr.some((m) => m.id === incoming.id)) return curr;
          const tempIdx = curr.findIndex(
            (m) => m.id.startsWith('temp-') && m.sender_id === user.id && m.content === incoming.content,
          );
          if (tempIdx >= 0) {
            const next = curr.slice();
            next[tempIdx] = incoming as DBMessage;
            return next;
          }
          return [...curr, incoming as DBMessage];
        });
        return;
      }
      setMessages((curr) => (curr.some((m) => m.id === incoming.id) ? curr : [...curr, incoming as DBMessage]));
      if (incoming.message_type !== 'group_invite' && !pendingInviteRef.current && canMarkReadRef.current) {
        setConversations((curr) => curr.map((c) => (c.matchId === threadId && c.unreadCount ? { ...c, unreadCount: 0 } : c)));
        markMessagesAsRead(user.id, threadId).then(() => notifySidebarRefresh()).catch(() => { /* no-op */ });
      }
    });

    return () => {
      cancelled = true;
      try { (cleanup as any)?.(); } catch { /* no-op */ }
    };
  }, [activeMatchId, activeGroupId, user?.id]);

  // Pass 9 fix: only mark 1:1 DM read once messages & invite statuses load, pane/tab are visible, and no invite card is Pending.
  useEffect(() => {
    if (!activeMatchId || !user?.id || activeGroupId || msgLoading || loadedForMatchId !== activeMatchId) return;
    if (activeMatchId.startsWith('group-') || activeMatchId.startsWith('conv-interest-')) return;
    if (!canMarkActiveChatRead || !inviteStatusesReady || hasPendingInviteCard) return;
    let cancelled = false;
    const threadId = activeMatchId;
    setConversations((curr) => {
      const next = curr.map((c) => (c.matchId === threadId && c.unreadCount ? { ...c, unreadCount: 0 } : c));
      syncSidebarUnreadFromRows(next);
      return next;
    });
    markMessagesAsRead(user.id, threadId)
      .then(() => {
        if (!cancelled) {
          setConversations((curr) => {
            const next = curr.map((c) => (c.matchId === threadId && c.unreadCount ? { ...c, unreadCount: 0 } : c));
            syncSidebarUnreadFromRows(next);
            return next;
          });
        }
        notifySidebarRefresh();
      })
      .catch(() => { /* no-op */ });
    return () => { cancelled = true; };
  }, [activeMatchId, activeGroupId, user?.id, msgLoading, loadedForMatchId, canMarkActiveChatRead, inviteStatusesReady, hasPendingInviteCard]);

  useEffect(() => {
    if (messages.length > 0 && scrollRef.current) {
      try { scrollRef.current.scrollToEnd({ animated: true }); } catch { /* no-op */ }
    }
  }, [messages.length]);

  const visibleConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = isHostViewer ? filterHostMessages(conversations, hostFilter) : conversations;
    return base.filter((c) => {
      const name = displayNameOf(c.participant, '') || c.participant?.name || '';
      if (q && !name.toLowerCase().includes(q)) return false;
      if (isHostViewer || tab === 'all') return true;
      if (tab === 'hosts') return !!(c.hostId || c.isInquiryThread || c.isSoloInquiry || c.listingTitle);
      if (tab === 'groups') return !!c.groupId;
      return !c.hostId && !c.groupId && !c.isInquiryThread && !c.isSoloInquiry;
    });
  }, [conversations, search, tab, isHostViewer, hostFilter]);

  const [hydratedListingTitles, setHydratedListingTitles] = useState<Record<string, string>>({});
  const [activeRoomLabel, setActiveRoomLabel] = useState<string | null>(null);
  const activeConvRaw = useMemo(
    () => conversations.find((c) => c.matchId === activeMatchId) || null,
    [conversations, activeMatchId],
  );
  const activeConv = useMemo(() => {
    if (!activeConvRaw) return null;
    const matchesTarget = !!targetMatchId && activeConvRaw.matchId === targetMatchId;
    const lid = activeConvRaw.listingId || (matchesTarget ? targetListingId : null) || null;
    const lTitle = activeConvRaw.listingTitle
      || (lid ? hydratedListingTitles[lid] : null)
      || (matchesTarget ? targetListingTitle : null)
      || null;
    if (lid === activeConvRaw.listingId && lTitle === activeConvRaw.listingTitle) return activeConvRaw;
    return { ...activeConvRaw, listingId: lid, listingTitle: lTitle };
  }, [activeConvRaw, targetMatchId, targetListingId, targetListingTitle, hydratedListingTitles]);
  useEffect(() => {
    const lid = activeConv?.listingId;
    if (!lid || activeConv?.listingTitle || hydratedListingTitles[lid]) return;
    let alive = true;
    supabase.from('listings').select('id, title').eq('id', lid).maybeSingle()
      .then(({ data }) => {
        if (alive && (data as any)?.title) {
          setHydratedListingTitles((prev) => (prev[lid] ? prev : { ...prev, [lid]: String((data as any).title) }));
        }
      })
      .catch(() => { /* non-blocking */ });
    return () => { alive = false; };
  }, [activeConv?.listingId, activeConv?.listingTitle, hydratedListingTitles]);
  useEffect(() => {
    setActiveRoomLabel(null);
    const lid = activeConv?.listingId;
    if (!lid || !user?.id) return;
    let alive = true;
    fetchRoomLabelForListingUsers(lid, [user.id, activeConv?.participant?.id])
      .then((label) => { if (alive) setActiveRoomLabel(label); })
      .catch(() => { /* non-blocking */ });
    return () => { alive = false; };
  }, [activeConv?.listingId, user?.id, activeConv?.participant?.id]);

  const send = useCallback(async () => {
    if (!user?.id || !activeMatchId || sending) return;
    const checked = checkMessageText(draft);
    if (!checked.ok) { if (draft.trim()) notify(checked.error); return; }
    const text = checked.text;
    setSending(true);
    const optimistic: DBMessage = {
      id: `temp-${Date.now()}`,
      match_id: activeMatchId,
      sender_id: user.id,
      content: text,
      created_at: new Date().toISOString(),
    };
    setMessages((curr) => [...curr, optimistic]);
    setDraft('');
    try {
      if (activeGroupId) {
        const threadId = activeMatchId;
        const savedGroupMsg = await sendGroupMessage(user.id, activeGroupId, text);
        if (savedGroupMsg) {
          const row = groupRowToDB(savedGroupMsg);
          setMessages((curr) => {
            const hasReal = curr.some((m) => m.id === row.id);
            const withoutTemp = curr.filter((m) => m.id !== optimistic.id);
            return hasReal ? withoutTemp : [...withoutTemp, row];
          });
          setConversations((curr) =>
            curr.map((c) => (c.matchId === threadId ? { ...c, lastMessage: text, lastMessageAt: row.created_at || optimistic.created_at } : c)),
          );
        } else {
          setConversations((curr) =>
            curr.map((c) => (c.matchId === threadId ? { ...c, lastMessage: text, lastMessageAt: optimistic.created_at } : c)),
          );
          reloadGroupMessages(activeGroupId, threadId).catch(() => { /* keep the optimistic row */ });
        }
        return;
      }
      const saved = (await sendMessage(user.id, activeMatchId, text)) as DBMessage;
      setMessages((curr) => {
        const hasReal = curr.some((m) => m.id === saved.id);
        const withoutTemp = curr.filter((m) => m.id !== optimistic.id);
        return hasReal ? withoutTemp : [...withoutTemp, saved];
      });
      setConversations((curr) =>
        curr.map((c) =>
          c.matchId === activeMatchId
            ? { ...c, lastMessage: text, lastMessageAt: saved.created_at || optimistic.created_at }
            : c,
        ),
      );
    } catch (e: any) {
      setMessages((curr) => curr.filter((m) => m.id !== optimistic.id));
      setDraft(text);
      notify(e?.message || 'Could not send message');
    } finally {
      setSending(false);
      try { inputRef.current?.focus(); } catch { /* no-op */ }
    }
  }, [draft, user?.id, activeMatchId, activeGroupId, sending, reloadGroupMessages]);

  const otherUserId = activeConv?.participant?.id;
  const otherName = displayNameOf(activeConv?.participant, 'this person');

  // group-invites-1215: inviteStatuses / supersededInviteCards / inviteTick are hoisted above the read-receipt effect.
  const hasAnyPendingInvite = useMemo(
    () => messages.some((m) => m.message_type === 'group_invite' && m.metadata?.inviteId && !supersededInviteCards.has(m.id) && inviteStatuses[m.metadata.inviteId] === 'pending'),
    [messages, inviteStatuses, supersededInviteCards],
  );
  const showGroupActions = !!activeConv && !activeConv.isGroup && !activeConv.listingId && !isHost
    && activeConv.participant?.role === 'renter' && !!otherUserId && !!user?.id && !hasAnyPendingInvite;

  const onReport = useCallback(async (reason: string, details?: string) => {
    if (!user?.id || !otherUserId || !activeMatchId) throw new Error('Open a conversation first.');
    await reportUser(user.id, otherUserId, reason, chatReportDetails(activeMatchId, details));
  }, [user?.id, otherUserId, activeMatchId]);

  const onBlock = useCallback(async () => {
    if (!user?.id || !otherUserId) throw new Error('Open a conversation first.');
    try {
      await blockUser(user.id, otherUserId);
    } catch (e: any) {
      if (!isAlreadyBlockedError(e)) throw e;
    }
    const blockedMatch = activeMatchId;
    setConversations((curr) => curr.filter((c) => c.matchId !== blockedMatch && c.participant?.id !== otherUserId));
    setActiveMatchId(null);
  }, [user?.id, otherUserId, activeMatchId]);

  if (!user?.id) {
    return (
      <MessagesShell isHost={isHost}>
        <View style={s.guest}>
          <Text style={s.guestTitle}>Sign in to see your messages</Text>
          <Text style={s.guestSub}>Match with roommates and chat in real time.</Text>
          <Pressable style={s.guestBtn} onPress={() => { try { nav.navigate('Login' as any); } catch { /* no-op */ } }}>
            <Text style={s.guestBtnText}>Sign in</Text>
          </Pressable>
        </View>
      </MessagesShell>
    );
  }

  const showList = !isNarrow || !mobileShowChat || !activeConv;
  const showChat = !isNarrow || (mobileShowChat && !!activeConv);

  return (
    <MessagesShell isHost={isHost} focusedChat={isNarrow && showChat}>
    <View style={[s.layout, { height: '100%' as any, minHeight: 0 }]}>
      {showList ? (
      <View style={[s.list, isNarrow && s.listNarrow]}>
        <View style={s.listHeader}>
          <Text style={s.listTitle}>Messages</Text>
          <TextInput
            placeholder="Search conversations"
            placeholderTextColor={C.ink4}
            value={search}
            onChangeText={setSearch}
            style={s.search}
          />
        </View>

        {isHostViewer ? (
          <View style={s.hostSegmentRow} accessibilityRole="tablist" accessibilityLabel="Message filters" testID="host-messages-filters">
            {([
              { key: 'all', label: 'All' },
              { key: 'inquiries', label: 'Inquiries' },
              { key: 'matches', label: 'Matches' },
              { key: 'groups', label: 'Groups' },
            ] as const).map((item) => {
              const on = hostFilter === item.key;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => setHostFilter(item.key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  testID={'host-messages-filter-' + item.key}
                  style={[s.hostSegmentBtn, on && s.hostSegmentBtnOn]}
                >
                  <Text style={[s.hostSegmentText, on && s.hostSegmentTextOn]} numberOfLines={1}>{item.label}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        <RenterInvitesPanel compact />
        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingBottom: 10 }} testID="messages-segment-bar">
          <Pressable
            onPress={() => setInboxSegment('chats')}
            style={{
              flex: 1, minHeight: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
              backgroundColor: inboxSegment === 'chats' ? '#FF5A4A' : '#FFFFFF',
              borderWidth: 1, borderColor: inboxSegment === 'chats' ? '#FF5A4A' : '#E5E7EB',
            }}
            testID="messages-tab-chats"
          >
            <Text style={{ fontSize: 14, fontWeight: '700', color: '#111111' }}>Chats</Text>
          </Pressable>
          <Pressable
            onPress={() => setInboxSegment('requests')}
            style={{
              flex: 1, minHeight: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6,
              backgroundColor: inboxSegment === 'requests' ? '#FF5A4A' : '#FFFFFF',
              borderWidth: 1, borderColor: inboxSegment === 'requests' ? '#FF5A4A' : '#E5E7EB',
            }}
            testID="messages-tab-requests"
          >
            <Text style={{ fontSize: 14, fontWeight: '700', color: '#111111' }}>Requests</Text>
            {superRequests.length > 0 ? (
              <View style={{ minWidth: 20, height: 20, borderRadius: 10, backgroundColor: inboxSegment === 'requests' ? '#111111' : '#FFE9E6', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: inboxSegment === 'requests' ? '#FFFFFF' : '#111111' }}>{superRequests.length}</Text>
              </View>
            ) : null}
          </Pressable>
        </View>
        {inboxSegment === 'requests' ? (
          <SuperMessageRequestsPanel
            requests={superRequests}
            undeliveredSent={undeliveredSent}
            loading={superReqLoading}
            onRefresh={() => { void loadSuperRequests(); void loadConversations(); }}
            onOpenChat={(matchId) => {
              setInboxSegment('chats');
              void loadConversations();
              setActiveMatchId(matchId);
              if (isNarrow) setMobileShowChat(true);
            }}
          />
        ) : (<ScrollView style={{ flex: 1 }}>
          {convLoading ? (
            <View style={{ padding: 32, alignItems: 'center' }}>
              <ActivityIndicator color={C.primary} />
            </View>
          ) : convError ? (
            <View style={{ padding: 24 }}>
              <Text style={s.emptyTitle}>Could not load conversations</Text>
              <Text style={s.emptySub}>{convError}</Text>
              <Pressable style={s.retryBtn} onPress={loadConversations}>
                <Text style={s.retryBtnText}>Try again</Text>
              </Pressable>
            </View>
          ) : visibleConversations.length === 0 ? (
            <View style={{ padding: 24 }}>
              <Text style={s.emptyTitle}>
                {tab === 'hosts'
                  ? 'No host conversations'
                  : tab === 'groups'
                  ? 'No group conversations'
                  : tab === 'roommates'
                  ? 'No roommate conversations'
                  : 'No conversations yet'}
              </Text>
              <Text style={s.emptySub}>
                {isHost
                  ? 'Messages from interested renters and applicants will appear here.'
                  : tab === 'hosts' || isWholeRenterProfile(user)
                  ? 'Reach out to a host from a listing to start a conversation.'
                  : tab === 'groups' || isGroupSeekerProfile(user)
                  ? 'Join or create a group to start chatting.'
                  : 'Match with roommates to start chatting.'}
              </Text>
            </View>
          ) : (
            visibleConversations.map((c) => {
              const isActive = c.matchId === activeMatchId;
              const name = displayNameOf(c.participant, 'Unknown');
              const grad = pickGradient(c.participant?.id || c.matchId);
              return (
                <Pressable key={c.matchId} style={[s.row, isActive && s.rowActive]} onPress={() => { setActiveMatchId(c.matchId); if (isNarrow) setMobileShowChat(true); }}>
                  <Avatar initials={initialsFor(name)} size={48} gradient={grad} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 2 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 }}>
                        <Text style={s.rowName} numberOfLines={1}>{name}</Text>
                        <Text style={{ fontSize: 14, fontWeight: '600', color: C.ink3, borderWidth: 1, borderColor: C.line, borderRadius: 6, paddingHorizontal: 6 }} testID="chat-row-tag">
                          {chatRowTag({ id: c.matchId, listingId: c.listingId, participant: c.participant, isInquiryThread: !!(c.isInquiryThread || (c as any).isSoloInquiry || (c as any).listingTitle || (!isHost && isHostThread(c))), isGroup: !!c.isGroup }, isHost)}
                        </Text>
                      </View>
                      <Text style={[s.rowTime, c.unreadCount ? { color: C.primary, fontWeight: '700' } : null]}>
                        {formatRelativeTime(c.lastMessageAt)}
                      </Text>
                    </View>
                    {!(c as any).isGroup && !(c as any).groupId ? <HostRenterGender renterId={c.participant?.id} /> : null}
                    <Text style={[s.rowLast, c.unreadCount ? { color: C.ink, fontWeight: '600' } : null]} numberOfLines={1}>
                      {formatGroupInvitePreview(c.lastMessage, c.lastMessageSenderId, user?.id, c.lastMessageType) || 'Say hi to start the conversation'}
                    </Text>
                  </View>
                  {c.unreadCount ? (
                    <View style={s.unreadDot}><Text style={{ color: C.onPrimary, fontSize: 14, fontWeight: '700' }}>{c.unreadCount}</Text></View>
                  ) : null}
                </Pressable>
              );
            })
          )}
        </ScrollView>
        )}
      </View>
      ) : null}

      {showChat ? (
      <View style={[s.chat, isNarrow && s.chatNarrow]}>
        {activeConv ? (
          <>
            <View testID="chat-header" style={[s.chatHeader, isNarrow && { paddingHorizontal: width < 360 ? 6 : 10, paddingVertical: 8, flexWrap: 'nowrap', gap: 4 }]}>
              <View style={{ flexDirection: 'row', gap: isNarrow ? 6 : 10, alignItems: 'center', flex: 1, minWidth: 0, marginRight: isNarrow ? 2 : 10 }}>
                {isNarrow ? (
                  <Pressable
                    onPress={() => setMobileShowChat(false)}
                    accessibilityRole="button"
                    accessibilityLabel="Back to conversations"
                    style={{ paddingVertical: 6, paddingHorizontal: 2, borderRadius: 8, flexShrink: 0, minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink }}>←</Text>
                  </Pressable>
                ) : null}
                {width >= 360 && !(isNarrow && activeConv.isGroup && width < 480) ? (
                <Avatar
                  initials={initialsFor(displayNameOf(activeConv.participant, ''))}
                  size={isNarrow ? 36 : 44}
                  gradient={pickGradient(activeConv.participant?.id || activeConv.matchId)}
                  style={{ flexShrink: 0 }}
                />
                ) : null}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontWeight: '700', color: C.ink, fontSize: 15 }} numberOfLines={1} ellipsizeMode="tail">
                    {displayNameOf(activeConv.participant, 'Unknown')}
                  </Text>
                  {!activeConv.isGroup ? <HostRenterGender renterId={activeConv.participant?.id} /> : null}
                  {!activeConv.isGroup && activeConv.listingId ? (
                    <Pressable
                      accessibilityRole="link"
                      onPress={() => { try { nav.navigate('WebListingDetail' as any, { listingId: activeConv.listingId }); } catch { /* no-op */ } }}
                      testID="messages-listing-link"
                      style={{ maxWidth: '100%' }}
                    >
                      <Text style={{ fontSize: 14, color: C.primaryText, textDecorationLine: 'underline' }} numberOfLines={1} ellipsizeMode="tail">
                        {`Listing: ${activeConv.listingTitle || 'View listing'}${activeRoomLabel ? ` · ${activeRoomLabel}` : ''}${activeConv.participant?.city ? ` · ${activeConv.participant.city}` : ''}`}
                      </Text>
                    </Pressable>
                  ) : (
                    <Text style={{ fontSize: 14, color: C.ink3 }} numberOfLines={1} ellipsizeMode="tail">
                      {activeConv.isGroup
                        ? (activeConv.memberCount ? `Group chat · ${activeConv.memberCount} member${activeConv.memberCount === 1 ? '' : 's'}` : 'Group chat')
                        : (activeConv.participant?.city || activeConv.matchType || '')}
                    </Text>
                  )}
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: isNarrow ? 2 : 10, alignItems: 'center', flexShrink: 0 }}>
                {isNarrow ? <AIFloatingButton onPress={() => nav.navigate('WebAIAssistant')} position="inline" size="sm" /> : null}
                {activeConv.isGroup && activeConv.groupId ? (
                  <Pressable
                    onPress={() => { try { nav.navigate('WebGroupInfo' as any, { id: activeConv.groupId, groupId: activeConv.groupId }); } catch { /* no-op */ } }}
                    style={[s.safetyBtn, isNarrow && s.headerIconBtn]}
                    accessibilityRole="button"
                    accessibilityLabel="Group info"
                    testID="chat-group-info"
                  >
                    {isNarrow ? <Feather name="settings" size={19} color={C.ink2} /> : <Text style={s.safetyBtnText}>Group info</Text>}
                  </Pressable>
                ) : null}
                {typeof activeConv.compatibilityScore === 'number' ? (
                  <Badge variant="primary">{`${Math.round(activeConv.compatibilityScore)}% match`}</Badge>
                ) : null}
                {!activeConv.isGroup && otherUserId ? (
                  <Pressable
                    onPress={() => {
                      const target = activeConv.matchType === 'roommate' ? 'WebRoommateDetail' : 'WebRenterProfileDetail';
                      try { nav.navigate(target as any, { userId: otherUserId }); } catch { /* no-op */ }
                    }}
                    style={[s.safetyBtn, isNarrow && s.headerIconBtn]}
                    accessibilityRole="button"
                    accessibilityLabel={`View profile of ${otherName}`}
                    testID="chat-view-profile"
                  >
                    {isNarrow ? <Feather name="user" size={19} color={C.ink2} /> : <Text style={s.safetyBtnText}>View profile</Text>}
                  </Pressable>
                ) : null}
                {activeConv.isGroup && activeConv.groupId ? (
                  <Pressable
                    onPress={() => setGroupSafetyOpen(true)}
                    style={[s.safetyBtn, isNarrow && s.headerIconBtn]}
                    accessibilityRole="button"
                    accessibilityLabel="Report or block"
                    testID="group-chat-report-block"
                  >
                    {isNarrow ? <Feather name="flag" size={19} color={C.ink2} /> : <Text style={s.safetyBtnText}>Report or block</Text>}
                  </Pressable>
                ) : null}
                {!activeConv.isGroup && otherUserId ? (
                  <Pressable
                    onPress={() => setSafetyOpen(true)}
                    style={[s.safetyBtn, isNarrow && s.headerIconBtn]}
                    accessibilityRole="button"
                    accessibilityLabel={`Report or block ${otherName}`}
                    testID="chat-report-block"
                  >
                    {isNarrow ? <Feather name="flag" size={19} color={C.ink2} /> : <Text style={s.safetyBtnText}>Report or block</Text>}
                  </Pressable>
                ) : null}
              </View>
            </View>

            {showGroupActions ? (
              <View style={{ paddingHorizontal: 20, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line }}>
                <WebGroupAddActions key={otherUserId} viewerId={user.id} otherUserId={otherUserId!} otherName={otherName} testIDPrefix="chat-group" />
              </View>
            ) : null}

            <WebSafeChatBanner conversationId={activeConv.matchId} />

            {activeGroupId && !activeConv.isInquiryThread ? <GroupChatShareBar onPress={() => setListingPickerOpen(true)} /> : null}

            <ScrollView ref={scrollRef} style={{ flex: 1, minHeight: 0, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: isNarrow ? 12 : 24 }}>
              {msgLoading ? (
                <View style={{ alignItems: 'center', padding: 24 }}>
                  <ActivityIndicator color={C.primary} />
                </View>
              ) : msgError ? (
                <Text style={[s.matchInfo, { color: '#E11D48' }]}>{msgError}</Text>
              ) : messages.length === 0 ? (
                <Text style={s.matchInfo}>Say hi to start the conversation.</Text>
              ) : (
                messages.map((m) => {
                  if (m.message_type === 'group_invite' && m.metadata?.inviteId && !activeGroupId) {
                    return (
                      <View key={m.id} style={{ alignItems: m.sender_id === user.id ? 'flex-end' : 'flex-start' }}>
                        <WebGroupInviteCard
                          message={m}
                          viewerId={user.id}
                          otherUserId={otherUserId}
                          status={inviteStatuses[m.metadata.inviteId]}
                          superseded={supersededInviteCards.has(m.id)}
                          onChanged={() => setInviteTick((t) => t + 1)}
                        />
                      </View>
                    );
                  }
                  const isMe = m.sender_id === user.id;
                  const senderLabel = activeGroupId && !isMe ? (m.sender_name || 'Member') : null;
                  if (activeGroupId && sharedListingIdOf(m)) {
                    return (
                      <View key={m.id} testID="group-listing-row" style={{ flexDirection: 'row', justifyContent: isMe ? 'flex-end' : 'flex-start', marginBottom: 16, width: '100%', minWidth: 0 }}>
                        <View style={{ maxWidth: 420, width: '85%' as any, minWidth: 0, alignItems: isMe ? 'flex-end' : 'flex-start' }}>
                          {senderLabel ? <Text style={[s.senderName, { maxWidth: '100%', marginBottom: 2 }]} numberOfLines={1} ellipsizeMode="tail" testID="group-msg-sender">{senderLabel}</Text> : null}
                          <GroupListingMessageBlock message={m} groupId={activeGroupId} viewerId={user.id} isMe={isMe} textColor={C.ink} canShortlist={!activeConv.isInquiryThread} fill />
                          <Text style={[s.bubbleTime, { marginTop: 4 }]}>{formatBubbleTime(m.created_at)}</Text>
                        </View>
                      </View>
                    );
                  }
                  return (
                    <Bubble
                      key={m.id}
                      footer={isMe && !activeGroupId && !String(m.id).startsWith('temp-') ? <WebReadReceipt read={isMessageRead(m)} /> : null}
                      side={isMe ? 'me' : 'them'}
                      avatar={!isMe ? (
                        <Avatar
                          initials={initialsFor(senderLabel || displayNameOf(activeConv.participant, ''))}
                          size={32}
                          gradient={pickGradient(senderLabel ? m.sender_id : (activeConv.participant?.id || activeConv.matchId))}
                        />
                      ) : undefined}
                    >
                      {senderLabel ? <Text style={s.senderName} testID="group-msg-sender">{senderLabel + '\n'}</Text> : null}
                      {hasListingLink(m.content) ? (
                        <ListingLinkText segments={splitListingLinks(m.content)} color={isMe ? C.onPrimary : C.ink} onOpen={(lid) => { try { nav.navigate('WebListingDetail' as any, { listingId: lid }); } catch { /* no-op */ } }} />
                      ) : m.content}
                      <Text style={[s.bubbleTime, isMe ? { color: 'rgba(17,17,17,0.72)' } : null]}>
                        {formatBubbleTime(m.created_at)}
                      </Text>
                    </Bubble>
                  );
                })
              )}
            </ScrollView>

            <View testID="chat-composer" style={[s.composer, isNarrow && { paddingHorizontal: 8, paddingVertical: 8, gap: 6 }]}>
              <TextInput
                ref={inputRef}
                value={draft}
                onChangeText={(t) => { setDraft(t); typing.notifyTyping(t.length > 0); }}
                placeholder={isHostViewer ? 'Write a message' : 'Type a message...'}
                placeholderTextColor={C.ink4}
                style={s.composerInput}
                onSubmitEditing={send}
                returnKeyType="send"
                blurOnSubmit={false}
                maxLength={MESSAGE_MAX_LENGTH}
                accessibilityLabel="Message"
                testID="chat-composer-input"
              />
              {charactersLeft(draft) !== null ? (
                <Text style={s.counter} accessibilityLiveRegion="polite">{`${charactersLeft(draft)} left`}</Text>
              ) : null}
              <Pressable
                style={[s.sendBtn, (!draft.trim() || sending) && { opacity: 0.5 }]}
                onPress={send}
                disabled={!draft.trim() || sending}
                accessibilityRole="button"
                accessibilityLabel="Send"
                {...a11yState({ disabled: !draft.trim() || sending, busy: sending })}
                testID="chat-send"
              >
                {isHostViewer ? (
                  <Feather name="send" size={18} color={HOST_D3.inkOnCoral} />
                ) : (
                  <Text style={{ color: C.onPrimary, fontWeight: '700', fontSize: 14 }}>{sending ? 'Sending…' : 'Send'}</Text>
                )}
              </Pressable>
            </View>
            {isHostViewer ? (
              <View style={s.rhomeTipBar} testID="messages-rhome-tip">
                <Text style={s.rhomeTipText}>Keep messages and applications inside Rhome</Text>
              </View>
            ) : null}
          </>
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
            <Text style={s.emptyTitle}>Select a conversation</Text>
            <Text style={s.emptySub}>Pick someone on the left to start chatting.</Text>
          </View>
        )}
      </View>
      ) : null}
    </View>
    <ReportBlockSheet
      visible={groupSafetyOpen && !!activeConv?.isGroup && !!activeConv?.groupId}
      onClose={() => setGroupSafetyOpen(false)}
      userName={(activeConv as any)?.groupName || 'this group'}
      type="group"
      onReport={async (reason, details) => {
        if (!user?.id || !activeConv?.groupId) throw new Error('Open a group chat first.');
        await reportGroup(user.id, activeConv.groupId, reason, details);
      }}
    />
    <ReportBlockSheet
      visible={safetyOpen && !!otherUserId}
      onClose={() => setSafetyOpen(false)}
      userName={otherName}
      type="user"
      onReport={onReport}
      onBlock={onBlock}
    />
      {listingPickerOpen && activeGroupId ? (
        <GroupChatListingPicker visible={listingPickerOpen} groupId={activeGroupId} groupName={(activeConv as any)?.groupName || null} onClose={() => setListingPickerOpen(false)} onSent={() => { if (activeGroupId && activeMatchId) void reloadGroupMessages(activeGroupId, activeMatchId); }} />
      ) : null}
    </MessagesShell>
  );
}

const Bubble = ({ side, children, avatar, footer }: { side: 'me' | 'them'; children: React.ReactNode; avatar?: React.ReactNode; footer?: React.ReactNode }) => (
  <View style={{ flexDirection: 'row', justifyContent: side === 'me' ? 'flex-end' : 'flex-start', marginBottom: 16, gap: 12 }}>
    {side === 'them' && avatar ? avatar : null}
    <View style={{ maxWidth: '60%' as any }}>
      <View style={{
        backgroundColor: side === 'me' ? C.primary : C.bg,
        paddingHorizontal: 16, paddingVertical: 12,
        borderRadius: 18,
      }}>
        <Text style={{ color: side === 'me' ? C.onPrimary : C.ink, fontSize: 14, lineHeight: 20 }}>{children}</Text>
      </View>
      {footer ?? null}
    </View>
  </View>
);

const s = StyleSheet.create({
  senderName: { fontSize: 14, fontWeight: '700', color: C.primaryText },
  layout: { flex: 1, flexDirection: 'row', height: '100vh' as any, backgroundColor: C.bg, width: '100%', maxWidth: '100%', minWidth: 0, overflow: 'hidden' },
  list: { width: 360, borderRightWidth: 1, borderRightColor: C.line, flexDirection: 'column', minWidth: 0 },
  listNarrow: { flex: 1, width: '100%', maxWidth: '100%', borderRightWidth: 0 },
  listHeader: { padding: 20, borderBottomWidth: 1, borderBottomColor: C.line },
  listTitle: { fontSize: 22, fontWeight: '800', color: C.ink, marginBottom: 14 },
  search: {
    paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: C.line,
    backgroundColor: C.bg2, fontSize: 16, color: C.ink,
    ...(({ outlineStyle: 'none' } as any)),
  },
  hostSegmentRow: { flexDirection: 'row', gap: 6, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: HOST_D3.border, backgroundColor: HOST_D3.card },
  hostSegmentBtn: { flex: 1, minHeight: 40, borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, backgroundColor: HOST_D3.canvas },
  hostSegmentBtnOn: { backgroundColor: HOST_D3.coral },
  hostSegmentText: { fontSize: 14, fontWeight: '600', color: HOST_D3.secondary },
  hostSegmentTextOn: { color: HOST_D3.inkOnCoral, fontWeight: '800' },
  rhomeTipBar: { paddingHorizontal: 16, paddingVertical: 6, backgroundColor: HOST_D3.card, borderTopWidth: 1, borderTopColor: HOST_D3.hairline, alignItems: 'center' },
  rhomeTipText: { fontSize: 14, color: HOST_D3.secondary },
  filterTabs: { flexDirection: 'row', gap: 4, padding: 12, borderBottomWidth: 1, borderBottomColor: C.line },
  filterTab: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  filterTabActive: { backgroundColor: C.primaryLight },
  filterTabText: { fontSize: 14, color: C.ink3, fontWeight: '600' },
  filterTabTextActive: { color: C.primaryDark, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 12, padding: 16, borderBottomWidth: 1, borderBottomColor: C.lineLight, alignItems: 'center' },
  rowActive: { backgroundColor: C.primaryLight, borderLeftWidth: 3, borderLeftColor: C.primary },
  rowName: { fontWeight: '700', color: C.ink, fontSize: 15 },
  rowTime: { fontSize: 14, color: C.ink3 },
  rowLast: { fontSize: 14, color: C.ink3 },
  unreadDot: {
    width: 22, height: 22, borderRadius: 999, backgroundColor: C.primary,
    alignItems: 'center', justifyContent: 'center',
  },

  emptyTitle: { fontSize: 16, fontWeight: '700', color: C.ink, marginBottom: 6 },
  emptySub: { fontSize: 14, color: C.ink3, lineHeight: 18 },
  retryBtn: { marginTop: 12, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 8, borderWidth: 1, borderColor: C.line, alignSelf: 'flex-start' },
  retryBtnText: { fontSize: 14, fontWeight: '700', color: C.ink },

  guest: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 },
  guestTitle: { fontSize: 22, fontWeight: '800', color: C.ink, marginBottom: 8 },
  guestSub: { fontSize: 14, color: C.ink3, marginBottom: 20, textAlign: 'center' },
  guestBtn: { backgroundColor: C.primary, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 10 },
  guestBtnText: { color: C.onPrimary, fontWeight: '700', fontSize: 14 },

  chat: { flex: 1, flexDirection: 'column', minWidth: 0, minHeight: 0, maxWidth: '100%' },
  chatNarrow: { width: '100%', maxWidth: '100%' },
  chatHeader: {
    padding: 16, paddingHorizontal: 24, borderBottomWidth: 1, borderBottomColor: C.line,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: C.bg,
  },
  matchInfo: { textAlign: 'center', color: C.ink4, fontSize: 14, marginBottom: 24 },
  bubbleTime: { fontSize: 14, color: C.ink4, marginTop: 4, display: 'block' as any },
  composer: {
    flexShrink: 0,
    padding: 16, paddingHorizontal: 24, borderTopWidth: 1, borderTopColor: C.line,
    flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: C.bg,
  },
  composerInput: {
    flex: 1,
    minWidth: 0, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 999,
    borderWidth: 1, borderColor: C.line, backgroundColor: C.bg2,
    fontSize: 16, color: C.ink,
    ...(({ outlineStyle: 'none' } as any)),
  },
  sendBtn: { backgroundColor: C.primary, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 10, flexShrink: 0 },
  counter: { fontSize: 14, color: C.ink3, minWidth: 56, textAlign: 'right' },
  safetyBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: C.line, minHeight: 36, justifyContent: 'center' },
  headerIconBtn: { width: 34, minHeight: 40, paddingHorizontal: 0, borderWidth: 0, alignItems: 'center', justifyContent: 'center' },
  safetyBtnText: { fontSize: 14, fontWeight: '600', color: C.ink2 },

});
