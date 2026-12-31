import { ThreadContextLines, dayDividerLabel, sameDay } from '../../components/messages/ThreadContextLines';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ChatTourCard, { ChatVisitCalendarActions } from '../../components/tours/ChatTourCard';
import { SharedProfileChatCard, extractSharedProfileCard } from '../../components/messages/SharedProfileChatCard';
import { ChatTourRequestCard } from '../../components/messages/ChatTourRequestCard';
import { sendStructuredMessage } from '../../services/messageService';
import { VisitRequestModal } from '../../components/VisitRequestModal';
import ChatFileMessage from '../../components/ChatFileMessage';
import { WebChatAttachmentButton } from '../../components/messages/WebChatAttachmentButton';
import { useVerificationStatus as useThreadVerification } from '../../hooks/useVerificationStatuses';
import { isVerifiedStatus } from '../../utils/verificationBadges';
import { VerificationBadgesFor } from '../../components/verification/VerificationStatusBadges';
import { View, Text, ScrollView, TextInput, Pressable, StyleSheet, ActivityIndicator, useWindowDimensions } from 'react-native';
import { AIFloatingButton } from '../../components/AIFloatingButton';
import { M3, MessagesAvatar, VerifiedIcon, PiPill, IconButton, ThreadMenu, ConfirmDialog, DayDivider, ReceiptLabel, type ThreadMenuItem } from '../../components/messages/MessagesD3';
import * as MC from '../../constants/messagesCopy';
import { getLeaveCapabilities, leaveConversation } from '../../services/chatLeaveService';
import { leaveInquiry, leaveGroup } from '../../services/groupService';
import { GroupChatShareBar } from '../../components/groupShare/GroupChatShareBar';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Avatar, Badge, Button, WebPage } from './_shell';
import { useAuth } from '../../contexts/AuthContext';
import { DraftWithPiButton, fillIfComposerEmpty, takeComposerPrefill } from '../../components/pi/DraftWithPiButton';
import { useWebPiProfile, webChatPiContext, webChatPiVisible } from '../../components/pi/WebChatPiDraft';
import {
  getConversations,
  getMessages,
  sendMessage,
  subscribeToMessages,
  markMessagesAsRead,
  subscribeToMessageReads,
  updateMessageMetadata,
} from '../../services/messageService';
import { useRenterAccess } from '../../hooks/useRenterAccess';
import { RENTER_PAYWALL_ENABLED } from '../../constants/renterPaywall';
import { WebReadReceipt, webReceiptsVisible, isMessageRead } from '../../components/renterPaywall/WebReadReceipt';
import { useConversationTyping } from '../../hooks/useConversationTyping';
import { displayNameOf, safeInitials } from '../../utils/displayName';
import { ReportBlockSheet } from '../../components/ReportBlockSheet';
import { reportUser, blockUser, isUserBlocked } from '../../services/moderationService';
import { WebGroupInviteCard } from './_groupInvite';
import { getInviteStatuses } from '../../services/groupInviteService';
import { hasUnresolvedPendingInvite, supersededInviteCardIds, type InviteStatus } from '../../utils/groupInvite';
import { fetchRoomLabelForListingUsers } from '../../services/listingRoomsService';
import { MESSAGE_MAX_LENGTH, charactersLeft, checkMessageText } from '../../utils/messageLimits';
import { chatReportDetails, isAlreadyBlockedError } from '../../utils/chatSafety';
import { GroupListingMessageBlock } from '../../components/groupShare/GroupListingMessageBlock';
import { GroupChatListingPicker } from '../../components/groupShare/GroupChatListingPicker';
import { sharedListingIdOf, splitListingLinks, hasListingLink } from '../../utils/groupListingShare';
import { ListingLinkText } from '../../components/groupShare/GroupListingMessageCard';
import { WebSafeChatBanner } from '../../components/WebChatSafety';
import { getGroupMessages, sendGroupMessage, subscribeToGroupMessages } from '../../services/groupService';
import { groupIdForChat } from '../../utils/chatRoute';
import { useRoommateChatLock } from '../../hooks/useRoommateChatLock';
import { a11yState } from '../../utils/a11y';
import { notifySidebarRefresh } from '../../utils/sidebarRefresh';
import { RenterFeatureLock } from '../../components/renterPaywall/RenterFeatureLock';
import { supabase } from '../../lib/supabase';

import { palette } from '../../constants/tokens';
type DBMessage = {
  id: string;
  match_id: string;
  sender_id: string;
  content: string;
  created_at: string;
  message_type?: string;
  metadata?: any;
  read?: boolean | null;
  read_at?: string | null;
};

type Conversation = {
  matchId: string;
  matchType?: string | null;
  compatibilityScore?: number | null;
  participant?: { id?: string; full_name?: string | null; avatar_url?: string | null; city?: string | null } | null;
  listingId?: string | null;
  listingTitle?: string | null;
};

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

function initialsOf(name?: string | null) {
  return safeInitials(name);
}

