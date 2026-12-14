import { chatRowTag } from '../../utils/chatRowTag';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RenterInvitesPanel } from '../../components/RenterInvitesPanel';
import { View, Text, Pressable, StyleSheet, ScrollView, TextInput, Platform, ActivityIndicator } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { C, R, Avatar, Badge, WebPage } from './_shell';
import { HostShell } from './host/_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import {
  getConversations,
  getHostConversations,
  getMessages,
  sendMessage,
  subscribeToMessages,
  markMessagesAsRead,
} from '../../services/messageService';
import { displayNameOf } from '../../utils/displayName';
import { ReportBlockSheet } from '../../components/ReportBlockSheet';
import { reportUser, blockUser } from '../../services/moderationService';
import { MESSAGE_MAX_LENGTH, charactersLeft, checkMessageText } from '../../utils/messageLimits';
import { chatReportDetails, isAlreadyBlockedError } from '../../utils/chatSafety';
import { WebSafeChatBanner } from '../../components/WebChatSafety';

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
  id: string;
  match_id: string;
  sender_id: string;
  content: string;
  created_at: string;
  read?: boolean;
  message_type?: string;
};

const GRADIENTS: Array<[string, string]> = [
  ['#4ECDC4', '#5B7FFF'],
  ['#FFA500', '#FF6B6B'],
  ['#A855F7', '#FF6B6B'],
  ['#3ECF8E', '#4ECDC4'],
  ['#5B7FFF', '#A855F7'],
  ['#FF6B6B', '#FFA500'],
];

function pickGradient(seed: string): [string, string] {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return GRADIENTS[h % GRADIENTS.length];
}

function initialsFor(name?: string | null): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() || '').join('') || '?';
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
function MessagesShell({ isHost, children }: { isHost: boolean; children: React.ReactNode }) {
  return isHost
    ? <HostShell activeKey="WebMessages" noPadding>{children}</HostShell>
    : <WebPage>{children}</WebPage>;
}

