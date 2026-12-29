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
import { WebSafeChatBanner, WebChatReportButton, WebChatReportSheet } from '../../../components/WebChatSafety';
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
  const listReqRef = useRef(0);
  const msgReqRef = useRef(0);

  const loadList = useCallback(async () => {
    if (!user?.id) { setLoadingList(false); return; }
    const reqId = ++listReqRef.current;
    setListErr(null);
    setLoadingList(true);
    try {
      const data = (await getConversations(user.id)) as Conversation[];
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
            <Text style={s.listTitle}>Messages</Text>
            <View style={{ position: 'relative' as any }}>
              <Feather name="search" size={14} color={A.ink4} style={{ position: 'absolute' as any, left: 12, top: 13, zIndex: 1 }} />
              <TextInput
                placeholder="Search conversations"
                placeholderTextColor={A.ink4}
                value={search}
                onChangeText={setSearch}
                style={[s.search, { paddingLeft: 32 }]}
              />
            </View>
            <View style={s.filterRow}>
              {FILTERS.map(f => (
                <Pressable key={f.id} style={[s.filterChip, filter === f.id && s.filterChipActive]} onPress={() => setFilter(f.id)}>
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
              const isA = c.matchId === active;
              const k = kindOf(c);
              const name = displayNameOf(c.participant, '') || (k === 'group' ? 'Group chat' : 'Conversation');
              const unread = c.unreadCount || 0;
              return (
                <Pressable key={c.matchId} style={[s.row, isA && s.rowActive]} onPress={() => { setActive(c.matchId); setMobileThread(true); }}>
                  <MessagesAvatar uri={(c.participant as any)?.avatar_url} name={name} size={52} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 2 }}>
                      <Text style={s.rowName} numberOfLines={1}>{name}</Text>
                      <Text style={[s.rowTime, unread > 0 ? { color: A.primary, fontWeight: '700' } : null]}>{relTime(c.lastMessageAt)}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      {k === 'group' ? <Badge variant="info">Group</Badge> : k === 'host' ? <Badge variant="warning">Host</Badge> : <Badge variant="neutral">Renter</Badge>}
                      <Text style={[s.rowLast, unread > 0 ? { color: A.ink, fontWeight: '600' } : null]} numberOfLines={1}>
                        {c.lastMessage || 'No messages yet'}
                      </Text>
                    </View>
                  </View>
                  {unread > 0 ? (
                    <View style={s.unread}><Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{unread}</Text></View>
                  ) : null}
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
              <View style={s.chatHeader}>
                {narrowChat ? (
                  <Pressable onPress={() => setMobileThread(false)} accessibilityRole="button" accessibilityLabel="Back" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                    <Feather name="arrow-left" size={22} color="#111111" />
                  </Pressable>
                ) : null}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <MessagesAvatar uri={(activeConv.participant as any)?.avatar_url} name={displayNameOf(activeConv.participant, 'Chat')} size={36} />
                  <View>
                    <Text style={{ fontWeight: '700', color: '#111111', fontSize: 17 }}>
                      {displayNameOf(activeConv.participant, '') || (activeKind === 'group' ? 'Group chat' : 'Conversation')}
                    </Text>
                    <Text style={{ fontSize: 14, color: '#5F6368' }}>
                      {activeKind === 'group' ? 'Group chat'
                        : activeKind === 'host' ? `Host${activeConv.participant?.city ? ` · ${activeConv.participant.city}` : ''}`
                        : `Renter${activeConv.participant?.city ? ` · ${activeConv.participant.city}` : ''}`}
                    </Text>
                  </View>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <PiPill onPress={() => { try { nav.navigate('WebAIAssistant' as any, { conversationId: activeConv.matchId, participantId: activeConv.participant?.id, participantName: displayNameOf(activeConv.participant, '') || undefined }); } catch { /* no-op */ } }} />
                  {activeConv.participant?.id ? <WebChatReportButton onPress={() => setReportOpen(true)} /> : null}
                  {activeConv.participant?.id ? (
                    <Btn
                      label="View profile"
                      variant="outline"
                      size="sm"
                      feather="user"
                      onPress={() => { try { nav.navigate('WebRenterProfileDetail' as any, { userId: activeConv.participant?.id }); } catch { /* no-op */ } }}
                    />
                  ) : null}
                </View>
              </View>

              <WebSafeChatBanner conversationId={activeConv.matchId} />

              {msgErr ? (
                <View style={{ padding: 10, backgroundColor: 'rgba(239,68,68,0.08)', borderBottomWidth: 1, borderBottomColor: 'rgba(239,68,68,0.3)' }}>
                  <Text style={{ color: '#b91c1c', fontSize: 12, fontWeight: '600' }}>{msgErr}</Text>
                </View>
              ) : null}

              <ScrollView ref={scrollRef} style={{ flex: 1, backgroundColor: A.bg2 }} contentContainerStyle={{ padding: 24 }}>
                {loadingMsgs ? (
                  <View style={{ alignItems: 'center', padding: 40 }}><ActivityIndicator color={A.primary} /></View>
                ) : messages.length === 0 ? (
                  <Text style={{ textAlign: 'center', color: A.ink4, fontSize: 13, marginTop: 32 }}>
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
                    <View style={{ alignItems: isMe ? 'flex-end' : 'flex-start', marginBottom: 14 }}>
                      <View style={[s.bubble, isMe ? s.bubbleMe : s.bubbleThem]}>
                        <Text style={{ fontSize: 15, lineHeight: 21, color: isMe ? '#fff' : A.ink, lineHeight: 20 }}>{m.content}</Text>
                      </View>
                      {receiptShown ? <ReceiptLabel text={(isMessageRead(m) ? 'Seen · ' : 'Sent · ') + bubbleTime(m.created_at)} /> : lastInRun ? <Text style={{ fontSize: 14, color: '#5F6368', marginTop: 4 }}>{bubbleTime(m.created_at)}</Text> : null}
                    </View>
                    </View>
                  );
                })}
              </ScrollView>

              <View style={s.composer}>
                <TextInput
                  value={draft}
                  onChangeText={(t) => { setDraft(t); typing.notifyTyping(t.length > 0); }}
                  placeholder="Type a message"
                  placeholderTextColor={A.ink4}
                  style={s.input}
                  onSubmitEditing={send}
                  returnKeyType="send"
                  blurOnSubmit={false}
                  editable={!sending}
                />
                <Pressable
                  style={[s.send, (!draft.trim() || sending) && { opacity: 0.5 }]}
                  onPress={send}
                  disabled={!draft.trim() || sending}
                >
                  <Feather name="send" size={14} color="#fff" />
                  <Text style={{ color: '#fff', fontWeight: '700', fontSize: 14, marginLeft: 6 }}>{sending ? 'Sending…' : 'Send'}</Text>
                </Pressable>
              </View>
            </>
          )}
        </View>
      </View>
      <WebChatReportSheet
        visible={reportOpen}
        onClose={() => setReportOpen(false)}
        conversationId={activeConv?.matchId}
        participantId={activeConv?.participant?.id}
        name={activeConv?.participant?.full_name}
      />
    </AgentShell>
  );
}

