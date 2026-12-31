import { ChatPhoto, imagesOfMessage } from '../../../components/messages/ChatPhoto';
import { ThreadContextLines } from '../../../components/messages/ThreadContextLines';
import * as MC from '../../../constants/messagesCopy';
import { M3, IconButton, VerifiedIcon, UnreadBadge, ThreadMenu, ConfirmDialog, NoticeBar, TypingRow, SystemRow, type ThreadMenuItem } from '../../../components/messages/MessagesD3';
import { useVerificationStatuses, isVerifiedStatus } from '../../../components/verification/VerificationStatusBadges';
import { getLeaveCapabilities, leaveConversation, myHiddenConversationIds, type LeaveCapabilities } from '../../../services/chatLeaveService';
import { leaveGroup, leaveInquiry } from '../../../services/groupService';
import { reportUser, blockUser, reportGroup } from '../../../services/moderationService';
import { chatReportDetails, isAlreadyBlockedError } from '../../../utils/chatSafety';
import { ReportBlockSheet } from '../../../components/ReportBlockSheet';
const MSG_HEADING = '"Plus Jakarta Sans", Inter, system-ui, sans-serif' as any;
const MSG_BODY = 'Inter, system-ui, sans-serif' as any;
import { dayDividerLabel, sameDay } from '../../../components/messages/ThreadContextLines';
import { MessagesAvatar, DayDivider, ReceiptLabel, PiPill } from '../../../components/messages/MessagesD3';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { WebReadReceipt, isMessageRead } from '../../../components/renterPaywall/WebReadReceipt';
import { useConversationTyping } from '../../../hooks/useConversationTyping';
import { subscribeToMessageReads } from '../../../services/messageService';
import { View, Text, Pressable, StyleSheet, ScrollView, TextInput, ActivityIndicator, useWindowDimensions } from 'react-native';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { A, R, AgentShell, Avatar, Badge, Btn, Small } from './_shell';
import { useAuth } from '../../../contexts/AuthContext';
import { WebSafeChatBanner } from '../../../components/WebChatSafety';
import {
  getConversations,
  getMessages,
  sendMessage,
  markMessagesAsRead,
  subscribeToMessages,
} from '../../../services/messageService';
import { displayNameOf, safeInitials } from '../../../utils/displayName';

import { palette } from '../../../constants/tokens';
type Conversation = {
  matchId: string;
  matchType?: string | null;
  compatibilityScore?: number | null;
  participant?: { id?: string; full_name?: string | null; avatar_url?: string | null; city?: string | null } | null;
  lastMessage?: string | null;
  lastMessageAt?: string | null;
  unreadCount?: number;
};

type DBMessage = {
  read?: boolean | null;
  read_at?: string | null;
  id: string;
  match_id: string;
  sender_id: string;
  content: string;
  created_at: string;
};

const PALETTE = [palette.coral, '#4ECDC4', '#FFA500', palette.amber, '#5B7FFF', '#3ECF8E'];
function colorFor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
function initialsOf(name?: string | null) {
  return safeInitials(name);
}
function bubbleTime(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
function relTime(iso?: string | null) {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (isNaN(t)) return '';
  const mins = Math.floor((Date.now() - t) / 60000);
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
}
function kindOf(c: Conversation): 'group' | 'host' | 'renter' {
  const t = (c.matchType || '').toLowerCase();
  if (t.includes('group')) return 'group';
  if (t.includes('host') || t.includes('listing') || t.includes('property')) return 'host';
  return 'renter';
}

const FILTERS: Array<{ id: 'all' | 'group' | 'host' | 'renter'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'group', label: 'Groups' },
  { id: 'host', label: 'Hosts' },
  { id: 'renter', label: 'Renters' },
];