export default function WebMessagesScreen() {
  const { user } = useAuth();
  const nav = useNavigation<any>();
  const isHost = useMemo(() => {
    const r = (user as any)?.role;
    return r === 'host' || r === 'agent' || r === 'company';
  }, [user]);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [convLoading, setConvLoading] = useState(true);
  const [convError, setConvError] = useState<string | null>(null);
  const [activeMatchId, setActiveMatchId] = useState<string | null>(null);
  const tab = 'all' as 'all' | 'roommates' | 'hosts' | 'groups';
  const [search, setSearch] = useState('');

  const [messages, setMessages] = useState<DBMessage[]>([]);
  const [msgLoading, setMsgLoading] = useState(false);
  const [msgError, setMsgError] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const scrollRef = useRef<ScrollView | null>(null);
  const inputRef = useRef<TextInput | null>(null);
  const [safetyOpen, setSafetyOpen] = useState(false);

  const loadConversations = useCallback(async () => {
    if (!user?.id) {
      setConversations([]);
      setConvLoading(false);
      return;
    }
    setConvError(null);
    try {
      const fetcher = isHost ? getHostConversations(user.id) : getConversations(user.id);
      const raw = (await Promise.race([
        fetcher,
        new Promise((_, reject) => setTimeout(() => reject(new Error('Request timed out')), 10000)),
      ])) as any[];
      const rows: Conversation[] = isHost
        ? (raw || []).map((g: any) => ({
            matchId: g.id,
            matchType: 'inquiry',
            participant: g.participant
              ? { id: g.participant.id, full_name: displayNameOf(g.participant, ''), avatar_url: g.participant.avatar_url, city: null }
              : { id: undefined, full_name: g.name || 'Renter', avatar_url: g.avatar || null, city: g.listingAddress || null },
            lastMessage: g.lastMessage || '',
            lastMessageAt: g.timestamp || null,
            unreadCount: g.unread || 0,
          }))
        : (raw as Conversation[]);
      setConversations(rows);
      setActiveMatchId((curr) => {
        const stillExists = curr && rows.some((r) => r.matchId === curr);
        if (stillExists) return curr;
        return rows[0]?.matchId || null;
      });
    } catch (e: any) {
      setConvError(e?.message || 'Could not load conversations');
    } finally {
      setConvLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { loadConversations(); }, [loadConversations]));

  const route = useRoute<any>();
  const targetMatchId: string | undefined = route.params?.matchId;
  const targetGroupId: string | undefined = route.params?.groupId;
  const targetParticipantId: string | undefined = route.params?.participantId || route.params?.renterId || route.params?.hostId;
  useEffect(() => {
    if (!targetMatchId && !targetGroupId && !targetParticipantId) return;
    if (conversations.length === 0) return;
    if (targetMatchId) {
      const hit = conversations.find((c) => c.matchId === targetMatchId);
      if (hit) setActiveMatchId(hit.matchId);
      return;
    }
    if (targetGroupId) {
      const hit = conversations.find((c: any) => c.groupId === targetGroupId);
      if (hit) { setActiveMatchId(hit.matchId); return; }
    }
    if (targetParticipantId) {
      const hit = conversations.find((c: any) => c.participant?.id === targetParticipantId || c.hostId === targetParticipantId);
      if (hit) setActiveMatchId(hit.matchId);
    }
  }, [targetMatchId, targetGroupId, targetParticipantId, conversations]);

  const activeMatchRef = useRef<string | null>(null);
  useEffect(() => { activeMatchRef.current = activeMatchId; }, [activeMatchId]);

  useEffect(() => {
    if (!activeMatchId || !user?.id) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    setMsgError(null);
    setMsgLoading(true);
    setMessages([]);
    (async () => {
      try {
        const rows = await getMessages(activeMatchId, 100, 0);
        if (cancelled || activeMatchRef.current !== activeMatchId) return;
        setMessages(rows as DBMessage[]);
      } catch (e: any) {
        if (cancelled || activeMatchRef.current !== activeMatchId) return;
        setMsgError(e?.message || 'Could not load messages');
      } finally {
        if (!cancelled && activeMatchRef.current === activeMatchId) setMsgLoading(false);
      }
    })();

    markMessagesAsRead(user.id, activeMatchId).catch(() => { /* no-op */ });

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
      markMessagesAsRead(user.id, activeMatchId).catch(() => { /* no-op */ });
    });

    return () => {
      cancelled = true;
      try { (cleanup as any)?.(); } catch { /* no-op */ }
    };
  }, [activeMatchId, user?.id]);

  useEffect(() => {
    if (messages.length > 0 && scrollRef.current) {
      try { scrollRef.current.scrollToEnd({ animated: true }); } catch { /* no-op */ }
    }
  }, [messages.length]);

  const visibleConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((c) => {
      const name = displayNameOf(c.participant, '') || c.participant?.name || '';
      if (q && !name.toLowerCase().includes(q)) return false;
      if (tab === 'all') return true;
      if (tab === 'hosts') return !!(c.hostId || c.isInquiryThread || c.isSoloInquiry || c.listingTitle);
      if (tab === 'groups') return !!c.groupId;
      // 'roommates' = mutual / cold matches that aren't host inquiries or group threads
      return !c.hostId && !c.groupId && !c.isInquiryThread && !c.isSoloInquiry;
    });
  }, [conversations, search, tab]);

  const activeConv = useMemo(
    () => conversations.find((c) => c.matchId === activeMatchId) || null,
    [conversations, activeMatchId],
  );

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
  }, [draft, user?.id, activeMatchId, sending]);

  const otherUserId = activeConv?.participant?.id;
  const otherName = displayNameOf(activeConv?.participant, 'this person');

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

  return (
    <MessagesShell isHost={isHost}>
    <View style={s.layout}>
      <View style={s.list}>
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

        {/* CTO-63: one inbox (no filter tabs), same as the phone; each row has a tag. */}

        <RenterInvitesPanel compact />
        <ScrollView style={{ flex: 1 }}>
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
                {tab === 'hosts'
                  ? 'Reach out to a host from a listing to start a conversation.'
                  : tab === 'groups'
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
                <Pressable key={c.matchId} style={[s.row, isActive && s.rowActive]} onPress={() => setActiveMatchId(c.matchId)}>
                  <Avatar initials={initialsFor(name)} size={48} gradient={grad} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 2 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 }}>
                        <Text style={s.rowName} numberOfLines={1}>{name}</Text>
                        <Text style={{ fontSize: 12, fontWeight: '600', color: C.ink3, borderWidth: 1, borderColor: C.line, borderRadius: 6, paddingHorizontal: 6 }} testID="chat-row-tag">
                          {chatRowTag({ id: c.matchId, isInquiryThread: !!((c as any).hostId || (c as any).isInquiryThread || (c as any).isSoloInquiry || (c as any).listingTitle), isGroup: !!(c as any).groupId })}
                        </Text>
                      </View>
                      <Text style={[s.rowTime, c.unreadCount ? { color: C.primary, fontWeight: '700' } : null]}>
                        {formatRelativeTime(c.lastMessageAt)}
                      </Text>
                    </View>
                    <Text style={[s.rowLast, c.unreadCount ? { color: C.ink, fontWeight: '600' } : null]} numberOfLines={1}>
                      {c.lastMessage || 'Say hi to start the conversation'}
                    </Text>
                  </View>
                  {c.unreadCount ? (
                    <View style={s.unreadDot}><Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{c.unreadCount}</Text></View>
                  ) : null}
                </Pressable>
              );
            })
          )}
        </ScrollView>
      </View>

      <View style={s.chat}>
        {activeConv ? (
          <>
            <View style={s.chatHeader}>
              <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                <Avatar
                  initials={initialsFor(displayNameOf(activeConv.participant, ''))}
                  size={44}
                  gradient={pickGradient(activeConv.participant?.id || activeConv.matchId)}
                />
                <View>
                  <Text style={{ fontWeight: '700', color: C.ink, fontSize: 15 }}>
                    {displayNameOf(activeConv.participant, 'Unknown')}
                  </Text>
                  <Text style={{ fontSize: 13, color: C.ink3 }}>
                    {activeConv.participant?.city || activeConv.matchType || ''}
                  </Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                {typeof activeConv.compatibilityScore === 'number' ? (
                  <Badge variant="primary">{`${Math.round(activeConv.compatibilityScore)}% match`}</Badge>
                ) : null}
                {otherUserId ? (
                  <Pressable
                    onPress={() => setSafetyOpen(true)}
                    style={s.safetyBtn}
                    accessibilityRole="button"
                    accessibilityLabel={`Report or block ${otherName}`}
                    testID="chat-report-block"
                  >
                    <Text style={s.safetyBtnText}>Report or block</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>

            <WebSafeChatBanner conversationId={activeConv.matchId} />

            <ScrollView ref={scrollRef} style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 24 }}>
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
                  const isMe = m.sender_id === user.id;
                  return (
                    <Bubble
                      key={m.id}
                      side={isMe ? 'me' : 'them'}
                      avatar={!isMe ? (
                        <Avatar
                          initials={initialsFor(displayNameOf(activeConv.participant, ''))}
                          size={32}
                          gradient={pickGradient(activeConv.participant?.id || activeConv.matchId)}
                        />
                      ) : undefined}
                    >
                      {m.content}
                      <Text style={[s.bubbleTime, isMe ? { color: 'rgba(255,255,255,0.7)' } : null]}>
                        {formatBubbleTime(m.created_at)}
                      </Text>
                    </Bubble>
                  );
                })
              )}
            </ScrollView>

            <View style={s.composer}>
              <TextInput
                ref={inputRef}
                value={draft}
                onChangeText={setDraft}
                placeholder="Type a message..."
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
              >
                <Text style={{ color: '#fff', fontWeight: '700', fontSize: 14 }}>{sending ? 'Sending…' : 'Send'}</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
            <Text style={s.emptyTitle}>Select a conversation</Text>
            <Text style={s.emptySub}>Pick someone on the left to start chatting.</Text>
          </View>
        )}
      </View>
    </View>
    <ReportBlockSheet
      visible={safetyOpen && !!otherUserId}
      onClose={() => setSafetyOpen(false)}
      userName={otherName}
      type="user"
      onReport={onReport}
      onBlock={onBlock}
    />
    </MessagesShell>
  );
}

