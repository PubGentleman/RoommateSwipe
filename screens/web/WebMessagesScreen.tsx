import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, TextInput, Platform } from 'react-native';
import { C, R, Avatar, Badge, WebPage } from './_shell';
import { notify, loadThread, saveThread, formatNowTime, StoredMessage } from './_actions';

const CONVERSATIONS = [
  { id: '1', name: 'Sarah Roberts', last: "Yes, let's tour it on Saturday!", time: '2m', online: true, gradient: ['#4ECDC4', '#5B7FFF'], initials: 'SR', active: true },
  { id: '2', name: 'Maya Rodriguez', last: 'Sent you the apartment listing! 🏠', time: '15m', unread: 2, gradient: ['#FFA500', '#FF6B6B'], initials: 'MR' },
  { id: '3', name: 'Team Brooklyn 🏠', last: 'Maya: what about the Crown Heights one?', time: '1h', isGroup: true },
  { id: '4', name: 'David · Crown Heights Host', last: 'Great! When would you like to tour?', time: '3h', gradient: ['#334155', '#64748B'], initials: '🏠' },
  { id: '5', name: 'Lily Parker', last: 'Thanks for the info! Let me think...', time: 'Yesterday', gradient: ['#A855F7', '#FF6B6B'], initials: 'LP' },
  { id: '6', name: 'Jordan Taylor', last: 'Nice to meet you! Would love to chat.', time: 'Wed', gradient: ['#3ECF8E', '#4ECDC4'], initials: 'JT' },
];

type ChatMsg = StoredMessage;

const SEED_THREADS: Record<string, ChatMsg[]> = {
  '1': [
    { id: 'a', from: 'them', text: 'Hey! Really excited we matched 😊', when: '10:23 AM' },
    { id: 'b', from: 'them', text: 'Are you still looking in Crown Heights? I saw a great 2BR listing I wanted to share.', when: '10:24 AM' },
    { id: 'c', from: 'me', text: 'Yes definitely! Send it over 🙌', when: '10:25 AM' },
    { id: 'd', from: 'me', text: 'This looks amazing! Should we tour it together?', when: '10:28 AM' },
    { id: 'e', from: 'them', text: "Yes, let's tour it on Saturday!", when: '10:30 AM' },
  ],
};

const threadKey = (conversationId: string) => `web-messages-${conversationId}`;

const buildInitialThreads = (): Record<string, ChatMsg[]> => {
  const out: Record<string, ChatMsg[]> = {};
  for (const c of CONVERSATIONS) {
    const seed = SEED_THREADS[c.id] || [];
    const stored = loadThread(threadKey(c.id));
    out[c.id] = [...seed, ...stored];
  }
  return out;
};

const stripSeed = (conversationId: string, full: ChatMsg[]): ChatMsg[] => {
  const seedLen = (SEED_THREADS[conversationId] || []).length;
  return full.slice(seedLen);
};