export default function WebAgentChatScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const initialMatchId: string | undefined = route?.params?.matchId || route?.params?.conversationId;
  const initialGroupId: string | undefined = route?.params?.groupId;

  const [convs, setConvs] = useState<Conversation[]>([]);
  const [active, setActive] = useState<string | null>(initialMatchId || null);
  const { width: winW } = useWindowDimensions();
  const narrowChat = winW < 900;
  const [mobileThread, setMobileThread] = useState(!!initialMatchId);
  // CTO-63: typing state, same presence channel as native. Rendering waits for Designer's Messages spec.
  const typing = useConversationTyping(active, user?.id);
  useEffect(() => {
    if (!active) return;
    const cleanup = subscribeToMessageReads(active, (row) => {
      setMessages((curr) => curr.map((m) => (m.id === row.id ? { ...m, read: row.read ?? m.read, read_at: row.read_at ?? m.read_at } : m)));
    });
    return () => { try { cleanup(); } catch { /* no-op */ } };
  }, [active]);
  const [filter, setFilter] = useState<'all' | 'group' | 'host' | 'renter'>('all');
  const [search, setSearch] = useState('');

  const [messages, setMessages] = useState<DBMessage[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [listErr, setListErr] = useState<string | null>(null);
  const [msgErr, setMsgErr] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const scrollRef = useRef<ScrollView | null>(null);
  const [reportOpen, setReportOpen] = useState(false); // scam-report / block sheet for the open chat
  const [menuOpen, setMenuOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [leaveKind, setLeaveKind] = useState<null | 'conversation' | 'group' | 'inquiry'>(null);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [leaveCaps, setLeaveCaps] = useState<LeaveCapabilities>({ leaveInquiry: false, leaveConversation: false });
  const [blockedIds, setBlockedIds] = useState<Record<string, boolean>>({});
  const [leftThreads, setLeftThreads] = useState<Record<string, 'conversation' | 'group' | 'inquiry'>>({});
  useEffect(() => {
    let cancelled = false;
    getLeaveCapabilities().then((c) => { if (!cancelled) setLeaveCaps(c); }).catch(() => {});
    return () => { cancelled = true; };
  }, [user?.id]);
  const verifiedMap = useVerificationStatuses(convs.map((c) => c.participant?.id));
  const listReqRef = useRef(0);
  const msgReqRef = useRef(0);

  const loadList = useCallback(async () => {
    if (!user?.id) { setLoadingList(false); return; }
    const reqId = ++listReqRef.current;
    setListErr(null);
    setLoadingList(true);
    try {
      const loaded = (await getConversations(user.id)) as Conversation[];
      const hidden = await myHiddenConversationIds();
      const data = loaded.filter((c) => !hidden.has(String(c.matchId)));
      if (reqId !== listReqRef.current) return;
      setConvs(data);
      if (!active && data.length > 0) {
        let pre: string | null = initialMatchId || null;
        if (!pre && initialGroupId) {
          const hit = data.find((c: any) => c.groupId === initialGroupId);
          if (hit) pre = hit.matchId;
        }
        setActive(pre || data[0].matchId);
      }
    } catch (e: any) {
      if (reqId === listReqRef.current) setListErr(e?.message || 'Failed to load conversations');
    } finally {
      if (reqId === listReqRef.current) setLoadingList(false);
    }
  }, [user?.id, active, initialMatchId]);

  useFocusEffect(useCallback(() => { loadList(); }, [loadList]));

  // Load messages when active changes
  useEffect(() => {
    if (!active || !user?.id) { setMessages([]); return; }
    const reqId = ++msgReqRef.current;
    setLoadingMsgs(true);
    setMsgErr(null);
    (async () => {
      try {
        const msgs = (await getMessages(active, 100, 0)) as DBMessage[];
        if (reqId !== msgReqRef.current) return;
        setMessages(msgs);
        markMessagesAsRead(user.id, active).catch(() => { /* no-op */ });
      } catch (e: any) {
        if (reqId === msgReqRef.current) setMsgErr(e?.message || 'Could not load messages');
      } finally {
        if (reqId === msgReqRef.current) setLoadingMsgs(false);
      }
    })();
  }, [active, user?.id]);

  // Realtime subscription
  useEffect(() => {
    if (!active || !user?.id) return;
    const cleanup = subscribeToMessages(active, (incoming: any) => {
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
      if (incoming.sender_id !== user.id) {
        markMessagesAsRead(user.id, active).catch(() => { /* no-op */ });
      }
    });
    return () => { try { (cleanup as any)?.(); } catch { /* no-op */ } };
  }, [active, user?.id]);

  useEffect(() => {
    if (messages.length > 0 && scrollRef.current) {
      try { scrollRef.current.scrollToEnd({ animated: true }); } catch { /* no-op */ }
    }
  }, [messages.length]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return convs.filter(c => {
      if (filter !== 'all' && kindOf(c) !== filter) return false;
      if (!q) return true;
      const name = (displayNameOf(c.participant, '')).toLowerCase();
      const last = (c.lastMessage || '').toLowerCase();
      return name.includes(q) || last.includes(q);
    });
  }, [convs, filter, search]);

  const activeConv = useMemo(() => convs.find(c => c.matchId === active) || null, [convs, active]);
  const activeKind = activeConv ? kindOf(activeConv) : 'renter';

  const send = useCallback(async () => {
    const text = draft.trim();
    if (!text || !user?.id || !active || sending) return;
    setSending(true);
    const optimistic: DBMessage = {
      id: `temp-${Date.now()}`,
      match_id: active,
      sender_id: user.id,
      content: text,
      created_at: new Date().toISOString(),
    };
    setMessages(curr => [...curr, optimistic]);
    setDraft('');
    try {
      const saved = (await sendMessage(user.id, active, text)) as DBMessage;
      setMessages(curr => {
        const hasReal = curr.some(m => m.id === saved.id);
        const withoutTemp = curr.filter(m => m.id !== optimistic.id);
        return hasReal ? withoutTemp : [...withoutTemp, saved];
      });
    } catch (e: any) {
      setMessages(curr => curr.filter(m => m.id !== optimistic.id));
      setDraft(text);
      setMsgErr(e?.message || 'Could not send message');
    } finally {
      setSending(false);
    }
  }, [draft, user?.id, active, sending]);

  if (!user?.id) {
    return (
      <AgentShell activeKey="WebAgentChat">
        <View style={s.empty}>
          <Feather name="lock" size={28} color={A.ink3} />
          <Text style={s.emptyTitle}>Sign in to view messages</Text>
        </View>
      </AgentShell>
    );
  }

  return (
    <AgentShell activeKey="WebAgentChat" scroll={false} noPadding bg={A.bg}>
      <View style={s.layout}>
        <View style={[s.list, narrowChat && { width: '100%' as any, display: mobileThread ? 'none' : 'flex' } as any]}>
          <View style={s.listHeader}>
            <Text style={s.listTitle} accessibilityRole="header">Messages</Text>
            <View style={{ position: 'relative' as any }}>
              <Feather name="search" size={18} color={M3.secondary} style={{ position: 'absolute' as any, left: 16, top: 15, zIndex: 1 }} />
              <TextInput
                placeholder="Search conversations"
                placeholderTextColor={A.ink4}
                value={search}
                onChangeText={setSearch}
                style={[s.search, { paddingLeft: 44 }]}
              />
            </View>
            <View style={s.filterRow}>
              {FILTERS.map(f => (
                <Pressable key={f.id} accessibilityRole="tab" accessibilityState={{ selected: filter === f.id }} style={[s.filterChip, filter === f.id && s.filterChipActive]} onPress={() => setFilter(f.id)}>
                  <Text style={[s.filterTxt, filter === f.id && { color: '#fff' }]}>{f.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          <ScrollView style={{ flex: 1 }}>
            {loadingList && convs.length === 0 ? (
              <View style={{ padding: 32, alignItems: 'center' }}><ActivityIndicator color={A.primary} /></View>
            ) : listErr && convs.length === 0 ? (
              <View style={{ padding: 24, alignItems: 'center', gap: 10 }}>
                <Feather name="alert-circle" size={22} color={A.ink4} />
                <Small style={{ textAlign: 'center' }}>{listErr}</Small>
                <Btn label="Try again" feather="refresh-cw" size="sm" onPress={loadList} />
              </View>
            ) : filtered.length === 0 ? (
              <View style={{ padding: 32, alignItems: 'center', gap: 10 }}>
                <Feather name="message-circle" size={26} color={A.ink4} />
                <Small style={{ textAlign: 'center' }}>
                  {convs.length === 0 ? 'No conversations yet.' : 'No matches for this filter.'}
                </Small>
              </View>
            ) : filtered.map((c) => {
              const isA = c.matchId === active && !narrowChat;
              const k = kindOf(c);
              const name = displayNameOf(c.participant, '') || (k === 'group' ? 'Group chat' : 'Conversation');
              const unread = c.unreadCount || 0;
              const tag = k === 'group' ? 'Group' : k === 'host' ? 'Host' : 'Renter';
              const cc = c as any;
              const context = k === 'group'
                ? (cc.memberCount ? 'Group chat · ' + cc.memberCount + ' member' + (cc.memberCount === 1 ? '' : 's') : 'Group chat')
                : (cc.listingTitle ? cc.listingTitle + (c.participant?.city ? ' · ' + c.participant.city : '') : (c.participant?.city || ''));
              const preview = c.lastMessage || 'Say hi to start the conversation';
              return (
                <Pressable key={c.matchId} style={[s.row, isA && s.rowActive]} onPress={() => { setActive(c.matchId); setMobileThread(true); }}
                  accessibilityRole="button"
                  accessibilityLabel={[name, tag, preview, relTime(c.lastMessageAt), unread ? unread + ' unread' : ''].filter(Boolean).join(', ')}
                  testID="chat-row">
                  <MessagesAvatar uri={(c.participant as any)?.avatar_url} name={name} size={52} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 1, minWidth: 0 }}>
                        <Text style={s.rowName} numberOfLines={1}>{name}</Text>
                        {k !== 'group' ? <VerifiedIcon verified={!!c.participant?.id && isVerifiedStatus(verifiedMap[c.participant.id])} /> : null}
                      </View>
                      <Text style={s.rowTime}>{relTime(c.lastMessageAt)}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                      <Text style={{ fontSize: 14, fontWeight: '600', color: M3.ink, backgroundColor: M3.canvas, borderRadius: 6, paddingHorizontal: 6, flexShrink: 0, fontFamily: MSG_BODY }} testID="chat-row-tag">{tag}</Text>
                      {context ? <Text style={{ fontSize: 14, color: M3.secondary, flexShrink: 1, fontFamily: MSG_BODY }} numberOfLines={1}>{context}</Text> : null}
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 }}>
                      <Text style={[s.rowLast, unread > 0 ? { color: M3.ink, fontWeight: '600' } : null]} numberOfLines={1}>{preview}</Text>
                      <UnreadBadge count={unread} />
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <View style={[s.chat, narrowChat && { display: mobileThread ? 'flex' : 'none' } as any]}>
          {!activeConv ? (
            <View style={s.empty}>
              <Feather name="message-circle" size={32} color={A.ink3} />
              <Text style={s.emptyTitle}>Select a conversation</Text>
              <Small style={{ textAlign: 'center' }}>Pick a thread from the list to start messaging.</Small>
            </View>
          ) : (
            <>
              <View testID="chat-header" style={{ backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: M3.hairline }}>
                <View style={s.chatHeader}>
                {narrowChat ? (
                  <IconButton icon="chevron-left" label="Back" testID="chat-back" onPress={() => setMobileThread(false)} />
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={activeKind === 'group' ? 'View group info' : 'View profile of ' + (displayNameOf(activeConv.participant, '') || 'Conversation')}
                  disabled={!activeConv.participant?.id && !(activeConv as any).groupId}
                  onPress={() => {
                    try {
                      const ac = activeConv as any;
                      if (activeKind === 'group') {
                        if (ac.groupId) nav.navigate('WebGroupInfo' as any, { id: ac.groupId, groupId: ac.groupId });
                        return;
                      }
                      if (activeConv.participant?.id) nav.navigate('WebRenterProfileDetail' as any, { userId: activeConv.participant.id });
                    } catch { /* no-op */ }
                  }}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0, minHeight: 44 }}
                  testID="chat-view-profile"
                >
                  <MessagesAvatar uri={(activeConv.participant as any)?.avatar_url} name={displayNameOf(activeConv.participant, 'Chat')} size={36} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', minWidth: 0 }}>
                    <Text numberOfLines={1} ellipsizeMode="tail" style={{ fontWeight: '700', color: M3.ink, fontSize: 17, fontFamily: MSG_HEADING, flexShrink: 1 }}>
                      {displayNameOf(activeConv.participant, '') || (activeKind === 'group' ? 'Group chat' : 'Conversation')}
                    </Text>
                    {activeKind !== 'group' ? <VerifiedIcon verified={!!activeConv.participant?.id && isVerifiedStatus(verifiedMap[activeConv.participant.id])} /> : null}
                    </View>
                    {!(activeConv as any).listingId ? (
                      <Text numberOfLines={1} ellipsizeMode="tail" style={{ fontSize: 14, color: M3.secondary, fontFamily: MSG_BODY }}>{activeKind === 'group' ? 'Group chat'
                        : activeKind === 'host' ? ('Host' + (activeConv.participant?.city ? ' · ' + activeConv.participant.city : ''))
                        : ('Renter' + (activeConv.participant?.city ? ' · ' + activeConv.participant.city : ''))}</Text>
                    ) : !narrowChat ? (
                      <ThreadContextLines
                        mode="desktop"
                        subRow={false}
                        listingText={'Listing: ' + ((activeConv as any).listingTitle || 'View listing')}
                        onListingPress={() => { try { nav.navigate('WebListingDetail' as any, { listingId: (activeConv as any).listingId }); } catch { /* no-op */ } }}
                        listingTestID="agent-listing-link"
                      />
                    ) : null}
                  </View>
                </Pressable>
                <PiPill onPress={() => { try { nav.navigate('WebAIAssistant' as any, { conversationId: activeConv.matchId, participantId: activeKind === 'group' ? undefined : activeConv.participant?.id, groupId: (activeConv as any).groupId || undefined, listingId: (activeConv as any).listingId || undefined, participantName: activeKind === 'group' ? undefined : (displayNameOf(activeConv.participant, '') || undefined), listingTitle: (activeConv as any).listingTitle || undefined }); } catch { /* no-op */ } }} />
                <IconButton icon="more-vertical" label={MC.MSG_MORE_A11Y} testID="chat-more-options" expanded={menuOpen} onPress={() => setMenuOpen(true)} />
                </View>
                {narrowChat && (activeConv as any).listingId ? (
                  <ThreadContextLines
                    mode="stack"
                    indent={100}
                    listingText={'Listing: ' + ((activeConv as any).listingTitle || 'View listing')}
                    onListingPress={() => { try { nav.navigate('WebListingDetail' as any, { listingId: (activeConv as any).listingId }); } catch { /* no-op */ } }}
                    listingTestID="agent-listing-link"
                  />
                ) : null}
              </View>

              <WebSafeChatBanner conversationId={activeConv.matchId} />

              {msgErr ? (
                <View style={{ padding: 10, backgroundColor: 'rgba(239,68,68,0.08)', borderBottomWidth: 1, borderBottomColor: 'rgba(239,68,68,0.3)' }}>
                  <Text style={{ color: '#b91c1c', fontSize: 14, fontWeight: '600' }}>{msgErr}</Text>
                </View>
              ) : null}

              <ScrollView ref={scrollRef} style={{ flex: 1, minHeight: 0, backgroundColor: M3.canvas }} contentContainerStyle={{ padding: narrowChat ? 12 : 24 }}>
                {loadingMsgs ? (
                  <View style={{ alignItems: 'center', padding: 40 }}><ActivityIndicator color={M3.ink} /></View>
                ) : messages.length === 0 ? (
                  <Text style={{ textAlign: 'center', color: M3.secondary, fontSize: 14, marginTop: 32 }}>
                    Say hi to start the conversation.
                  </Text>
                ) : messages.map((m, mi) => {
                  const isMe = m.sender_id === user.id;
                  const prevM = mi > 0 ? messages[mi - 1] : null;
                  const nextM = mi < messages.length - 1 ? messages[mi + 1] : null;
                  const showDay = !prevM || !sameDay(prevM.created_at, m.created_at);
                  const lastInRun = !nextM || nextM.sender_id !== m.sender_id || !sameDay(nextM.created_at, m.created_at);
                  const lastOwnId = [...messages].reverse().find((x) => x.sender_id === user.id && !String(x.id).startsWith('temp-'))?.id;
                  const receiptShown = isMe && m.id === lastOwnId;
                  return (
                    <View key={m.id}>
                    {showDay ? <DayDivider label={dayDividerLabel(m.created_at)} /> : null}
                    <View style={{ flexDirection: 'row', justifyContent: isMe ? 'flex-end' : 'flex-start', alignItems: 'flex-end', gap: 8, marginBottom: lastInRun ? 12 : 4 }}>
                      {!isMe ? (
                        showDay || !prevM || prevM.sender_id !== m.sender_id
                          ? <MessagesAvatar uri={(m as any).sender_avatar_url || (activeKind !== 'group' ? activeConv.participant?.avatar_url : undefined)} name={(m as any).sender_name || displayNameOf(activeConv.participant, 'Member')} size={28} />
                          : <View style={{ width: 28 }} />
                      ) : null}
                      <View style={{ maxWidth: (narrowChat ? '76%' : '62%') as any, alignItems: isMe ? 'flex-end' : 'flex-start' }}>
                      <View style={[s.bubble, isMe ? s.bubbleMe : s.bubbleThem, lastInRun ? (isMe ? { borderBottomRightRadius: 6 } : { borderBottomLeftRadius: 6 }) : null]}>
                        {imagesOfMessage(m as any).length ? (
                          <ChatPhoto images={imagesOfMessage(m as any)} label={isMe ? 'Photo shared by you' : 'Photo shared by ' + displayNameOf(activeConv.participant, 'Member')} />
                        ) : (
                          <Text style={{ fontSize: 15, lineHeight: 21, color: isMe ? '#fff' : M3.ink, fontFamily: MSG_BODY }}>{m.content}</Text>
                        )}
                      </View>
                      {receiptShown ? <ReceiptLabel text={(isMessageRead(m) ? 'Seen · ' : 'Sent · ') + bubbleTime(m.created_at)} /> : lastInRun ? <Text style={{ fontSize: 14, color: M3.secondary, marginTop: 4, fontFamily: MSG_BODY }}>{bubbleTime(m.created_at)}</Text> : null}
                      </View>
                    </View>
                    </View>
                  );
                })}
                {typing.otherTyping ? <TypingRow name={displayNameOf(activeConv.participant, 'Someone')} avatarUrl={activeConv.participant?.avatar_url} /> : null}
                {leftThreads[activeConv.matchId] === 'inquiry' ? <SystemRow text={MC.MSG_LEFT_ROW} /> : null}
              </ScrollView>

              {leaveError ? <Text accessibilityLiveRegion="polite" style={{ color: M3.destructive, fontSize: 14, paddingHorizontal: 16, paddingVertical: 8 }}>{leaveError}</Text> : null}
              {activeConv.participant?.id && blockedIds[activeConv.participant.id] ? (
                <NoticeBar text={MC.MSG_BLOCKED_COMPOSER} testID="chat-blocked-notice" />
              ) : leftThreads[activeConv.matchId] === 'inquiry' ? (
                <NoticeBar text={MC.MSG_LEFT_COMPOSER} testID="chat-left-notice" />
              ) : (
              <View style={s.composer} testID="chat-composer">
                <TextInput
                  value={draft}
                  onChangeText={(t) => { setDraft(t); typing.notifyTyping(t.length > 0); }}
                  placeholder="Type a message"
                  accessibilityLabel="Message"
                  placeholderTextColor={M3.secondary}
                  style={s.input}
                  onSubmitEditing={send}
                  returnKeyType="send"
                  blurOnSubmit={false}
                  editable={!sending}
                />
                <Pressable
                  style={[s.send, (!draft.trim() || sending) && { backgroundColor: '#E6E8EC' }]}
                  onPress={send}
                  disabled={!draft.trim() || sending}
                  accessibilityRole="button"
                  accessibilityLabel="Send"
                  testID="chat-send"
                >
                  <Feather name="send" size={20} color={(!draft.trim() || sending) ? '#5F6368' : '#111111'} />
                </Pressable>
              </View>
              )}
            </>
          )}
        </View>
      </View>
      <ThreadMenu
        visible={menuOpen && !!activeConv}
        anchorTop={100}
        onClose={() => setMenuOpen(false)}
        items={(activeConv ? [
          { id: 'media', label: MC.MSG_MEDIA, icon: 'grid', onPress: () => { try { const g = (activeConv as any).groupId; nav.navigate('WebSharedMedia' as any, { id: g ? 'group-' + g : activeConv.matchId, matchId: activeConv.matchId, groupId: g || undefined }); } catch { /* no-op */ } } },
          ...(activeConv.participant?.id || (activeConv as any).groupId ? [{ id: 'report', label: MC.MSG_REPORT, icon: 'flag', destructive: true, onPress: () => setReportOpen(true) }] : []),
          ...(activeKind !== 'group' && activeConv.participant?.id ? [{ id: 'block', label: MC.MSG_BLOCK, icon: 'slash', destructive: true, onPress: () => setBlockOpen(true) }] : []),
          ...((activeConv as any).groupId && (activeConv as any).isInquiryThread && leaveCaps.leaveInquiry ? [{ id: 'leave', label: MC.MSG_LEAVE_INQUIRY, icon: 'log-out', onPress: () => setLeaveKind('inquiry') }] : []),
          ...(activeKind === 'group' && (activeConv as any).groupId && !(activeConv as any).isInquiryThread ? [{ id: 'leave', label: MC.MSG_LEAVE_GROUP, icon: 'log-out', onPress: () => setLeaveKind('group') }] : []),
          ...(activeKind !== 'group' && !(activeConv as any).groupId && leaveCaps.leaveConversation ? [{ id: 'leave', label: MC.MSG_LEAVE_CONVERSATION, icon: 'log-out', onPress: () => setLeaveKind('conversation') }] : []),
        ] : []) as ThreadMenuItem[]}
      />
      <ConfirmDialog
        visible={!!leaveKind && !!activeConv}
        title={leaveKind === 'inquiry' ? MC.MSG_LEAVE_INQUIRY_TITLE : leaveKind === 'group' ? 'Leave Group?' : MC.MSG_LEAVE_CONVERSATION}
        body={leaveKind === 'inquiry' ? MC.MSG_LEAVE_INQUIRY_BODY : leaveKind === 'group' ? 'Are you sure you want to leave this group?' : MC.msgLeaveConversationBody(displayNameOf(activeConv?.participant, ''))}
        confirmLabel={MC.MSG_LEAVE}
        busy={leaveBusy}
        onCancel={() => { if (!leaveBusy) setLeaveKind(null); }}
        onConfirm={async () => {
          if (!activeConv || !user?.id || !leaveKind) return;
          setLeaveBusy(true);
          setLeaveError(null);
          try {
            const g = (activeConv as any).groupId;
            if (leaveKind === 'inquiry' && g) await leaveInquiry(g);
            else if (leaveKind === 'group' && g) await leaveGroup(user.id, g);
            else if (leaveKind === 'conversation') await leaveConversation(activeConv.matchId);
            else return;
            const id = activeConv.matchId;
            setLeftThreads((c) => ({ ...c, [id]: leaveKind }));
            setConvs((c) => c.filter((x) => x.matchId !== id));
            setLeaveKind(null);
            setActive(null);
            setMobileThread(false);
          } catch {
            setLeaveError(MC.MSG_LEAVE_FAILED);
            setLeaveKind(null);
          } finally {
            setLeaveBusy(false);
          }
        }}
      />
      <ConfirmDialog
        visible={blockOpen && !!activeConv?.participant?.id}
        title={'Block ' + displayNameOf(activeConv?.participant, '') + '?'}
        body={displayNameOf(activeConv?.participant, '') + " will no longer be able to see your profile or contact you. You won't see them in your feed."}
        confirmLabel={MC.MSG_BLOCK}
        destructive
        onCancel={() => setBlockOpen(false)}
        onConfirm={async () => {
          const pid = activeConv?.participant?.id;
          setBlockOpen(false);
          if (!pid || !user?.id) return;
          try {
            try { await blockUser(user.id, pid); } catch (e: any) { if (!isAlreadyBlockedError(e)) throw e; }
            setBlockedIds((c) => ({ ...c, [pid]: true }));
          } catch (e: any) {
            setLeaveError(e?.message || "Couldn't block. Try again.");
          }
        }}
      />
      {activeKind === 'group' && (activeConv as any)?.groupId ? (
        <ReportBlockSheet
          visible={reportOpen}
          onClose={() => setReportOpen(false)}
          userName={displayNameOf(activeConv?.participant, '') || 'this group'}
          type="group"
          initialStep="report"
          onReport={async (reason, details) => { if (!user?.id) throw new Error('Sign in to report.'); await reportGroup(user.id, (activeConv as any).groupId, reason, details); }}
        />
      ) : user?.id && activeConv?.participant?.id ? (
        <ReportBlockSheet
          visible={reportOpen}
          onClose={() => setReportOpen(false)}
          userName={displayNameOf(activeConv.participant, '') || activeConv.participant.full_name || 'this person'}
          type="user"
          initialStep="report"
          onReport={async (reason, details) => { if (!user?.id || !activeConv.participant?.id) throw new Error('Sign in to report.'); await reportUser(user.id, activeConv.participant.id, reason, chatReportDetails(activeConv.matchId, details)); }}
        />
      ) : null}
    </AgentShell>
  );
}

const s = StyleSheet.create({
  layout: { flex: 1, flexDirection: 'row', height: '100vh' as any, backgroundColor: M3.canvas },
  list: { width: 360, borderRightWidth: 1, borderRightColor: M3.hairline, flexDirection: 'column', backgroundColor: '#FFFFFF' },
  listHeader: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: M3.hairline, gap: 10, backgroundColor: '#FFFFFF' },
  listTitle: { fontSize: 28, lineHeight: 34, fontWeight: '800', color: M3.ink, fontFamily: MSG_HEADING },
  search: { height: 48, paddingLeft: 44, paddingRight: 14, borderRadius: 999, borderWidth: 1, borderColor: M3.chipBorder, backgroundColor: '#FFFFFF', fontSize: 16, color: M3.ink, fontFamily: MSG_BODY, ...(({ outlineStyle: 'none' } as any)) },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filterChip: { minHeight: 44, paddingHorizontal: 16, justifyContent: 'center', alignItems: 'center', borderRadius: 999, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: M3.chipBorder },
  filterChipActive: { backgroundColor: M3.ink, borderColor: M3.ink },
  filterTxt: { fontSize: 15, fontWeight: '600', color: M3.ink, fontFamily: MSG_BODY },
  row: { minHeight: 84, flexDirection: 'row', gap: 12, paddingVertical: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: M3.hairline, alignItems: 'center', backgroundColor: '#FFFFFF' },
  rowActive: { backgroundColor: M3.canvas, borderLeftWidth: 3, borderLeftColor: M3.ink },
  rowName: { fontWeight: '700', color: M3.ink, fontSize: 16, flexShrink: 1, fontFamily: MSG_BODY },
  rowTime: { fontSize: 14, color: M3.secondary, marginLeft: 8, fontFamily: MSG_BODY },
  rowLast: { fontSize: 14, color: M3.secondary, flex: 1, fontFamily: MSG_BODY },
  chat: { flex: 1, flexDirection: 'column', minWidth: 0 },
  chatHeader: { minHeight: 64, paddingHorizontal: 8, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#FFFFFF' },
  bubble: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, maxWidth: '100%' as any },
  bubbleMe: { backgroundColor: M3.ink },
  bubbleThem: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: M3.hairlineStrong },
  composer: { paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: M3.hairline, flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: '#FFFFFF' },
  input: { flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 22, borderWidth: 1, borderColor: M3.hairlineStrong, backgroundColor: M3.canvas, fontSize: 16, color: M3.ink, fontFamily: MSG_BODY, ...(({ outlineStyle: 'none' } as any)) },
  send: { width: 44, height: 44, borderRadius: 999, backgroundColor: M3.coral, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, gap: 12 },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: M3.ink, fontFamily: MSG_HEADING },
});