const Bubble = ({ side, children, avatar }: { side: 'me' | 'them'; children: React.ReactNode; avatar?: React.ReactNode }) => (
  <View style={{ flexDirection: 'row', justifyContent: side === 'me' ? 'flex-end' : 'flex-start', marginBottom: 16, gap: 12 }}>
    {side === 'them' && avatar ? avatar : null}
    <View style={{ maxWidth: '60%' as any }}>
      <View style={{
        backgroundColor: side === 'me' ? C.primary : C.bg,
        paddingHorizontal: 16, paddingVertical: 12,
        borderRadius: 18,
      }}>
        <Text style={{ color: side === 'me' ? '#fff' : C.ink, fontSize: 14, lineHeight: 20 }}>{children}</Text>
      </View>
    </View>
  </View>
);

const s = StyleSheet.create({
  layout: { flex: 1, flexDirection: 'row', height: '100vh' as any, backgroundColor: C.bg },
  list: { width: 360, borderRightWidth: 1, borderRightColor: C.line, flexDirection: 'column' },
  listHeader: { padding: 20, borderBottomWidth: 1, borderBottomColor: C.line },
  listTitle: { fontSize: 22, fontWeight: '800', color: C.ink, marginBottom: 14 },
  search: {
    paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: C.line,
    backgroundColor: C.bg2, fontSize: 14, color: C.ink,
    ...(({ outlineStyle: 'none' } as any)),
  },
  filterTabs: { flexDirection: 'row', gap: 4, padding: 12, borderBottomWidth: 1, borderBottomColor: C.line },
  filterTab: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  filterTabActive: { backgroundColor: C.primaryLight },
  filterTabText: { fontSize: 13, color: C.ink3, fontWeight: '600' },
  filterTabTextActive: { color: C.primaryDark, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 12, padding: 16, borderBottomWidth: 1, borderBottomColor: C.lineLight, alignItems: 'center' },
  rowActive: { backgroundColor: C.primaryLight, borderLeftWidth: 3, borderLeftColor: C.primary },
  rowName: { fontWeight: '700', color: C.ink, fontSize: 15 },
  rowTime: { fontSize: 12, color: C.ink3 },
  rowLast: { fontSize: 14, color: C.ink3 },
  unreadDot: {
    width: 22, height: 22, borderRadius: 999, backgroundColor: C.primary,
    alignItems: 'center', justifyContent: 'center',
  },

  emptyTitle: { fontSize: 16, fontWeight: '700', color: C.ink, marginBottom: 6 },
  emptySub: { fontSize: 13, color: C.ink3, lineHeight: 18 },
  retryBtn: { marginTop: 12, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 8, borderWidth: 1, borderColor: C.line, alignSelf: 'flex-start' },
  retryBtnText: { fontSize: 13, fontWeight: '700', color: C.ink },

  guest: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 },
  guestTitle: { fontSize: 22, fontWeight: '800', color: C.ink, marginBottom: 8 },
  guestSub: { fontSize: 14, color: C.ink3, marginBottom: 20, textAlign: 'center' },
  guestBtn: { backgroundColor: C.primary, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 10 },
  guestBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },

  chat: { flex: 1, flexDirection: 'column' },
  chatHeader: {
    padding: 16, paddingHorizontal: 24, borderBottomWidth: 1, borderBottomColor: C.line,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: C.bg,
  },
  matchInfo: { textAlign: 'center', color: C.ink4, fontSize: 13, marginBottom: 24 },
  bubbleTime: { fontSize: 11, color: C.ink4, marginTop: 4, display: 'block' as any },
  composer: {
    padding: 16, paddingHorizontal: 24, borderTopWidth: 1, borderTopColor: C.line,
    flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: C.bg,
  },
  composerInput: {
    flex: 1, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 999,
    borderWidth: 1, borderColor: C.line, backgroundColor: C.bg2,
    fontSize: 14, color: C.ink,
    ...(({ outlineStyle: 'none' } as any)),
  },
  sendBtn: { backgroundColor: C.primary, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10 },
  counter: { fontSize: 12, color: C.ink3, minWidth: 56, textAlign: 'right' },
  safetyBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: C.line, minHeight: 36, justifyContent: 'center' },
  safetyBtnText: { fontSize: 13, fontWeight: '600', color: C.ink2 },
});
