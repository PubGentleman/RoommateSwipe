import { ThreadContextLines, dayDividerLabel, sameDay } from '../../components/messages/ThreadContextLines';
import { a11yState } from '../../utils/a11y';
import { AIFloatingButton } from '../../components/AIFloatingButton';
import { GroupChatShareBar } from '../../components/groupShare/GroupChatShareBar';
import { chatRowTag } from '../../utils/chatRowTag';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RenterInvitesPanel } from '../../components/RenterInvitesPanel';
import { View, Text, Pressable, StyleSheet, ScrollView, TextInput, Platform, ActivityIndicator, useWindowDimensions, Image } from 'react-native';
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
  updateMessageMetadata,
} from '../../services/messageService';
import { getGroupMessages, sendGroupMessage, subscribeToGroupMessages, markGroupMessagesAsRead } from '../../services/groupService';
import { supabase } from '../../lib/supabase';
import { InboxPiDraft, inboxPiConversationEligible, useWebPiProfile, webChatPiVisible } from '../../components/pi/WebChatPiDraft';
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
import {
  M3, MessagesAvatar, VerifiedIcon, PiPill, IconButton, ThreadMenu, ConfirmDialog, NoticeBar, SystemRow,
  TypingRow, ReceiptLabel, receiptTime, FilterChips, UnreadBadge, DayDivider,
  InboxSkeletonRows, InboxEmptyCard, InboxErrorCard, type ThreadMenuItem,
} from '../../components/messages/MessagesD3';
import { SharedProfileChatCard, extractSharedProfileCard } from '../../components/messages/SharedProfileChatCard';
import { SharedThreadBubble } from '../../components/messages/SharedThread';
import { ChatTourRequestCard } from '../../components/messages/ChatTourRequestCard';
import { sendStructuredMessage } from '../../services/messageService';
import { VisitRequestModal } from '../../components/VisitRequestModal';
import ChatTourCard, { ChatVisitCalendarActions } from '../../components/tours/ChatTourCard';
import ChatFileMessage from '../../components/ChatFileMessage';
import { ChatPhoto, imagesOfMessage } from '../../components/messages/ChatPhoto';
import * as MC from '../../constants/messagesCopy';
import { getLeaveCapabilities, leaveConversation, myHiddenConversationIds } from '../../services/chatLeaveService';
import { leaveInquiry, leaveGroup } from '../../services/groupService';
import { useVerificationStatuses, isVerifiedStatus } from '../../components/verification/VerificationStatusBadges';
import { respondSuperMessage } from '../../services/superMessageService';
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
  const myPiProfile = useWebPiProfile(user?.id);
  const [piLoadedKey, setPiLoadedKey] = useState<string | null>(null);
  const [listingPickerOpen, setListingPickerOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const isHostViewer = isHostSide(resolveAppRole(user));
  const [hostFilter, setHostFilter] = useState<HostMessageFilter>('all');
  // CTO-63 Phase B
  const [chip, setChip] = useState<'all' | 'roommate' | 'host' | 'group' | 'super'>('all');
  const [menuOpen, setMenuOpen] = useState(false);
  const [visitModalOpen, setVisitModalOpen] = useState(false);
  const [counterProposalMessageId, setCounterProposalMessageId] = useState<string | null>(null);
  const [leaveCaps, setLeaveCaps] = useState({ leaveInquiry: false, leaveConversation: false });
  const [leaveKind, setLeaveKind] = useState<'inquiry' | 'conversation' | 'group' | null>(null);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [leftThreads, setLeftThreads] = useState<Record<string, boolean>>({});
  const [blockConfirm, setBlockConfirm] = useState(false);
  const [selectedSuperId, setSelectedSuperId] = useState<string | null>(null);
  const [blockedNow, setBlockedNow] = useState<Record<string, boolean>>({});
  const [superBusy, setSuperBusy] = useState<string | null>(null);
  useEffect(() => { getLeaveCapabilities().then(setLeaveCaps).catch(() => undefined); }, [user?.id]);
  const verifiedMap = useVerificationStatuses(conversations.map((c) => c.participant?.id).filter(Boolean) as string[]);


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
      const hiddenIds = await myHiddenConversationIds();
      const rows: Conversation[] = [...direct, ...((groupConvs || []) as Conversation[])]
        .filter((r) => r.isGroup || r.groupId || !hiddenIds.has(String(r.matchId)))
        .sort((a, b) => new Date(b.lastMessageAt || 0).getTime() - new Date(a.lastMessageAt || 0).getTime())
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

  useEffect(() => {
    return () => { setPiLoadedKey(null); };
  }, [activeMatchId, activeGroupId, user?.id]);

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
        setPiLoadedKey(JSON.stringify([user.id, threadId]));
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
    const tagOf = (c: Conversation) => chatRowTag({ id: c.matchId, listingId: c.listingId, participant: c.participant, isInquiryThread: !!(c.isInquiryThread || (c as any).isSoloInquiry || (c as any).listingTitle || (!isHost && isHostThread(c))), isGroup: !!c.isGroup }, isHost);
    return conversations.filter((c) => {
      const name = displayNameOf(c.participant, '') || (c.participant as any)?.name || '';
      const hay = [name, c.listingTitle || '', c.lastMessage || ''].join(' ').toLowerCase();
      if (q && !hay.includes(q)) return false;
      const tag = tagOf(c);
      if (chip === 'all') return true;
      if (chip === 'super') return c.matchType === 'super_message';
      if (chip === 'group') return tag === 'Group';
      if (chip === 'host') return tag === 'Host' || tag === 'Renter';
      return tag === 'Roommate';
    });
  }, [conversations, search, chip, isHostViewer, isHost]);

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

  const lastOwnMessageId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) if (messages[i].sender_id === user?.id) return messages[i].id;
    return null;
  }, [messages, user?.id]);
  const [replyOnly, setReplyOnly] = useState<'agent' | 'host' | null>(null);
  const [piReplyCheckedKey, setPiReplyCheckedKey] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setReplyOnly(null);
    setPiReplyCheckedKey(null);
    const piKey = JSON.stringify([user?.id, activeConv?.matchId]);
    (async () => {
      if (!user?.id || !activeConv || activeConv.isGroup) return;
      const otherWrote = messages.some((m) => m.sender_id && m.sender_id !== user.id);
      if (otherWrote) return;
      const hostType = (user as any).hostType || (user as any).host_type;
      const { canAccessMessages } = await import('../../utils/messagingAccess');
      if ((hostType === 'agent' || hostType === 'company') && !canAccessMessages(user as any)) {
        if (alive) setReplyOnly('agent');
        return;
      }
      if (isHost && hostType !== 'agent' && hostType !== 'company') {
        const { data } = await supabase.from('listings').select('id, is_active, is_paused, is_rented').or('host_id.eq.' + user.id + ',assigned_agent_id.eq.' + user.id);
        const live = (data || []).some((l: any) => l.is_active !== false && !l.is_paused && !l.is_rented);
        if (!live && alive) setReplyOnly('host');
      }
    })().catch(() => undefined).finally(() => {
      if (alive) setPiReplyCheckedKey(piKey);
    });
    return () => { alive = false; };
  }, [user?.id, activeConv?.matchId, messages.length, isHost]);
  const runSuper = async (action: 'reply' | 'ignore' | 'block' | 'report') => {
    if (!selectedSuper) return;
    setSuperBusy(action);
    try {
      const res = await respondSuperMessage({ superMessageId: selectedSuper.id, action });
      if (res.ok) {
        setSelectedSuperId(null);
        await loadSuperRequests();
        await loadConversations();
        if (action === 'reply' && res.matchId) { setActiveMatchId(res.matchId); if (isNarrow) setMobileShowChat(true); }
      }
    } finally {
      setSuperBusy(null);
    }
  };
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
    if (otherUserId) setBlockedNow((curr) => ({ ...curr, [otherUserId]: true }));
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

  const selectedSuper = superRequests.find((r) => r.id === selectedSuperId) || null;
  const showList = !isNarrow || !mobileShowChat || (!activeConv && !selectedSuper);
  const showChat = !isNarrow || (mobileShowChat && (!!activeConv || !!selectedSuper));

  return (
    <MessagesShell isHost={isHost} focusedChat={isNarrow && showChat}>
    <View style={[s.layout, { height: '100%' as any, minHeight: 0 }]}>
      {showList ? (
      <View style={[s.list, isNarrow && s.listNarrow]}>
        <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 10 }}>
          <Text style={{ fontSize: 28, fontWeight: '800', color: M3.ink, marginBottom: 12 }} accessibilityRole="header">Messages</Text>
          <View style={{ height: 48, borderRadius: 999, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: M3.hairlineStrong, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 8 }}>
            <Feather name="search" size={18} color={M3.secondary} />
            <TextInput
              placeholder={MC.MSG_SEARCH_PLACEHOLDER}
              placeholderTextColor={M3.secondary}
              value={search}
              onChangeText={setSearch}
              accessibilityLabel={MC.MSG_SEARCH_PLACEHOLDER}
              style={{ flex: 1, fontSize: 16, color: M3.ink, height: 46, ...(({ outlineStyle: 'none' } as any)) }}
            />
          </View>
        </View>
        <FilterChips value={chip} onChange={setChip} superCount={superRequests.length} />
        <RenterInvitesPanel compact />
        <ScrollView style={{ flex: 1 }}>
          {convLoading ? (
            <InboxSkeletonRows count={4} />
          ) : convError ? (
            <InboxErrorCard message={convError} onRetry={loadConversations} />
          ) : visibleConversations.length === 0 && !((chip === 'all' || chip === 'super') && superRequests.length) ? (
            <View style={{ padding: 32, alignItems: 'center', gap: 8 }} testID={search.trim() ? 'messages-no-results' : 'messages-empty'}>
              {search.trim() ? (
                <>
                  <Text style={{ fontSize: 17, fontWeight: '700', color: M3.ink, textAlign: 'center' }}>{MC.msgNoResults(search.trim())}</Text>
                  <Text style={{ fontSize: 14, color: M3.secondary, textAlign: 'center' }}>{MC.MSG_NO_RESULTS_SUB}</Text>
                  <Pressable onPress={() => setSearch('')} accessibilityRole="button" accessibilityLabel={MC.MSG_CLEAR_SEARCH} style={{ minHeight: 44, justifyContent: 'center' }}>
                    <Text style={{ fontSize: 15, fontWeight: '600', color: M3.link, textDecorationLine: 'underline' }}>{MC.MSG_CLEAR_SEARCH}</Text>
                  </Pressable>
                </>
              ) : (
                <InboxEmptyCard
                  title={MC.MSG_EMPTY_TITLE}
                  sub={MC.MSG_EMPTY_SUB}
                  ctaLabel={isHost ? MC.MSG_BROWSE_LISTINGS : MC.MSG_BROWSE}
                  onCta={() => { try { nav.navigate((isHost ? 'WebHostListings' : 'WebRoommates') as any); } catch { /* no-op */ } }}
                />
              )}
            </View>
          ) : (
            <>
            {(chip === 'all' || chip === 'super') && !search.trim() ? superRequests.map((req) => (
              <Pressable key={'super-' + req.id} onPress={() => { setSelectedSuperId(req.id); setActiveMatchId(null); if (isNarrow) setMobileShowChat(true); }} accessibilityRole="button" accessibilityLabel={req.senderName + ', Super message'} testID="super-message-row" style={{ minHeight: 84, flexDirection: 'row', gap: 12, paddingVertical: 12, paddingHorizontal: 16, backgroundColor: selectedSuperId === req.id && !isNarrow ? M3.canvas : '#FFFFFF', borderBottomWidth: 1, borderBottomColor: M3.hairline, borderLeftWidth: selectedSuperId === req.id && !isNarrow ? 3 : 0, borderLeftColor: M3.ink }}>
                <MessagesAvatar uri={req.senderAvatar} name={req.senderName} size={52} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontSize: 16, fontWeight: '700', color: M3.ink }} numberOfLines={1}>{req.senderName}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                    <Text style={{ fontSize: 14, fontWeight: '600', color: M3.ink, backgroundColor: M3.canvas, borderRadius: 6, paddingHorizontal: 6 }} testID="chat-row-tag">{req.senderRole === 'host' ? 'Host' : 'Roommate'}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: M3.pillBorder, borderRadius: 999, paddingHorizontal: 8, backgroundColor: '#FFFFFF' }}>
                      <Text style={{ color: M3.coral, fontSize: 14 }}>★</Text>
                      <Text style={{ fontSize: 14, color: M3.ink }}>{MC.MSG_SUPER}</Text>
                    </View>
                  </View>
                  <Text style={{ fontSize: 14, color: M3.secondary, marginTop: 2 }} numberOfLines={1}>{req.note?.trim() ? req.note : MC.MSG_SUPER_NO_NOTE}</Text>
                </View>
              </Pressable>
            )) : null}
            {chip === 'super' ? null : visibleConversations.map((c) => {
              const isActive = c.matchId === activeMatchId && !selectedSuperId;
              const name = displayNameOf(c.participant, 'Unknown');
              const tag = chatRowTag({ id: c.matchId, listingId: c.listingId, participant: c.participant, isInquiryThread: !!(c.isInquiryThread || (c as any).isSoloInquiry || (c as any).listingTitle || (!isHost && isHostThread(c))), isGroup: !!c.isGroup }, isHost);
              const context = c.isGroup
                ? (c.memberCount ? 'Group chat · ' + c.memberCount + ' member' + (c.memberCount === 1 ? '' : 's') : 'Group chat')
                : (c.listingTitle ? c.listingTitle + (c.participant?.city ? ' · ' + c.participant.city : '') : (c.participant?.city || ''));
              const preview = formatGroupInvitePreview(c.lastMessage, c.lastMessageSenderId, user?.id, c.lastMessageType) || 'Say hi to start the conversation';
              const verified = !!c.participant?.id && isVerifiedStatus(verifiedMap[c.participant.id]);
              return (
                <Pressable
                  key={c.matchId}
                  style={{ minHeight: 84, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16, backgroundColor: isActive && !isNarrow ? M3.canvas : '#FFFFFF', borderBottomWidth: 1, borderBottomColor: M3.hairline, borderLeftWidth: isActive && !isNarrow ? 3 : 0, borderLeftColor: M3.ink }}
                  onPress={() => { setSelectedSuperId(null); setActiveMatchId(c.matchId); if (isNarrow) setMobileShowChat(true); }}
                  accessibilityRole="button"
                  accessibilityLabel={[name, tag, preview, formatRelativeTime(c.lastMessageAt), c.unreadCount ? c.unreadCount + ' unread' : ''].filter(Boolean).join(', ')}
                  testID="chat-row"
                >
                  <MessagesAvatar uri={c.participant?.avatar_url || (c as any).photoUrl || (c as any).groupPhoto} name={name} size={52} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 1, minWidth: 0 }}>
                        <Text style={{ fontSize: 16, fontWeight: '700', color: M3.ink, flexShrink: 1 }} numberOfLines={1}>{name}</Text>
                        <VerifiedIcon verified={verified} />
                      </View>
                      <Text style={{ fontSize: 14, color: M3.secondary, marginLeft: 8 }}>{formatRelativeTime(c.lastMessageAt)}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                      <Text style={{ fontSize: 14, fontWeight: '600', color: M3.ink, backgroundColor: M3.canvas, borderRadius: 6, paddingHorizontal: 6, flexShrink: 0 }} testID="chat-row-tag">{tag}</Text>
                      {context ? <Text style={{ fontSize: 14, color: M3.secondary, flexShrink: 1 }} numberOfLines={1}>{context}</Text> : null}
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 }}>
                      <Text style={{ flex: 1, fontSize: 14, color: c.unreadCount ? M3.ink : M3.secondary, fontWeight: c.unreadCount ? '600' : '400' }} numberOfLines={1}>{preview}</Text>
                      <UnreadBadge count={c.unreadCount || 0} />
                    </View>
                  </View>
                </Pressable>
              );
            })}
            </>

          )}
        </ScrollView>
      </View>
      ) : null}

      {showChat ? (
      <View style={[s.chat, isNarrow && s.chatNarrow]}>
        {selectedSuper ? (
          <View style={{ flex: 1, backgroundColor: M3.canvas }} testID="super-request-thread">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 64, paddingHorizontal: 8, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: M3.hairline }}>
              {isNarrow ? <IconButton icon="chevron-left" label="Back" onPress={() => { setMobileShowChat(false); setSelectedSuperId(null); }} /> : null}
              <MessagesAvatar uri={selectedSuper.senderAvatar} name={selectedSuper.senderName} size={36} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontWeight: '700', color: M3.ink, fontSize: 17 }} numberOfLines={1}>{selectedSuper.senderName}</Text>
                <Text style={{ fontSize: 14, color: M3.secondary }} numberOfLines={1}>{(selectedSuper.senderRole === 'host' ? 'Host' : 'Roommate') + (selectedSuper.senderNeighborhood ? ' · ' + selectedSuper.senderNeighborhood : '')}</Text>
              </View>
              <PiPill onPress={() => { try { nav.navigate('WebAIAssistant' as any, { participantId: selectedSuper.senderId, participantName: selectedSuper.senderName }); } catch { /* no-op */ } }} />
            </View>
            <ScrollView contentContainerStyle={{ padding: 16 }}>
              <View style={{ backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: M3.hairlineStrong, padding: 16, gap: 8 }} testID="super-message-card">
                <Text style={{ fontSize: 14, color: M3.secondary }}>{MC.msgSuperLabel(selectedSuper.senderName)}</Text>
                {selectedSuper.note?.trim() ? (
                  <Text style={{ fontSize: 15, lineHeight: 21, color: M3.ink }}>{selectedSuper.note}</Text>
                ) : (
                  <Text style={{ fontSize: 15, color: M3.ink }}><Text style={{ color: M3.coral }}>★ </Text>{MC.MSG_SUPER_NO_NOTE}</Text>
                )}
                {selectedSuper.listingId ? (
                  <Pressable onPress={() => { try { nav.navigate('WebListingDetail' as any, { listingId: selectedSuper.listingId }); } catch { /* no-op */ } }} accessibilityRole="link" style={{ flexDirection: 'row', gap: 10, borderWidth: 1, borderColor: M3.hairlineStrong, borderRadius: 12, padding: 8, alignItems: 'center' }}>
                    {selectedSuper.listingPhoto ? <Image source={{ uri: selectedSuper.listingPhoto }} style={{ width: 56, height: 56, borderRadius: 8 }} /> : null}
                    <View style={{ flex: 1 }}>
                      {selectedSuper.listingRent ? <Text style={{ fontSize: 15, fontWeight: '700', color: M3.ink }}>{'$' + selectedSuper.listingRent.toLocaleString('en-US') + '/mo'}</Text> : null}
                      <Text style={{ fontSize: 14, color: M3.ink }}>{selectedSuper.listingTitle}</Text>
                      {selectedSuper.listingNeighborhood ? <Text style={{ fontSize: 14, color: M3.secondary }}>{selectedSuper.listingNeighborhood}</Text> : null}
                    </View>
                  </Pressable>
                ) : null}
              </View>
            </ScrollView>
            <View style={{ backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: M3.hairlineStrong, padding: 12, gap: 8 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable disabled={!!superBusy} onPress={() => runSuper('reply')} accessibilityRole="button" accessibilityLabel="Reply" style={{ flex: 1, minHeight: 44, borderRadius: 999, backgroundColor: M3.coral, alignItems: 'center', justifyContent: 'center' }} testID="super-reply">
                  <Text style={{ color: M3.ink, fontWeight: '700', fontSize: 15 }}>Reply</Text>
                </Pressable>
                <Pressable disabled={!!superBusy} onPress={() => runSuper('ignore')} accessibilityRole="button" accessibilityLabel="Ignore" style={{ flex: 1, minHeight: 44, borderRadius: 999, borderWidth: 1, borderColor: M3.chipBorder, alignItems: 'center', justifyContent: 'center' }} testID="super-ignore">
                  <Text style={{ color: M3.ink, fontWeight: '700', fontSize: 15 }}>Ignore</Text>
                </Pressable>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 24 }}>
                <Pressable disabled={!!superBusy} onPress={() => runSuper('block')} accessibilityRole="button" accessibilityLabel="Block" style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: M3.destructive, fontSize: 15, fontWeight: '600' }}>Block</Text></Pressable>
                <Pressable disabled={!!superBusy} onPress={() => runSuper('report')} accessibilityRole="button" accessibilityLabel="Report" style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: M3.destructive, fontSize: 15, fontWeight: '600' }}>Report</Text></Pressable>
              </View>
            </View>
          </View>
        ) : activeConv ? (
          <>
            <View testID="chat-header" style={{ backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: M3.hairline }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 64, paddingHorizontal: 8, paddingVertical: 6 }}>
              {isNarrow ? (
                <IconButton icon="chevron-left" label="Back" testID="chat-back" onPress={() => { setMobileShowChat(false); setSelectedSuperId(null); }} />
              ) : null}
              <Pressable
                onPress={() => {
                  if (activeConv?.isGroup && activeConv.groupId) { try { nav.navigate('WebGroupInfo' as any, { id: activeConv.groupId, groupId: activeConv.groupId }); } catch { /* no-op */ } return; }
                  if (!otherUserId) return;
                  const target = activeConv?.matchType === 'roommate' ? 'WebRoommateDetail' : 'WebRenterProfileDetail';
                  try { nav.navigate(target as any, { userId: otherUserId }); } catch { /* no-op */ }
                }}
                accessibilityRole="button"
                accessibilityLabel={activeConv?.isGroup ? 'View group info' : 'View profile of ' + otherName}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0, minHeight: 44 }}
                testID="chat-view-profile"
              >
                <MessagesAvatar uri={activeConv?.participant?.avatar_url} name={displayNameOf(activeConv?.participant, 'Unknown')} size={36} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', minWidth: 0 }}>
                    <Text style={{ fontWeight: '700', color: M3.ink, fontSize: 17, flexShrink: 1, fontFamily: '"Plus Jakarta Sans", Inter, system-ui, sans-serif' as any }} numberOfLines={1} ellipsizeMode="tail">{displayNameOf(activeConv?.participant, 'Unknown')}</Text>
                    <VerifiedIcon verified={!!otherUserId && isVerifiedStatus(verifiedMap[otherUserId])} />
                  </View>
                  {!isNarrow ? (
                    <ThreadContextLines
                      mode="desktop"
                      subRow={false}
                      listingText={!activeConv?.isGroup && activeConv?.listingId ? 'Listing: ' + (activeConv.listingTitle || 'View listing') : null}
                      onListingPress={activeConv?.listingId ? () => { try { nav.navigate('WebListingDetail' as any, { listingId: activeConv.listingId }); } catch { /* no-op */ } } : undefined}
                      listingTestID="messages-listing-link"
                      subtitle={activeConv?.isGroup
                        ? (activeConv.memberCount ? 'Group chat · ' + activeConv.memberCount + ' members' : 'Group chat')
                        : activeConv?.listingId ? null
                        : ((activeConv ? chatRowTag({ id: activeConv.matchId, listingId: activeConv.listingId, participant: activeConv.participant, isInquiryThread: !!(activeConv.isInquiryThread || activeConv.listingTitle), isGroup: !!activeConv.isGroup }, isHost) : 'Roommate') + (activeConv?.participant?.city ? ' · ' + activeConv.participant.city : ''))}
                      renterId={!activeConv?.isGroup ? otherUserId : null}
                    />
                  ) : !activeConv?.listingId || activeConv?.isGroup ? (
                    <Text testID="messages-listing-link" style={{ fontSize: 14, color: M3.secondary }} numberOfLines={1} ellipsizeMode="tail">
                      {activeConv?.isGroup
                        ? (activeConv.memberCount ? 'Group chat · ' + activeConv.memberCount + ' members' : 'Group chat')
                        : ((activeConv ? chatRowTag({ id: activeConv.matchId, listingId: activeConv.listingId, participant: activeConv.participant, isInquiryThread: !!(activeConv.isInquiryThread || activeConv.listingTitle), isGroup: !!activeConv.isGroup }, isHost) : 'Roommate') + (activeConv?.participant?.city ? ' · ' + activeConv.participant.city : ''))}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
              {!(activeConv as any)?.isSupportThread && !(activeConv as any)?.isSupport ? (
                <PiPill onPress={() => {
                  try {
                    nav.navigate('WebAIAssistant' as any, {
                      conversationId: activeConv?.matchId,
                      participantId: activeConv?.isGroup ? undefined : otherUserId,
                      groupId: activeConv?.groupId || undefined,
                      listingId: activeConv?.listingId || undefined,
                      participantName: activeConv?.isGroup ? undefined : (displayNameOf(activeConv?.participant, '') || undefined),
                      groupName: activeConv?.isGroup ? (displayNameOf(activeConv?.participant, '') || undefined) : undefined,
                      listingTitle: activeConv?.listingTitle || undefined,
                    });
                  } catch { /* no-op */ }
                }} />
              ) : null}
              <IconButton icon="more-horizontal" label={MC.MSG_MORE_A11Y} testID="chat-more-options" expanded={menuOpen} onPress={() => setMenuOpen(true)} />
            </View>
            {isNarrow ? (
              <ThreadContextLines
                mode="stack"
                indent={100}
                listingText={!activeConv?.isGroup && activeConv?.listingId ? 'Listing: ' + (activeConv.listingTitle || 'View listing') : null}
                onListingPress={activeConv?.listingId ? () => { try { nav.navigate('WebListingDetail' as any, { listingId: activeConv.listingId }); } catch { /* no-op */ } } : undefined}
                listingTestID="messages-listing-link"
                renterId={!activeConv?.isGroup ? otherUserId : null}
              />
            ) : null}
            </View>


            {activeGroupId && !activeConv.isInquiryThread ? <GroupChatShareBar onPress={() => setListingPickerOpen(true)} /> : null}

            <ScrollView ref={scrollRef} style={{ flex: 1, minHeight: 0, backgroundColor: M3.canvas }} accessibilityRole={"log" as any} accessibilityLiveRegion="polite" contentContainerStyle={{ padding: isNarrow ? 12 : 24 }}>
              {msgLoading ? (
                <View style={{ alignItems: 'center', padding: 24 }}>
                  <ActivityIndicator color={C.primary} />
                </View>
              ) : msgError ? (
                <Text style={[s.matchInfo, { color: '#E11D48' }]}>{msgError}</Text>
              ) : messages.length === 0 ? (
                <Text style={s.matchInfo}>Say hi to start the conversation.</Text>
              ) : (
                messages.map((m, mi) => {
                  const prevM = mi > 0 ? messages[mi - 1] : null;
                  const nextM = mi < messages.length - 1 ? messages[mi + 1] : null;
                  const showDay = !prevM || !sameDay(prevM.created_at, m.created_at);
                  const lastInRun = !nextM || nextM.sender_id !== m.sender_id || !sameDay(nextM.created_at, m.created_at);
                  const dayNode = showDay ? <DayDivider label={dayDividerLabel(m.created_at)} /> : null;
                  if (m.message_type === 'group_invite' && m.metadata?.inviteId && !activeGroupId) {
                    return (
                      <View key={m.id}>
                      {dayNode}
                      <View style={{ alignItems: m.sender_id === user.id ? 'flex-end' : 'flex-start' }}>
                        <WebGroupInviteCard
                          message={m}
                          viewerId={user.id}
                          otherUserId={otherUserId}
                          status={inviteStatuses[m.metadata.inviteId]}
                          superseded={supersededInviteCards.has(m.id)}
                          onChanged={() => setInviteTick((t) => t + 1)}
                        />
                      </View>
                      </View>
                    );
                  }
                  const isMe = m.sender_id === user.id;
                  const senderLabel = activeGroupId && !isMe ? (m.sender_name || 'Member') : null;
                  const sharedProfile = extractSharedProfileCard(m);
                  if (sharedProfile) {
                    return (
                      <View key={m.id}>
                        {dayNode}
                        <View style={{ alignItems: isMe ? 'flex-end' : 'flex-start', marginBottom: 12 }}>
                          <SharedProfileChatCard
                            data={sharedProfile}
                            onPress={(d) => {
                              try {
                                if (d.kind === 'group') nav.navigate('WebRoommateGroupDetail' as any, { groupId: d.id });
                                else nav.navigate('WebRoommateDetail' as any, { userId: d.id });
                              } catch { /* no-op */ }
                            }}
                          />
                        </View>
                      </View>
                    );
                  }
                  if (m.message_type === 'visit_request') {
                    const vConfirmed = ['confirmed', 'accepted'].includes(String(m.metadata?.status || '').toLowerCase());
                    return (
                      <View key={m.id}>
                        {dayNode}
                        <View style={{ alignItems: isMe ? 'flex-end' : 'flex-start', marginBottom: 12, gap: 6 }}>
                          <ChatTourRequestCard
                            message={m}
                            currentUserId={user.id}
                            onConfirm={async (mid) => {
                              try {
                                await updateMessageMetadata(mid, { status: 'confirmed' });
                                setMessages((curr) => curr.map((x) => (x.id === mid ? { ...x, metadata: { ...x.metadata, status: 'confirmed' } } : x)));
                              } catch { /* ignore */ }
                            }}
                            onReschedule={(mid) => {
                              setCounterProposalMessageId(mid);
                              setVisitModalOpen(true);
                            }}
                          />
                          {vConfirmed ? <ChatVisitCalendarActions message={m} role={isHost ? 'host' : 'renter'} /> : null}
                        </View>
                      </View>
                    );
                  }
                  if (m.message_type === 'file' || m.message_type === 'document') {
                    const fm = m.metadata || {};
                    return (
                      <View key={m.id}>
                        {dayNode}
                        <View style={{ alignItems: isMe ? 'flex-end' : 'flex-start', marginBottom: 12 }}>
                          <ChatFileMessage
                            url={fm.url || fm.fileUrl || fm.file_url}
                            path={fm.path}
                            filename={fm.name || fm.fileName || fm.filename || 'Attachment'}
                            mimeType={fm.mimeType || fm.mime_type || 'application/octet-stream'}
                            sizeBytes={Number(fm.size || fm.fileSize || 0)}
                            isMine={isMe}
                            timestamp={m.created_at}
                          />
                        </View>
                      </View>
                    );
                  }
                  if (activeGroupId && sharedListingIdOf(m)) {
                    return (
                      <View key={m.id}>
                      {dayNode}
                      <View testID="group-listing-row" style={{ flexDirection: 'row', justifyContent: isMe ? 'flex-end' : 'flex-start', marginBottom: 16, width: '100%', minWidth: 0 }}>
                        <View style={{ maxWidth: 420, width: '85%' as any, minWidth: 0, alignItems: isMe ? 'flex-end' : 'flex-start' }}>
                          {senderLabel ? <Text style={[s.senderName, { maxWidth: '100%', marginBottom: 2 }]} numberOfLines={1} ellipsizeMode="tail" testID="group-msg-sender">{senderLabel}</Text> : null}
                          <GroupListingMessageBlock message={m} groupId={activeGroupId} viewerId={user.id} isMe={isMe} textColor={C.ink} canShortlist={!activeConv.isInquiryThread} fill />
                          {lastInRun ? <Text style={[s.bubbleTime, { marginTop: 4 }]}>{formatBubbleTime(m.created_at)}</Text> : null}
                        </View>
                      </View>
                      </View>
                    );
                  }
                  const receiptShown = isMe && !String(m.id).startsWith('temp-') && m.id === lastOwnMessageId;
                  return (
                    <View key={m.id}>
                    {dayNode}
                    <Bubble
                      footer={receiptShown ? <ReceiptLabel text={(isMessageRead(m) ? 'Seen · ' : 'Sent · ') + receiptTime(isMessageRead(m) ? (m.read_at || m.created_at) : m.created_at)} /> : (lastInRun ? <Text style={{ fontSize: 14, color: '#5F6368', marginTop: 4, textAlign: isMe ? 'right' : 'left' }}>{formatBubbleTime(m.created_at)}</Text> : null)}
                      side={isMe ? 'me' : 'them'}
                      isNarrow={isNarrow}
                      lastInRun={lastInRun}
                      avatar={!isMe ? (
                        showDay || !prevM || prevM.sender_id !== m.sender_id ? (
                          <MessagesAvatar
                            uri={(m as any).sender_avatar_url || (!senderLabel ? activeConv.participant?.avatar_url : undefined)}
                            name={senderLabel || displayNameOf(activeConv.participant, '')}
                            size={28}
                          />
                        ) : <View style={{ width: 28 }} />
                      ) : undefined}
                    >
                      {senderLabel ? <Text style={s.senderName} testID="group-msg-sender">{senderLabel + '\n'}</Text> : null}
                      {imagesOfMessage(m).length ? (
                        <ChatPhoto images={imagesOfMessage(m)} label={isMe ? 'Photo shared by you' : 'Photo shared by ' + otherName} />
                      ) : hasListingLink(m.content) ? (
                        <ListingLinkText segments={splitListingLinks(m.content)} color={isMe ? '#FFFFFF' : M3.ink} onOpen={(lid) => { try { nav.navigate('WebListingDetail' as any, { listingId: lid }); } catch { /* no-op */ } }} />
                      ) : m.content}
                    </Bubble>
                    </View>
                  );
                })
              )}
              {typing.otherTyping ? <TypingRow name={otherName} avatarUrl={activeConv.participant?.avatar_url} /> : null}
              {activeMatchId && leftThreads[activeMatchId] ? <SystemRow text={MC.MSG_LEFT_ROW} /> : null}
            </ScrollView>

            {leaveError ? <Text style={{ color: M3.destructive, fontSize: 14, paddingHorizontal: 16, paddingVertical: 8 }} accessibilityLiveRegion="polite">{leaveError}</Text> : null}
            {otherUserId && blockedNow[otherUserId] ? (
              <NoticeBar text={MC.MSG_BLOCKED_COMPOSER} testID="chat-blocked-notice" />
            ) : activeMatchId && leftThreads[activeMatchId] ? (
              <NoticeBar text={MC.MSG_LEFT_COMPOSER} testID="chat-left-notice" />
            ) : replyOnly ? (
              <NoticeBar
                text={replyOnly === 'agent' ? MC.MSG_REPLY_AGENT : MC.MSG_REPLY_HOST}
                linkLabel={replyOnly === 'host' ? MC.MSG_ADD_LISTING : undefined}
                onLink={replyOnly === 'host' ? () => { try { nav.navigate('WebCreateListing' as any); } catch { /* no-op */ } } : undefined}
                testID="chat-reply-only"
              />
            ) : (
            <>
            {!msgError && !convError && !activeGroupId
              && piLoadedKey === JSON.stringify([user.id, activeMatchId])
              && piReplyCheckedKey === JSON.stringify([user.id, activeMatchId])
              && !(otherUserId && blockedNow[otherUserId])
              && !(activeMatchId && leftThreads[activeMatchId])
              && inboxPiConversationEligible(activeConv, activeMatchId, user.id)
              && webChatPiVisible({ loading: msgLoading, loadedForMatchId, matchId: activeMatchId, messageCount: messages.length, isGroup: !!activeGroupId }) ? (
              <InboxPiDraft
                key={JSON.stringify([user.id, activeMatchId])}
                userId={user.id}
                conversation={activeConv}
                value={draft}
                setValue={setDraft}
                myProfile={myPiProfile}
                sending={sending}
              />
            ) : null}
            <View testID="chat-composer" style={s.composer}>
              <TextInput
                ref={inputRef}
                value={draft}
                onChangeText={(t) => { setDraft(t); typing.notifyTyping(t.length > 0); }}
                placeholder="Write a message…"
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
                style={[s.sendBtn, (!draft.trim() || sending) && { backgroundColor: '#E6E8EC' }]}
                onPress={send}
                disabled={!draft.trim() || sending}
                accessibilityRole="button"
                accessibilityLabel="Send"
                {...a11yState({ disabled: !draft.trim() || sending, busy: sending })}
                testID="chat-send"
              >
                <Feather name="send" size={20} color={(!draft.trim() || sending) ? '#5F6368' : '#111111'} />
              </Pressable>
            </View>
            </>
            )}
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

    <ThreadMenu
      visible={menuOpen && !!activeConv}
      onClose={() => setMenuOpen(false)}
      items={([
        { id: 'media', label: 'Shared media', icon: 'grid', onPress: () => { try { nav.navigate('WebSharedMedia' as any, { id: activeConv?.groupId ? 'group-' + activeConv.groupId : activeConv?.matchId, matchId: activeConv?.matchId, groupId: activeConv?.groupId || undefined, conversationName: otherName }); } catch { /* no-op */ } } },
        { id: 'report', label: MC.MSG_REPORT, icon: 'flag', destructive: true, onPress: () => { if (activeConv?.isGroup) setGroupSafetyOpen(true); else setSafetyOpen(true); } },
        ...(!activeConv?.isGroup && otherUserId ? [{ id: 'block', label: 'Block user', icon: 'slash', destructive: true, onPress: () => setBlockConfirm(true) }] : []),
        ...(activeConv?.isInquiryThread && activeConv.groupId && leaveCaps.leaveInquiry ? [{ id: 'leave', label: MC.MSG_LEAVE_INQUIRY, icon: 'log-out', onPress: () => setLeaveKind('inquiry') }] : []),
        ...(activeConv?.isGroup && !activeConv?.isInquiryThread && activeConv.groupId ? [{ id: 'leave', label: MC.MSG_LEAVE_GROUP, icon: 'log-out', onPress: () => setLeaveKind('group') }] : []),
        ...(!activeConv?.isGroup && activeConv?.matchId && leaveCaps.leaveConversation ? [{ id: 'leave', label: MC.MSG_LEAVE_CONVERSATION, icon: 'log-out', onPress: () => setLeaveKind('conversation') }] : []),
      ] as ThreadMenuItem[])}
    />
    <ConfirmDialog
      visible={!!leaveKind}
      title={leaveKind === 'inquiry' ? MC.MSG_LEAVE_INQUIRY_TITLE : leaveKind === 'group' ? 'Leave Group?' : MC.MSG_LEAVE_CONVERSATION}
      body={leaveKind === 'inquiry' ? MC.MSG_LEAVE_INQUIRY_BODY : leaveKind === 'group' ? 'Are you sure you want to leave this group?' : MC.msgLeaveConversationBody(otherName)}
      confirmLabel={MC.MSG_LEAVE}
      busy={leaveBusy}
      onCancel={() => { if (!leaveBusy) setLeaveKind(null); }}
      onConfirm={async () => {
        if (!activeConv || !user?.id || !leaveKind) return;
        setLeaveBusy(true);
        setLeaveError(null);
        try {
          if (leaveKind === 'inquiry' && activeConv.groupId) await leaveInquiry(activeConv.groupId);
          else if (leaveKind === 'group' && activeConv.groupId) await leaveGroup(user.id, activeConv.groupId);
          else if (leaveKind === 'conversation') await leaveConversation(activeConv.matchId);
          const id = activeConv.matchId;
          setLeftThreads((curr) => ({ ...curr, [id]: true }));
          setConversations((curr) => curr.filter((c) => c.matchId !== id));
          setLeaveKind(null);
          if (!isNarrow) setActiveMatchId(null);
        } catch {
          setLeaveError(MC.MSG_LEAVE_FAILED);
          setLeaveKind(null);
        } finally {
          setLeaveBusy(false);
        }
      }}
    />
    <ConfirmDialog
      visible={blockConfirm}
      title={'Block ' + otherName + '?'}
      body={otherName + " will no longer be able to see your profile or contact you. You won't see them in your feed."}
      confirmLabel={MC.MSG_BLOCK}
      destructive
      onCancel={() => setBlockConfirm(false)}
      onConfirm={async () => { setBlockConfirm(false); try { await onBlock(); } catch { /* no-op */ } }}
    />

    <ReportBlockSheet
      visible={groupSafetyOpen && !!activeConv?.isGroup && !!activeConv?.groupId} // testID="group-chat-report-block"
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
    <VisitRequestModal
      visible={visitModalOpen}
      onClose={() => { setVisitModalOpen(false); setCounterProposalMessageId(null); }}
      address={String((messages.find((x) => x.id === counterProposalMessageId) as any)?.metadata?.address || 'Address pending')}
      onSubmit={async (data) => {
        if (!user?.id || !activeMatchId) return;
        const prior = messages.find((x) => x.id === counterProposalMessageId) as any;
        const metadata = {
          proposed_date: data.proposedDate,
          proposed_time: data.proposedTime,
          note: data.note,
          address: prior?.metadata?.address || 'Address pending',
          listing_id: prior?.metadata?.listing_id ?? null,
          status: 'pending',
        };
        const displayContent = 'Visit request for ' + metadata.address + ' on ' + data.proposedDate;
        const result = await sendStructuredMessage(user.id, activeMatchId, 'visit_request', metadata, displayContent);
        if (counterProposalMessageId) {
          try {
            await updateMessageMetadata(counterProposalMessageId, { status: 'counter_proposed' });
          } catch { /* ignore */ }
        }
        setMessages((curr) => [
          ...curr.map((x) => (x.id === counterProposalMessageId ? { ...x, metadata: { ...(x as any).metadata, status: 'counter_proposed' } } : x)),
          { id: result?.id || String(Date.now()), match_id: activeMatchId, sender_id: user.id, content: displayContent, created_at: new Date().toISOString(), read: false, message_type: 'visit_request', metadata } as any,
        ]);
        setVisitModalOpen(false);
        setCounterProposalMessageId(null);
      }}
    />
    </MessagesShell>
  );
}