export default function WebMessagesScreen() {
  const [active, setActive] = useState(CONVERSATIONS[0].id);
  const [tab, setTab] = useState<'all' | 'roommates' | 'hosts' | 'groups'>('all');
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [threads, setThreads] = useState<Record<string, ChatMsg[]>>(() => buildInitialThreads());
  const hydrated = useRef(false);

  useEffect(() => {
    if (!hydrated.current) {
      hydrated.current = true;
      return;
    }
    for (const id of Object.keys(threads)) {
      saveThread(threadKey(id), stripSeed(id, threads[id]));
    }
  }, [threads]);

  const activeConv = CONVERSATIONS.find((c) => c.id === active) || CONVERSATIONS[0];

  const visibleConversations = CONVERSATIONS.filter((c) => {
    if (search.trim() && !c.name.toLowerCase().includes(search.trim().toLowerCase())) return false;
    if (tab === 'all') return true;
    if (tab === 'groups') return !!c.isGroup;
    if (tab === 'hosts') return /host/i.test(c.name);
    if (tab === 'roommates') return !c.isGroup && !/host/i.test(c.name);
    return true;
  });

  const messages = threads[active] || [];

  const send = () => {
    const text = draft.trim();
    if (!text) return;
    const msg: ChatMsg = { id: `${Date.now()}`, from: 'me', text, when: formatNowTime() };
    setThreads((prev) => ({ ...prev, [active]: [...(prev[active] || []), msg] }));
    setDraft('');
  };

  return (
    <WebPage>
    <View style={s.layout}>
      <View style={s.list}>
        <View style={s.listHeader}>
          <Text style={s.listTitle}>Messages</Text>
          <TextInput
            placeholder="🔍 Search conversations"
            placeholderTextColor={C.ink4}
            value={search}
            onChangeText={setSearch}
            style={s.search}
          />
        </View>

        <View style={s.filterTabs}>
          {(['all', 'roommates', 'hosts', 'groups'] as const).map((t) => (
            <Pressable key={t} style={[s.filterTab, tab === t && s.filterTabActive]} onPress={() => setTab(t)}>
              <Text style={[s.filterTabText, tab === t && s.filterTabTextActive]}>
                {t === 'all' ? 'All' : t === 'roommates' ? 'Roommates' : t === 'hosts' ? 'Hosts' : 'Groups'}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={s.newMatches}>
          <Text style={s.newMatchesLabel}>New matches</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingRight: 8 }}>
            {[
              { i: 'JT', n: 'Jordan', g: ['#3ECF8E', '#4ECDC4'] },
              { i: 'LP', n: 'Lily', g: ['#A855F7', '#FF6B6B'] },
              { i: 'MR', n: 'Maya', g: ['#FFA500', '#FF6B6B'] },
              { i: 'AK', n: 'Alex', g: ['#5B7FFF', '#A855F7'] },
              { i: 'TC', n: 'Tara', g: ['#4ECDC4', '#5B7FFF'] },
            ].map((m) => (
              <View key={m.i} style={{ alignItems: 'center', width: 56 }}>
                <View style={{ padding: 2, borderRadius: 999, borderWidth: 2, borderColor: C.primary }}>
                  <Avatar initials={m.i} size={44} gradient={m.g as [string, string]} />
                </View>
                <Text style={{ fontSize: 12, color: C.ink2, fontWeight: '600', marginTop: 4 }} numberOfLines={1}>{m.n}</Text>
              </View>
            ))}
          </ScrollView>
        </View>

        <ScrollView style={{ flex: 1 }}>
          {visibleConversations.map((c) => {
            const isActive = c.id === active;
            return (
              <Pressable key={c.id} style={[s.row, isActive && s.rowActive]} onPress={() => setActive(c.id)}>
                {c.isGroup ? (
                  <View style={{ width: 48, height: 48, position: 'relative' as any }}>
                    <Avatar initials="E" size={32} gradient={['#FF6B6B', '#FFA500']} style={{ position: 'absolute' as any, top: 0, left: 0, borderWidth: 2, borderColor: '#fff' }} />
                    <Avatar initials="S" size={32} gradient={['#4ECDC4', '#5B7FFF']} style={{ position: 'absolute' as any, bottom: 0, right: 0, borderWidth: 2, borderColor: '#fff' }} />
                  </View>
                ) : (
                  <View style={{ position: 'relative' as any }}>
                    <Avatar initials={c.initials || '?'} size={48} gradient={c.gradient as [string, string]} />
                    {c.online ? <View style={s.onlineDot} /> : null}
                  </View>
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 2 }}>
                    <Text style={s.rowName} numberOfLines={1}>{c.name}</Text>
                    <Text style={[s.rowTime, c.unread ? { color: C.primary, fontWeight: '700' } : null]}>{c.time}</Text>
                  </View>
                  <Text style={[s.rowLast, c.unread ? { color: C.ink, fontWeight: '600' } : null]} numberOfLines={1}>{c.last}</Text>
                </View>
                {c.unread ? (
                  <View style={s.unreadDot}><Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{c.unread}</Text></View>
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <View style={s.chat}>
        <View style={s.chatHeader}>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <View style={{ position: 'relative' as any }}>
              <Avatar initials={activeConv.initials || '?'} size={44} gradient={activeConv.gradient as [string, string]} />
              {activeConv.online ? <View style={[s.onlineDot, { width: 12, height: 12, borderRadius: 6 }]} /> : null}
            </View>
            <View>
              <Text style={{ fontWeight: '700', color: C.ink, fontSize: 15 }}>{activeConv.name}</Text>
              <Text style={{ fontSize: 13, color: activeConv.online ? C.success : C.ink3 }}>{activeConv.online ? 'Online now' : 'Offline'}</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable style={s.iconBtn} onPress={() => notify(`Calling ${activeConv.name}…`)}><Text style={{ fontSize: 16 }}>📞</Text></Pressable>
            <Pressable style={s.iconBtn} onPress={() => notify(`Starting video call with ${activeConv.name}…`)}><Text style={{ fontSize: 16 }}>📹</Text></Pressable>
            <Pressable style={s.iconBtn} onPress={() => notify(`Conversation with ${activeConv.name} · ${activeConv.online ? 'Online' : 'Offline'}`)}><Text style={{ fontSize: 16 }}>ℹ️</Text></Pressable>
          </View>
        </View>

        <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 24 }}>
          <Text style={s.matchInfo}>You matched 3 days ago · 98% compatibility</Text>

          {messages.length === 0 ? (
            <Text style={[s.matchInfo, { marginTop: 24 }]}>Say hi to start the conversation.</Text>
          ) : (
            messages.map((m) => (
              <Bubble
                key={m.id}
                side={m.from}
                avatar={m.from === 'them' ? <Avatar initials={activeConv.initials || '?'} size={32} gradient={activeConv.gradient as [string, string]} /> : undefined}
              >
                {m.text}
                <Text style={[s.bubbleTime, m.from === 'me' ? { color: 'rgba(255,255,255,0.7)' } : null]}>
                  {m.when}{m.from === 'me' ? ' · ✓✓' : ''}
                </Text>
              </Bubble>
            ))
          )}
        </ScrollView>

        <View style={s.composer}>
          <Pressable style={s.iconBtn} onPress={() => notify('Attachments coming soon')}><Text style={{ fontSize: 16 }}>📎</Text></Pressable>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Type a message..."
            placeholderTextColor={C.ink4}
            style={s.composerInput}
            onSubmitEditing={send}
            returnKeyType="send"
            blurOnSubmit={false}
          />
          <Pressable style={s.iconBtn} onPress={() => setDraft((d) => d + ' 😀')}><Text style={{ fontSize: 16 }}>😀</Text></Pressable>
          <Pressable style={[s.sendBtn, !draft.trim() && { opacity: 0.5 }]} onPress={send} disabled={!draft.trim()}>
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 14 }}>Send</Text>
          </Pressable>
        </View>
      </View>
    </View>
    </WebPage>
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
  newMatches: { paddingVertical: 14, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: C.line },
  newMatchesLabel: { fontSize: 11, color: C.ink3, fontWeight: '700', letterSpacing: 0.6, marginBottom: 10 },
  filterTab: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  filterTabActive: { backgroundColor: C.primaryLight },
  filterTabText: { fontSize: 13, color: C.ink3, fontWeight: '600' },
  filterTabTextActive: { color: C.primaryDark, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 12, padding: 16, borderBottomWidth: 1, borderBottomColor: C.lineLight, alignItems: 'center' },
  rowActive: { backgroundColor: C.primaryLight, borderLeftWidth: 3, borderLeftColor: C.primary },
  rowName: { fontWeight: '700', color: C.ink, fontSize: 15 },
  rowTime: { fontSize: 12, color: C.ink3 },
  rowLast: { fontSize: 14, color: C.ink3 },
  onlineDot: {
    position: 'absolute' as any, bottom: 0, right: 0, width: 12, height: 12, borderRadius: 6,
    backgroundColor: C.success, borderWidth: 2, borderColor: '#fff',
  },
  unreadDot: {
    width: 22, height: 22, borderRadius: 999, backgroundColor: C.primary,
    alignItems: 'center', justifyContent: 'center',
  },

  chat: { flex: 1, flexDirection: 'column' },
  chatHeader: {
    padding: 16, paddingHorizontal: 24, borderBottomWidth: 1, borderBottomColor: C.line,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: C.bg,
  },
  iconBtn: { width: 36, height: 36, borderRadius: 10, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  matchInfo: { textAlign: 'center', color: C.ink4, fontSize: 13, marginBottom: 24 },
  bubbleTime: { fontSize: 11, color: C.ink4, marginTop: 4, display: 'block' as any },
  shareCard: { backgroundColor: C.bg, borderRadius: 16, overflow: 'hidden', width: 280, borderWidth: 1, borderColor: C.line },
  shareImg: {
    height: 140, alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#FF6B6B',
    ...(Platform.OS === 'web' ? ({ backgroundImage: 'linear-gradient(135deg, #FF6B6B, #FFA500)' } as any) : {}),
  },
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
});