const s = StyleSheet.create({
  layout: { flex: 1, flexDirection: 'row', height: '100vh' as any, backgroundColor: A.bg },
  list: { width: 340, borderRightWidth: 1, borderRightColor: A.line, flexDirection: 'column' },
  listHeader: { padding: 20, borderBottomWidth: 1, borderBottomColor: A.line, gap: 12 },
  listTitle: { fontSize: 22, fontWeight: '800', color: A.ink },
  search: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: A.line, backgroundColor: A.bg2, fontSize: 14, color: A.ink, ...(({ outlineStyle: 'none' } as any)) },
  filterRow: { flexDirection: 'row', gap: 6 },
  filterChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: A.bg2, borderWidth: 1, borderColor: A.line },
  filterChipActive: { backgroundColor: A.primary, borderColor: A.primary },
  filterTxt: { fontSize: 11, fontWeight: '700', color: A.ink2 },
  row: { flexDirection: 'row', gap: 12, padding: 14, borderBottomWidth: 1, borderBottomColor: A.lineLight, alignItems: 'center' },
  rowActive: { backgroundColor: A.primaryLight, borderLeftWidth: 3, borderLeftColor: A.primary },
  rowName: { fontWeight: '700', color: '#111111', fontSize: 16, flex: 1 },
  rowTime: { fontSize: 11, color: A.ink3, marginLeft: 8 },
  rowLast: { fontSize: 12, color: A.ink3, flex: 1 },
  unread: { minWidth: 22, height: 22, paddingHorizontal: 6, borderRadius: 999, backgroundColor: A.primary, alignItems: 'center', justifyContent: 'center' },

  chat: { flex: 1, flexDirection: 'column' },
  chatHeader: { padding: 16, paddingHorizontal: 24, borderBottomWidth: 1, borderBottomColor: A.line, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: A.bg },
  bubble: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, maxWidth: 480 },
  bubbleMe: { backgroundColor: '#111111', borderBottomRightRadius: 4 },
  bubbleThem: { backgroundColor: A.bg, borderBottomLeftRadius: 4, borderWidth: 1, borderColor: A.line },
  composer: { padding: 16, paddingHorizontal: 24, borderTopWidth: 1, borderTopColor: A.line, flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: A.bg },
  input: { flex: 1, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 999, borderWidth: 1, borderColor: A.line, backgroundColor: A.bg2, fontSize: 14, color: A.ink, ...(({ outlineStyle: 'none' } as any)) },
  send: { backgroundColor: A.primary, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 10, flexDirection: 'row', alignItems: 'center' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, gap: 12 },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: A.ink },
});