const Bubble = ({ side, children, avatar, footer, isNarrow, lastInRun }: { side: 'me' | 'them'; children: React.ReactNode; avatar?: React.ReactNode; footer?: React.ReactNode; isNarrow?: boolean; lastInRun?: boolean }) => (
  <View style={{ flexDirection: 'row', justifyContent: side === 'me' ? 'flex-end' : 'flex-start', alignItems: 'flex-end', marginBottom: lastInRun ? 12 : 4, gap: 8 }}>
    {side === 'them' && avatar ? avatar : null}
    <View style={{ maxWidth: (isNarrow ? '76%' : '62%') as any }}>
      <SharedThreadBubble mine={side === 'me'} lastInRun={lastInRun}>
        <Text style={{ color: M3.ink, fontSize: 15, lineHeight: 21, fontFamily: 'Inter, system-ui, sans-serif' as any }}>{children}</Text>
      </SharedThreadBubble>
      {footer ?? null}
    </View>
  </View>
);

const s = StyleSheet.create({
  senderName: { fontSize: 14, fontWeight: '700', color: M3.secondary },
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
    paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: M3.hairline,
    flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: '#FFFFFF',
  },
  composerInput: {
    flex: 1,
    minWidth: 0, minHeight: 44, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 22,
    borderWidth: 1, borderColor: M3.hairlineStrong, backgroundColor: M3.canvas,
    fontSize: 16, color: M3.ink, fontFamily: 'Inter, system-ui, sans-serif' as any,
    ...(({ outlineStyle: 'none' } as any)),
  },
  sendBtn: { width: 44, height: 44, backgroundColor: M3.coral, borderRadius: 999, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  counter: { fontSize: 14, color: C.ink3, minWidth: 56, textAlign: 'right' },
  safetyBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: C.line, minHeight: 36, justifyContent: 'center' },
  headerIconBtn: { width: 34, minHeight: 40, paddingHorizontal: 0, borderWidth: 0, alignItems: 'center', justifyContent: 'center' },
  safetyBtnText: { fontSize: 14, fontWeight: '600', color: C.ink2 },

});