function bubbleTime(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function groupRowToDB(m: { id: string; groupId: string; senderId: string; content: string; createdAt: string; messageType?: string; metadata?: any }): DBMessage {
  return { id: m.id, match_id: m.groupId, sender_id: m.senderId, content: m.content, created_at: m.createdAt, message_type: m.messageType || 'text', metadata: m.metadata || undefined };
}

export default function WebChatScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { width } = useWindowDimensions();
  const isNarrow = width < 768;
  const { user } = useAuth();
  const matchId: string | undefined = route?.params?.matchId || route?.params?.conversationId;
  // Group inquiry chats ('inquiry_<groupId>') and group chats ('group-<id>') use group_messages, same store as the phone.
  const chatGroupId = groupIdForChat(String(route?.params?.conversationId || ''), route?.params?.inquiryGroup?.id);

  const [conv, setConv] = useState<Conversation | null>(null);
  const [hydratedListingTitle, setHydratedListingTitle] = useState<string | null>(route?.params?.listingTitle || null);
  const [roomLabel, setRoomLabel] = useState<string | null>(null);
  const effectiveListingId = conv?.listingId || route?.params?.listingId || null;
  const effectiveListingTitle = conv?.listingTitle || hydratedListingTitle || route?.params?.listingTitle || null;
  useEffect(() => {
    if (!effectiveListingId || conv?.listingTitle || hydratedListingTitle) return;
    let alive = true;
    supabase.from('listings').select('id, title').eq('id', effectiveListingId).maybeSingle()
      .then(({ data }) => { if (alive && (data as any)?.title) setHydratedListingTitle(String((data as any).title)); })
      .catch(() => { /* non-blocking */ });
    return () => { alive = false; };
  }, [effectiveListingId, conv?.listingTitle, hydratedListingTitle]);
  useEffect(() => {
    setRoomLabel(null);
    if (!effectiveListingId || !user?.id) return;
    let alive = true;
    fetchRoomLabelForListingUsers(effectiveListingId, [user.id, conv?.participant?.id])
      .then((label) => { if (alive) setRoomLabel(label); })
      .catch(() => { /* non-blocking */ });
    return () => { alive = false; };
  }, [effectiveListingId, user?.id, conv?.participant?.id]);
  const [messages, setMessages] = useState<DBMessage[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [visitModalOpen, setVisitModalOpen] = useState(false);
  const [counterProposalMessageId, setCounterProposalMessageId] = useState<string | null>(null);
  const [leaveCaps, setLeaveCaps] = useState({ leaveInquiry: false, leaveConversation: false });
  const [leaveKind, setLeaveKind] = useState<null | 'inquiry' | 'conversation' | 'group'>(null);
  const [leaveBusy, setLeaveBusy] = useState(false);
  useEffect(() => { getLeaveCapabilities().then(setLeaveCaps).catch(() => undefined); }, []);
  const [loadedForMatchId, setLoadedForMatchId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const myPiProfile = useWebPiProfile(user?.id);
  const routePrefill = route?.params?.prefill;
  useEffect(() => {
    let alive = true;
    (async () => {
      let stored: string | null = null;
      for (const k of [route?.params?.conversationId, matchId, matchId ? `conv_${matchId}` : null, chatGroupId ? `group-${chatGroupId}` : null]) {
        if (!stored && k) stored = await takeComposerPrefill(String(k));
      }
      const text = typeof routePrefill === 'string' && routePrefill.trim() ? routePrefill : stored;
      if (alive && text && text.trim()) setDraft((cur) => (cur ? cur : text));
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId, routePrefill]);
  const [sending, setSending] = useState(false);
  const [listingPickerOpen, setListingPickerOpen] = useState(false);
  const scrollRef = useRef<ScrollView | null>(null);
  const inputRef = useRef<TextInput | null>(null);
  // Paid renter plans: roommate chats need Plus/Elite while RENTER_PAYWALL_ENABLED is ON (host / inquiry chats never locked).
  const chatLock = useRoommateChatLock(user?.id, chatGroupId ? { groupId: chatGroupId } : matchId ? { matchId } : null);
  // CTO-63 (Dec 11): read receipts are free for everyone.
  const renterAccess = useRenterAccess();
  // CTO-63: typing state (same presence channel as native). Rendering waits for Designer's Messages spec.
  const typing = useConversationTyping(chatGroupId ? null : matchId, user?.id);
  const showReceipts = webReceiptsVisible(RENTER_PAYWALL_ENABLED, !!chatGroupId, renterAccess.loading, renterAccess.eliteLocked('read_receipts'));
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const blockedRef = useRef(false);
  const reqIdRef = useRef(0);

  // group-invites-1215 parity with /messages split-pane: live status + supersede older cards.
  const [inviteStatuses, setInviteStatuses] = useState<Record<string, InviteStatus | null>>({});
  const [inviteStatusesLoadedKey, setInviteStatusesLoadedKey] = useState<string>('');
  const [inviteTick, setInviteTick] = useState(0);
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
    if (chatGroupId || !inviteIdsKey) return;
    const ids = inviteIdsKey.split(',');
    let alive = true;
    getInviteStatuses(ids)
      .then((res) => { if (alive) { setInviteStatuses(res); setInviteStatusesLoadedKey(`${inviteIdsKey}#${inviteTick}`); } })
      .catch(() => { if (alive) setInviteStatusesLoadedKey(`${inviteIdsKey}#${inviteTick}`); });
    return () => { alive = false; };
  }, [inviteIdsKey, inviteTick, chatGroupId]);
  const inviteStatusesReady = !inviteIdsKey || inviteStatusesLoadedKey === `${inviteIdsKey}#${inviteTick}`;

  const load = useCallback(async () => {
    if (!user?.id || !matchId) { setLoading(false); return; }
    const myReq = ++reqIdRef.current;
    setError(null);
    try {
      const [convs, msgs] = await Promise.all([
        getConversations(user.id).catch(() => [] as Conversation[]),
        chatGroupId
          ? getGroupMessages(chatGroupId, { limit: 100 }).then(rows => rows.map(groupRowToDB)).catch(() => [] as any[])
          : getMessages(matchId, 100, 0).catch(() => [] as any[]),
      ]);
      if (myReq !== reqIdRef.current) return;
      const foundConv = (convs as Conversation[]).find(c => c.matchId === matchId) || null;
      setConv(foundConv);
      setMessages(msgs as DBMessage[]);
      setInviteStatuses({});
      setInviteStatusesLoadedKey('');
      setLoadedForMatchId(matchId);
      if (!chatGroupId && foundConv?.participant?.id) {
        const blocked = await isUserBlocked(user.id, foundConv.participant.id).catch(() => false);
        if (myReq === reqIdRef.current) setIsBlocked(blocked);
      } else {
        setIsBlocked(false);
      }
    } catch (e: any) {
      console.warn('[WebChat] load failed', e?.message || e);
      if (myReq === reqIdRef.current) setError(e?.message || 'Could not load conversation');
    } finally {
      if (myReq === reqIdRef.current) setLoading(false);
    }
  }, [user?.id, matchId, chatGroupId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  useEffect(() => {
    if (!chatGroupId || !user?.id) return;
    const sub = subscribeToGroupMessages(chatGroupId, (incoming) => {
      const row = groupRowToDB(incoming);
      setMessages(curr => {
        if (curr.some(m => m.id === row.id)) return curr;
        const tempIdx = curr.findIndex(m => m.id.startsWith('temp-') && m.sender_id === row.sender_id && m.content === row.content);
        if (tempIdx >= 0) { const next = curr.slice(); next[tempIdx] = row; return next; }
        return [...curr, row];
      });
    });
    return () => { try { sub.unsubscribe(); } catch { /* no-op */ } };
  }, [chatGroupId, user?.id]);

  useEffect(() => {
    if (!showReceipts || !matchId) return;
    const cleanup = subscribeToMessageReads(matchId, (row) => {
      setMessages(curr => curr.map(m => (m.id === row.id ? { ...m, read: row.read ?? m.read, read_at: row.read_at ?? m.read_at } : m)));
    });
    return () => { try { cleanup(); } catch { /* no-op */ } };
  }, [showReceipts, matchId]);

  // Pass 9 fix: only mark DM read once messages & invite statuses have loaded and there is no unresolved pending invite card.
  const hasPendingInviteCard = useMemo(
    () => hasUnresolvedPendingInvite(messages, user?.id, inviteStatuses, supersededInviteCards),
    [messages, user?.id, inviteStatuses, supersededInviteCards],
  );
  const pendingInviteRef = useRef(false);
  useEffect(() => { pendingInviteRef.current = hasPendingInviteCard; }, [hasPendingInviteCard]);
  const isTabVisible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';

  useEffect(() => {
    if (!matchId || !user?.id || chatGroupId || loading || loadedForMatchId !== matchId || isBlocked) return;
    if (!inviteStatusesReady || hasPendingInviteCard || !isTabVisible()) return;
    markMessagesAsRead(user.id, matchId).then(() => notifySidebarRefresh()).catch(() => { /* no-op */ });
  }, [matchId, user?.id, chatGroupId, loading, loadedForMatchId, isBlocked, inviteStatusesReady, hasPendingInviteCard]);

  useEffect(() => {
    if (!matchId || !user?.id || chatGroupId) return;
    const cleanup = subscribeToMessages(matchId, (incoming: any) => {
      setMessages(curr => {
        if (curr.some(m => m.id === incoming.id)) return curr;
        const tempIdx = curr.findIndex(m => m.id.startsWith('temp-') && m.sender_id === incoming.sender_id && m.content === incoming.content);
        if (tempIdx >= 0) {
          const next = curr.slice();
          next[tempIdx] = incoming as DBMessage;
          return next;
        }
        return [...curr, incoming as DBMessage];
      });
      if (incoming.sender_id !== user.id && incoming.message_type !== 'group_invite' && !pendingInviteRef.current && isTabVisible()) {
        markMessagesAsRead(user.id, matchId).then(() => notifySidebarRefresh()).catch(() => { /* no-op */ });
      }
    });
    return () => { try { (cleanup as any)?.(); } catch { /* no-op */ } };
  }, [matchId, user?.id, chatGroupId]);

  useEffect(() => {
    if (typeof window === 'undefined' || (!sending && !draft.trim())) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [sending, draft]);

  useEffect(() => {
    if (messages.length > 0 && scrollRef.current) {
      try { scrollRef.current.scrollToEnd({ animated: true }); } catch { /* no-op */ }
    }
  }, [messages.length]);

  const send = useCallback(async () => {
    if (!user?.id || !matchId || sending || isBlocked) return;
    const checked = checkMessageText(draft);
    if (!checked.ok) { if (draft.trim()) setError(checked.error); return; }
    const text = checked.text;
    setSending(true);
    const optimistic: DBMessage = {
      id: `temp-${Date.now()}`,
      match_id: matchId,
      sender_id: user.id,
      content: text,
      created_at: new Date().toISOString(),
    };
    setMessages(curr => [...curr, optimistic]);
    setDraft('');
    try {
      if (chatGroupId) {
        const savedGroupMsg = await sendGroupMessage(user.id, chatGroupId, text);
        if (savedGroupMsg) {
          const row = groupRowToDB(savedGroupMsg);
          setMessages(curr => {
            const hasReal = curr.some(m => m.id === row.id);
            const withoutTemp = curr.filter(m => m.id !== optimistic.id);
            return hasReal ? withoutTemp : [...withoutTemp, row];
          });
        } else {
          getGroupMessages(chatGroupId, { limit: 100 })
            .then(rows => setMessages(rows.map(groupRowToDB)))
            .catch(() => { /* keep optimistic row */ });
        }
        return;
      }
      const saved = (await sendMessage(user.id, matchId, text)) as DBMessage;
      setMessages(curr => {
        const hasReal = curr.some(m => m.id === saved.id);
        const withoutTemp = curr.filter(m => m.id !== optimistic.id);
        return hasReal ? withoutTemp : [...withoutTemp, saved];
      });
    } catch (e: any) {
      console.warn('[WebChat] send failed', e?.message || e);
      setMessages(curr => curr.filter(m => m.id !== optimistic.id));
      setDraft(text);
      setError(e?.message || 'Could not send message');
    } finally {
      setSending(false);
      try { inputRef.current?.focus(); } catch { /* no-op */ }
    }
  }, [draft, user?.id, matchId, chatGroupId, sending, isBlocked]);

  const otherUserId = conv?.participant?.id;
  const threadVerification = useThreadVerification(chatGroupId ? null : otherUserId || null);
  const onReport = useCallback(async (reason: string, details?: string) => {
    if (!user?.id || !otherUserId || !matchId) throw new Error('Open a conversation first.');
    await reportUser(user.id, otherUserId, reason, chatReportDetails(matchId, details));
  }, [user?.id, otherUserId, matchId]);
  const onBlock = useCallback(async () => {
    if (!user?.id || !otherUserId) throw new Error('Open a conversation first.');
    try {
      await blockUser(user.id, otherUserId);
    } catch (e: any) {
      if (!isAlreadyBlockedError(e)) throw e;
    }
    blockedRef.current = true;
    setIsBlocked(true);
  }, [user?.id, otherUserId]);
  const closeSafety = useCallback(() => {
    setSafetyOpen(false);
    // After a block the thread is closed for this person: go back to the inbox.
    if (blockedRef.current) {
      blockedRef.current = false;
      try { navigation.navigate('WebMessages' as any); } catch { /* no-op */ }
    }
  }, [navigation]);

  if (!user?.id) {
    return (
      <WebPage>
        <View style={s.empty}>
          <Text style={s.emptyTitle}>Sign in to chat</Text>
          <Pressable style={s.emptyBtn} onPress={() => { try { navigation.navigate('Login' as any); } catch { /* no-op */ } }}>
            <Text style={{ color: C.onPrimary, fontWeight: '700' }}>Sign in</Text>
          </Pressable>
        </View>
      </WebPage>
    );
  }

  if (!matchId) {
    return (
      <WebPage>
        <View style={s.empty}>
          <Feather name="message-circle" size={32} color={C.ink3} />
          <Text style={s.emptyTitle}>No conversation selected</Text>
          <Text style={s.emptySub}>Open a chat from your inbox.</Text>
          <Pressable style={s.emptyBtn} onPress={() => { try { navigation.navigate('WebMessages' as any); } catch { /* no-op */ } }}>
            <Text style={{ color: C.onPrimary, fontWeight: '700' }}>Go to messages</Text>
          </Pressable>
        </View>
      </WebPage>
    );
  }

  const nameReady = !loading || !!conv?.participant;
  const name = nameReady ? displayNameOf(conv?.participant, 'Chat') : '';
  const grad = pickGradient(matchId);
  const openThreadProfile = () => {
    try {
      if (chatGroupId) { navigation.navigate('WebGroupInfo' as any, { id: chatGroupId, groupId: chatGroupId }); return; }
      if (!otherUserId) return;
      const participant = conv?.participant as any;
      if (conv?.matchType === 'roommate') navigation.navigate('WebRoommateDetail' as any, { userId: otherUserId });
      else if (participant?.role === 'host' || (effectiveListingId && (user as any)?.role !== 'host')) navigation.navigate('WebHostPublicProfile' as any, { hostId: otherUserId });
      else navigation.navigate('WebRenterProfileDetail' as any, { userId: otherUserId });
    } catch { /* no-op */ }
  };

  return (
    <WebPage focusedChat>
      <View style={{ flex: 1, minHeight: 0, minWidth: 0, backgroundColor: M3.canvas }}>
        <View testID="chat-header" style={{ backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: M3.hairline }}>
        <View style={s.header}>
          {isNarrow ? (
            <Pressable
              onPress={() => { if (navigation.canGoBack?.()) navigation.goBack(); else navigation.navigate('WebMessages'); }}
              accessibilityRole="button"
              accessibilityLabel="Back"
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
            >
              <Feather name="chevron-left" size={22} color={M3.ink} />
            </Pressable>
          ) : null}
          <Pressable
            onPress={openThreadProfile}
            disabled={!nameReady || (!chatGroupId && !otherUserId)}
            accessibilityRole="button"
            accessibilityLabel={chatGroupId ? 'View group info' : 'View profile of ' + name}
            testID="chat-view-profile"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0, minHeight: 44 }}
          >
          {nameReady ? (
            <MessagesAvatar uri={(conv?.participant as any)?.avatar_url || (conv?.participant as any)?.photos?.[0]} name={name} size={36} />
          ) : (
            <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: M3.avatarBg }} accessibilityLabel="Loading conversation" />
          )}
          <View style={{ flex: 1, minWidth: 0, marginRight: 8 }}>
            {nameReady ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', minWidth: 0 }}>
              <Text style={{ fontSize: 17, fontWeight: '700', color: M3.ink, flexShrink: 1, fontFamily: '"Plus Jakarta Sans", Inter, system-ui, sans-serif' as any }} numberOfLines={1} ellipsizeMode="tail">{name}</Text>
              {!chatGroupId ? <VerifiedIcon verified={!!otherUserId && isVerifiedStatus(threadVerification)} /> : null}
              </View>
            ) : (
              <View style={{ width: 120, height: 14, borderRadius: 7, backgroundColor: C.bg3, marginBottom: 4 }} />
            )}
            {!isNarrow ? (
              <ThreadContextLines
                mode="desktop"
                subRow={false}
                listingText={effectiveListingId ? 'Listing: ' + (effectiveListingTitle || 'View listing') : null}
                onListingPress={effectiveListingId ? () => { try { navigation.navigate('WebListingDetail' as any, { listingId: effectiveListingId }); } catch { /* no-op */ } } : undefined}
                listingTestID="chat-listing-link" /* testID="chat-listing-link" */
                subtitle={effectiveListingId ? null : (chatGroupId ? ('Group chat' + ((conv as any)?.memberCount ? ' · ' + (conv as any).memberCount + ' member' + ((conv as any).memberCount === 1 ? '' : 's') : '')) : (conv?.participant?.city || conv?.matchType || ''))}
                renterId={!chatGroupId ? conv?.participant?.id : null}
              />
            ) : null}
            {isNarrow && !effectiveListingId ? (
              <Text style={{ fontSize: 14, color: C.ink3 }} numberOfLines={1} ellipsizeMode="tail">
                {chatGroupId ? ('Group chat' + ((conv as any)?.memberCount ? ' · ' + (conv as any).memberCount + ' member' + ((conv as any).memberCount === 1 ? '' : 's') : '')) : (conv?.participant?.city || conv?.matchType || '')}
              </Text>
            ) : null}
          </View>
          </Pressable>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 }}>
          <PiPill onPress={() => navigation.navigate('WebAIAssistant', {
            conversationId: matchId,
            participantId: chatGroupId ? undefined : conv?.participant?.id,
            groupId: chatGroupId || undefined,
            listingId: effectiveListingId || undefined,
            participantName: chatGroupId ? undefined : name,
            groupName: chatGroupId ? name : undefined,
            listingTitle: effectiveListingTitle || undefined,
          })} />
          <IconButton icon="more-horizontal" label={MC.MSG_MORE_A11Y} testID="chat-more-options" expanded={menuOpen} onPress={() => setMenuOpen(true)} />
          </View>
        </View>
        {isNarrow ? (
          <ThreadContextLines
            mode="stack"
            indent={100}
            listingText={effectiveListingId ? 'Listing: ' + (effectiveListingTitle || 'View listing') : null}
            onListingPress={effectiveListingId ? () => { try { navigation.navigate('WebListingDetail' as any, { listingId: effectiveListingId }); } catch { /* no-op */ } } : undefined}
            listingTestID="chat-listing-link" /* testID="chat-listing-link" */
            renterId={!chatGroupId ? conv?.participant?.id : null}
          />
        ) : null}
        </View>


        <ThreadMenu
          visible={menuOpen}
          onClose={() => setMenuOpen(false)}
          items={([
            { id: 'media', label: 'Shared media', icon: 'image', onPress: () => { try { navigation.navigate('WebSharedMedia' as any, { matchId, groupId: chatGroupId || undefined, conversationName: name }); } catch { /* no-op */ } } },
            { id: 'report', label: MC.MSG_REPORT, icon: 'flag', destructive: true, onPress: () => setSafetyOpen(true) },
            ...(conv?.participant?.id ? [{ id: 'block', label: 'Block user', icon: 'slash', destructive: true, onPress: () => setSafetyOpen(true) }] : []),
            ...(chatGroupId && route?.params?.inquiryGroup && leaveCaps.leaveInquiry ? [{ id: 'leave', label: MC.MSG_LEAVE_INQUIRY, icon: 'log-out', destructive: true, onPress: () => setLeaveKind('inquiry') }] : []),
            ...(chatGroupId && !route?.params?.inquiryGroup ? [{ id: 'leave', label: MC.MSG_LEAVE_GROUP, icon: 'log-out', destructive: true, onPress: () => setLeaveKind('group') }] : []),
            ...(!chatGroupId && matchId && leaveCaps.leaveConversation ? [{ id: 'leave', label: MC.MSG_LEAVE_CONVERSATION, icon: 'log-out', destructive: true, onPress: () => setLeaveKind('conversation') }] : []),
          ] as ThreadMenuItem[])}
        />
        <ConfirmDialog
          visible={leaveKind !== null}
          title={leaveKind === 'inquiry' ? MC.MSG_LEAVE_INQUIRY_TITLE : leaveKind === 'group' ? 'Leave Group?' : MC.MSG_LEAVE_CONVERSATION}
          body={leaveKind === 'inquiry' ? MC.MSG_LEAVE_INQUIRY_BODY : leaveKind === 'group' ? 'Are you sure you want to leave this group?' : MC.msgLeaveConversationBody(name)}
          confirmLabel={leaveBusy ? MC.MSG_LEAVING : MC.MSG_LEAVE}
          destructive
          busy={leaveBusy}
          onCancel={() => { if (!leaveBusy) setLeaveKind(null); }}
          onConfirm={async () => {
            setLeaveBusy(true);
            try {
              if (leaveKind === 'inquiry' && chatGroupId) await leaveInquiry(chatGroupId);
              else if (leaveKind === 'group' && chatGroupId && user?.id) await leaveGroup(user.id, chatGroupId);
              else if (leaveKind === 'conversation' && matchId) await leaveConversation(matchId);
              setLeaveKind(null);
              navigation.navigate('WebMessages');
            } catch {
              setLeaveKind(null);
            } finally {
              setLeaveBusy(false);
            }
          }}
        />

        {error ? (
          <View style={{ padding: 12, backgroundColor: '#FEF2F2', borderBottomWidth: 1, borderBottomColor: '#FCA5A5' }}>
            <Text style={{ color: '#B91C1C', fontSize: 14 }}>{error}</Text>
          </View>
        ) : null}

        {chatGroupId && !route?.params?.inquiryGroup ? <GroupChatShareBar onPress={() => setListingPickerOpen(true)} /> : null}

        <ScrollView
          ref={scrollRef}
          style={{ flex: 1, minHeight: 0, backgroundColor: M3.canvas }}
          contentContainerStyle={{ padding: isNarrow ? 12 : 24, maxWidth: 760, width: '100%', alignSelf: 'center' }}
        >
          {loading ? (
            <View style={{ alignItems: 'center', padding: 48 }}><ActivityIndicator color={C.primary} /></View>
          ) : messages.length === 0 ? (
            <Text style={{ textAlign: 'center', color: C.ink4, fontSize: 14, marginTop: 32 }}>
              Say hi to start the conversation.
            </Text>
          ) : messages.map((m, mi) => {
            const prevM = mi > 0 ? messages[mi - 1] : null;
            const nextM = mi < messages.length - 1 ? messages[mi + 1] : null;
            const showDay = !prevM || !sameDay(prevM.created_at, m.created_at);
            const lastInRun = !nextM || nextM.sender_id !== m.sender_id || !sameDay(nextM.created_at, m.created_at);
            const lastOwnId = [...messages].reverse().find((x) => x.sender_id === user.id && !String(x.id).startsWith('temp-'))?.id;
            const receiptShown = showReceipts && m.sender_id === user.id && m.id === lastOwnId;
            const dayNode = showDay ? <DayDivider label={dayDividerLabel(m.created_at)} /> : null;
            const sharedProfile = extractSharedProfileCard(m);
            if (sharedProfile) {
              return (
                <View key={m.id}>
                  {dayNode}
                  <View style={{ alignItems: m.sender_id === user.id ? 'flex-end' : 'flex-start', marginBottom: 12 }}>
                    <SharedProfileChatCard
                      data={sharedProfile}
                      onPress={(d) => {
                        try {
                          if (d.kind === 'group') navigation.navigate('WebRoommateGroupDetail' as any, { groupId: d.id });
                          else navigation.navigate('WebRoommateDetail' as any, { userId: d.id });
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
                  <View style={{ alignItems: m.sender_id === user.id ? 'flex-end' : 'flex-start', marginBottom: 12, gap: 6 }}>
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
                    {vConfirmed ? <ChatVisitCalendarActions message={m} /> : null}
                  </View>
                </View>
              );
            }
            if (m.message_type === 'file' || m.message_type === 'document') {
              const fm = m.metadata || {};
              return (
                <View key={m.id}>
                  {dayNode}
                  <View style={{ alignItems: m.sender_id === user.id ? 'flex-end' : 'flex-start', marginBottom: 12 }}>
                    <ChatFileMessage
                      url={fm.url || fm.fileUrl || fm.file_url}
                      path={fm.path}
                      filename={fm.name || fm.fileName || fm.filename || 'Attachment'}
                      mimeType={fm.mimeType || fm.mime_type || 'application/octet-stream'}
                      sizeBytes={Number(fm.size || fm.fileSize || fm.sizeBytes || 0)}
                      isMine={m.sender_id === user.id}
                      timestamp={m.created_at}
                    />
                  </View>
                </View>
              );
            }
            if (m.message_type === 'group_invite' && m.metadata?.inviteId && !chatGroupId) {
              return (
                <View key={m.id}>
                {dayNode}
                <View style={{ alignItems: m.sender_id === user.id ? 'flex-end' : 'flex-start', marginBottom: 12 }}>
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
            const aptMeta = m.metadata;
            const showTourCard = aptMeta?.kind === 'apartment_inquiry' && (aptMeta?.event === 'confirm' || aptMeta?.event === 'accept') && aptMeta?.inquiry_id;
            const showVisitCal = m.message_type === 'visit_request' && ['confirmed', 'accepted'].includes(aptMeta?.status);
            return (
              <View key={m.id}>
              {dayNode}
              <View style={{ flexDirection: 'row', justifyContent: isMe ? 'flex-end' : 'flex-start', alignItems: 'flex-end', gap: 8, marginBottom: lastInRun ? 12 : 4, width: '100%', minWidth: 0 }}>
                {!isMe && !(chatGroupId && sharedListingIdOf(m)) ? (
                  showDay || !prevM || prevM.sender_id !== m.sender_id
                    ? <MessagesAvatar uri={(m as any).sender_avatar_url || (!chatGroupId ? conv?.participant?.avatar_url : undefined)} name={(m as any).sender_name || name} size={28} />
                    : <View style={{ width: 28, flexShrink: 0 }} />
                ) : null}
                <View style={{ alignItems: isMe ? 'flex-end' : 'flex-start', maxWidth: (chatGroupId && sharedListingIdOf(m) ? '100%' : isNarrow ? '76%' : '62%') as any, minWidth: 0, flexShrink: 1 }}>
                {chatGroupId && sharedListingIdOf(m) ? (
                  <GroupListingMessageBlock message={m} groupId={chatGroupId} viewerId={user.id} isMe={isMe} textColor={C.ink} canShortlist={!route?.params?.inquiryGroup} />
                ) : (
                <View style={[s.bubble, isMe ? s.bubbleMe : s.bubbleThem, lastInRun ? (isMe ? { borderBottomRightRadius: 6 } : { borderBottomLeftRadius: 6 }) : null]}>
                  {hasListingLink(m.content) ? (
                    <ListingLinkText segments={splitListingLinks(m.content)} color={M3.ink} onOpen={(lid) => { try { navigation.navigate('WebListingDetail' as any, { listingId: lid }); } catch { /* no-op */ } }} />
                  ) : (
                  <Text style={{ fontSize: 15, color: M3.ink, lineHeight: 21, fontFamily: 'Inter, system-ui, sans-serif' as any }}>{chatLock.display(m.content, isMe)}</Text>
                  )}
                </View>
                )}
                {showTourCard ? <ChatTourCard inquiryId={aptMeta.inquiry_id} /> : null}
                {showVisitCal ? <ChatVisitCalendarActions message={m} /> : null}
                {receiptShown ? (
                  <ReceiptLabel text={(isMessageRead(m) ? 'Seen · ' : 'Sent · ') + bubbleTime(isMessageRead(m) ? (m.read_at || m.created_at) : m.created_at)} />
                ) : lastInRun ? (
                  <Text style={{ fontSize: 14, color: '#5F6368', marginTop: 4 }}>{bubbleTime(m.created_at)}</Text>
                ) : null}
                </View>
              </View>
              </View>
            );
          })}
        </ScrollView>

        {isBlocked ? (
          <View
            accessibilityRole="alert"
            testID="chat-blocked-banner"
            style={{ padding: 14, borderTopWidth: 1, borderTopColor: '#FCA5A5', backgroundColor: '#FEF2F2', alignItems: 'center' }}
          >
            <Text style={{ color: '#B91C1C', fontSize: 14, fontWeight: '600', textAlign: 'center' }}>
              You blocked this user. Unblock them in Settings → Blocked users to send messages.
            </Text>
          </View>
        ) : chatLock.locked ? <RenterFeatureLock variant="bar" reason={chatLock.reason} testID="chat-renter-lock" /> : (
        <>
        <DraftWithPiButton
          key={matchId}
          visible={webChatPiVisible({ loading, loadedForMatchId, matchId, messageCount: messages.length, isGroup: !!chatGroupId })}
          {...webChatPiContext(effectiveListingId, effectiveListingTitle, myPiProfile)}
          value={draft}
          onPrefill={(text) => fillIfComposerEmpty(setDraft, text)}
        />
        <View testID="chat-composer" style={s.composer}>
<WebChatAttachmentButton
            userId={user?.id}
            matchId={matchId}
            groupId={chatGroupId}
            disabled={sending || isBlocked}
            onShareListing={chatGroupId && !route?.params?.inquiryGroup ? () => setListingPickerOpen(true) : undefined}
            onError={(message) => setError(message)}
            onReloadGroup={(gid) => { getGroupMessages(gid, { limit: 100 }).then(rows => setMessages(rows.map(groupRowToDB))).catch(() => {}); }}
            onSent={(saved) => setMessages((curr) => curr.some((m) => m.id === saved.id) ? curr : [...curr, saved as any])}
          />
          <TextInput
            ref={inputRef}
            value={draft}
            onChangeText={(t) => { setDraft(t); typing.notifyTyping(t.length > 0); }}
            placeholder="Write a message…"
            placeholderTextColor={C.ink4}
            style={s.input}
            onSubmitEditing={send}
            returnKeyType="send"
            blurOnSubmit={false}
            maxLength={MESSAGE_MAX_LENGTH}
            accessibilityLabel="Message"
            testID="chat-composer-input"
          />
          {charactersLeft(draft) !== null ? (
            <Text style={{ fontSize: 14, color: C.ink3 }} accessibilityLiveRegion="polite">{`${charactersLeft(draft)} left`}</Text>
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
      </View>
      {listingPickerOpen && chatGroupId ? (
        <GroupChatListingPicker visible={listingPickerOpen} groupId={chatGroupId} groupName={null} onClose={() => setListingPickerOpen(false)} onSent={() => { if (chatGroupId) getGroupMessages(chatGroupId, { limit: 100 }).then(rows => setMessages(rows.map(groupRowToDB))).catch(() => {}); }} />
      ) : null}
      <ReportBlockSheet
        visible={safetyOpen && !!otherUserId}
        onClose={closeSafety}
        userName={name}
        type="user"
        onReport={onReport}
        onBlock={onBlock}
      />
      <VisitRequestModal
        visible={visitModalOpen}
        onClose={() => { setVisitModalOpen(false); setCounterProposalMessageId(null); }}
        address={String((messages.find((x: any) => x.id === counterProposalMessageId) as any)?.metadata?.address || 'Address pending')}
        onSubmit={async (data) => {
          if (!user?.id || !matchId) return;
          const prior = messages.find((x: any) => x.id === counterProposalMessageId) as any;
          const metadata = {
            proposed_date: data.proposedDate,
            proposed_time: data.proposedTime,
            note: data.note,
            address: prior?.metadata?.address || 'Address pending',
            listing_id: prior?.metadata?.listing_id ?? null,
            status: 'pending',
          };
          const displayContent = 'Visit request for ' + metadata.address + ' on ' + data.proposedDate;
          const result = await sendStructuredMessage(user.id, matchId, 'visit_request', metadata, displayContent);
          if (counterProposalMessageId) {
            try {
              await updateMessageMetadata(counterProposalMessageId, { status: 'counter_proposed' });
            } catch { /* ignore */ }
          }
          setMessages((curr) => [
            ...curr.map((x: any) => (x.id === counterProposalMessageId ? { ...x, metadata: { ...(x as any).metadata, status: 'counter_proposed' } } : x)),
            { id: result?.id || String(Date.now()), match_id: matchId, sender_id: user.id, content: displayContent, created_at: new Date().toISOString(), read: false, message_type: 'visit_request', metadata } as any,
          ]);
          setVisitModalOpen(false);
          setCounterProposalMessageId(null);
        }}
      />
    </WebPage>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 64, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: '#FFFFFF' },
  bubble: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, maxWidth: '100%' as any },
  bubbleMe: { backgroundColor: M3.tint, borderWidth: 1, borderColor: M3.outgoingBorder },
  bubbleThem: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: M3.hairlineStrong },
  composer: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: M3.hairline, backgroundColor: '#FFFFFF' },
  input: { flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 22, borderWidth: 1, borderColor: M3.hairlineStrong, backgroundColor: M3.canvas, fontSize: 16, color: M3.ink, fontFamily: 'Inter, system-ui, sans-serif' as any, ...(({ outlineStyle: 'none' } as any)) },
  sendBtn: { flexShrink: 0, width: 44, height: 44, borderRadius: 999, backgroundColor: M3.coral, alignItems: 'center', justifyContent: 'center' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, gap: 12 },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: C.ink },
  emptySub: { fontSize: 14, color: C.ink3, textAlign: 'center' },
  emptyBtn: { backgroundColor: C.primary, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10 },
});
