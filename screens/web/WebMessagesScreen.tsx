import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, TextInput, Platform } from 'react-native';
import { C, R, Avatar, Badge, WebPage } from './_shell';

const CONVERSATIONS = [
  { id: '1', name: 'Sarah Roberts', last: "Yes, let's tour it on Saturday!", time: '2m', online: true, gradient: ['#4ECDC4', '#5B7FFF'], initials: 'SR', active: true },
  { id: '2', name: 'Maya Rodriguez', last: 'Sent you the apartment listing! 🏠', time: '15m', unread: 2, gradient: ['#FFA500', '#FF6B6B'], initials: 'MR' },
  { id: '3', name: 'Team Brooklyn 🏠', last: 'Maya: what about the Crown Heights one?', time: '1h', isGroup: true },
  { id: '4', name: 'David · Crown Heights Host', last: 'Great! When would you like to tour?', time: '3h', gradient: ['#334155', '#64748B'], initials: '🏠' },
  { id: '5', name: 'Lily Parker', last: 'Thanks for the info! Let me think...', time: 'Yesterday', gradient: ['#A855F7', '#FF6B6B'], initials: 'LP' },
  { id: '6', name: 'Jordan Taylor', last: 'Nice to meet you! Would love to chat.', time: 'Wed', gradient: ['#3ECF8E', '#4ECDC4'], initials: 'JT' },
];

export default function WebMessagesScreen() {
  const [active, setActive] = useState(CONVERSATIONS[0].id);
  const [tab, setTab] = useState<'all' | 'roommates' | 'hosts' | 'groups'>('all');
  const [draft, setDraft] = useState('');
  const activeConv = CONVERSATIONS.find((c) => c.id === active) || CONVERSATIONS[0];

  return (
    <WebPage>
    <View style={s.layout}>
      <View style={s.list}>
        <View style={s.listHeader}>
          <Text style={s.listTitle}>Messages</Text>
          <TextInput
            placeholder="🔍 Search conversations"
            placeholderTextColor={C.ink4}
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
          {CONVERSATIONS.map((c) => {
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
            <Pressable style={s.iconBtn}><Text style={{ fontSize: 16 }}>📞</Text></Pressable>
            <Pressable style={s.iconBtn}><Text style={{ fontSize: 16 }}>📹</Text></Pressable>
            <Pressable style={s.iconBtn}><Text style={{ fontSize: 16 }}>ℹ️</Text></Pressable>
          </View>
        </View>

        <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 24 }}>
          <Text style={s.matchInfo}>You matched 3 days ago · 98% compatibility</Text>

          <Bubble side="them" avatar={<Avatar initials="SR" size={32} gradient={['#4ECDC4', '#5B7FFF']} />}>
            Hey! Really excited we matched 😊
            <Text style={s.bubbleTime}>10:23 AM</Text>
          </Bubble>
          <Bubble side="them" avatar={<Avatar initials="SR" size={32} gradient={['#4ECDC4', '#5B7FFF']} />}>
            Are you still looking in Crown Heights? I saw a great 2BR listing I wanted to share.
          </Bubble>
          <Bubble side="me">
            Yes definitely! Send it over 🙌
            <Text style={[s.bubbleTime, { color: 'rgba(255,255,255,0.7)' }]}>10:25 AM · ✓✓</Text>
          </Bubble>

          <View style={{ flexDirection: 'row', gap: 12, marginBottom: 16 }}>
            <Avatar initials="SR" size={32} gradient={['#4ECDC4', '#5B7FFF']} />
            <View style={s.shareCard}>
              <View style={s.shareImg}><Text style={{ fontSize: 40 }}>🏙️</Text></View>
              <View style={{ padding: 12 }}>
                <Text style={{ fontWeight: '700', color: C.ink }}>$1,850/mo</Text>
                <Text style={{ fontSize: 13, color: C.ink3 }}>Crown Heights · 2BR · 1BA</Text>
                <View style={{ marginTop: 8 }}><Badge variant="success">✓ Verified</Badge></View>
              </View>
            </View>
          </View>

          <Bubble side="me">
            This looks amazing! Should we tour it together?
            <Text style={[s.bubbleTime, { color: 'rgba(255,255,255,0.7)' }]}>10:28 AM · ✓✓</Text>
          </Bubble>
          <Bubble side="them" avatar={<Avatar initials="SR" size={32} gradient={['#4ECDC4', '#5B7FFF']} />}>
            Yes, let's tour it on Saturday!
            <Text style={s.bubbleTime}>10:30 AM</Text>
          </Bubble>
        </ScrollView>

        <View style={s.composer}>
          <Pressable style={s.iconBtn}><Text style={{ fontSize: 16 }}>📎</Text></Pressable>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Type a message..."
            placeholderTextColor={C.ink4}
            style={s.composerInput}
          />
          <Pressable style={s.iconBtn}><Text style={{ fontSize: 16 }}>😀</Text></Pressable>
          <Pressable style={s.sendBtn}><Text style={{ color: '#fff', fontWeight: '700', fontSize: 14 }}>Send</Text></Pressable>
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
    ...(Platform.OS === 'web' ? ({ background: 'linear-gradient(135deg, #FF6B6B, #FFA500)' } as any) : {}),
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
