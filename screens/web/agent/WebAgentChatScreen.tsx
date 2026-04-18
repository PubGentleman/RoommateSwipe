import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, TextInput, Platform } from 'react-native';
import { A, R, AgentShell, Avatar, Badge, Btn, Small } from './_shell';

const CONVERSATIONS = [
  { id: '1', name: 'Crown Heights Crew', last: 'Sounds great, see you Sat!', time: '2m', unread: 2, kind: 'group', initials: 'CC', c: '#FF6B6B', online: true },
  { id: '2', name: 'David · Macon St Host', last: 'I can fit you in Saturday at 2pm.', time: '15m', kind: 'host', initials: 'DM', c: '#5B7FFF' },
  { id: '3', name: 'Park Slope Squad', last: 'Maya: love the third one!', time: '1h', kind: 'group', initials: 'PS', c: '#4ECDC4' },
  { id: '4', name: 'Alex K.', last: 'Thanks for the invite!', time: '3h', kind: 'renter', initials: 'AK', c: '#FFA500' },
  { id: '5', name: 'Williamsburg Creatives', last: 'Tara: morning everyone', time: '1d', kind: 'group', initials: 'WC', c: '#A855F7' },
];

const MSGS = [
  { id: '1', from: 'them', who: 'Sarah', text: 'Hey David, are we still on for the 2BR tour Saturday?', time: '10:14 AM' },
  { id: '2', from: 'me', text: 'Yes, confirmed for 2pm at 123 Macon St.', time: '10:16 AM' },
  { id: '3', from: 'them', who: 'Maya', text: 'Awesome — sending the address to the group now.', time: '10:18 AM' },
  { id: '4', from: 'me', kind: 'listing', price: '$1,850/mo', addr: '123 Macon St', meta: 'Crown Heights · 2BR · 1BA · Garden', em: '🏙️', g: ['#FF6B6B', '#FFA500'], time: '10:20 AM' },
  { id: '5', from: 'them', who: 'Errol', text: 'Looks 🔥 — ready to apply if it checks out.', time: '10:21 AM' },
];

export default function WebAgentChatScreen() {
  const [active, setActive] = useState(CONVERSATIONS[0].id);
  const [draft, setDraft] = useState('');
  const conv = CONVERSATIONS.find((c) => c.id === active)!;
  return (
    <AgentShell activeKey="WebAgentChat" scroll={false} noPadding bg={A.bg}>
      <View style={s.layout}>
        <View style={s.list}>
          <View style={s.listHeader}>
            <Text style={s.listTitle}>Messages</Text>
            <TextInput
              placeholder="🔍 Search conversations"
              placeholderTextColor={A.ink4}
              style={s.search}
            />
          </View>
          <ScrollView style={{ flex: 1 }}>
            {CONVERSATIONS.map((c) => {
              const isA = c.id === active;
              return (
                <Pressable key={c.id} style={[s.row, isA && s.rowActive]} onPress={() => setActive(c.id)}>
                  <View style={{ position: 'relative' as any }}>
                    <Avatar initials={c.initials} size={48} color={c.c} />
                    {c.online ? <View style={s.dot} /> : null}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 2 }}>
                      <Text style={s.rowName} numberOfLines={1}>{c.name}</Text>
                      <Text style={[s.rowTime, c.unread ? { color: A.primary, fontWeight: '700' } : null]}>{c.time}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      {c.kind === 'group' ? <Badge variant="info">Group</Badge> : c.kind === 'host' ? <Badge variant="warning">Host</Badge> : <Badge variant="neutral">Renter</Badge>}
                      <Text style={[s.rowLast, c.unread ? { color: A.ink, fontWeight: '600' } : null]} numberOfLines={1}>{c.last}</Text>
                    </View>
                  </View>
                  {c.unread ? (
                    <View style={s.unread}><Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{c.unread}</Text></View>
                  ) : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <View style={s.chat}>
          <View style={s.chatHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar initials={conv.initials} size={44} color={conv.c} />
              <View>
                <Text style={{ fontWeight: '700', color: A.ink, fontSize: 15 }}>{conv.name}</Text>
                <Text style={{ fontSize: 12, color: A.ink3 }}>3 members · Active group</Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn label="Schedule tour" variant="outline" size="sm" />
              <Btn label="View group" variant="outline" size="sm" />
            </View>
          </View>

          <ScrollView style={{ flex: 1, backgroundColor: A.bg2 }} contentContainerStyle={{ padding: 24, gap: 4 }}>
            <Text style={{ textAlign: 'center', color: A.ink4, fontSize: 12, marginBottom: 16 }}>Today</Text>
            {MSGS.map((m: any) => (
              <View key={m.id} style={{ alignItems: m.from === 'me' ? 'flex-end' : 'flex-start', marginBottom: 14 }}>
                {m.who && m.from === 'them' ? (
                  <Text style={{ fontSize: 11, color: A.ink3, marginBottom: 4, marginLeft: 8, fontWeight: '600' }}>{m.who}</Text>
                ) : null}
                {m.kind === 'listing' ? (
                  <View style={s.listingCard}>
                    <View style={[s.listingImg, Platform.OS === 'web' ? ({ backgroundImage: `linear-gradient(135deg, ${m.g[0]}, ${m.g[1]})` } as any) : { backgroundColor: m.g[0] }]}>
                      <Text style={{ fontSize: 36 }}>{m.em}</Text>
                    </View>
                    <View style={{ padding: 12 }}>
                      <Text style={{ fontWeight: '800', color: A.ink, fontSize: 15 }}>{m.price}</Text>
                      <Small>{m.addr}</Small>
                      <Small>{m.meta}</Small>
                      <Btn label="View listing" variant="outline" size="sm" full style={{ marginTop: 8 }} />
                    </View>
                  </View>
                ) : (
                  <View style={[s.bubble, m.from === 'me' ? s.bubbleMe : s.bubbleThem]}>
                    <Text style={{ fontSize: 14, color: m.from === 'me' ? '#fff' : A.ink, lineHeight: 20 }}>{m.text}</Text>
                  </View>
                )}
                <Text style={{ fontSize: 11, color: A.ink4, marginTop: 4 }}>{m.time}</Text>
              </View>
            ))}
          </ScrollView>

          <View style={s.composer}>
            <Pressable style={s.iconBtn}><Text style={{ fontSize: 16 }}>📎</Text></Pressable>
            <Pressable style={s.iconBtn}><Text style={{ fontSize: 16 }}>🏠</Text></Pressable>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="Type a message..."
              placeholderTextColor={A.ink4}
              style={s.input}
            />
            <Pressable style={s.send}><Text style={{ color: '#fff', fontWeight: '700', fontSize: 14 }}>Send</Text></Pressable>
          </View>
        </View>
      </View>
    </AgentShell>
  );
}

const s = StyleSheet.create({
  layout: { flex: 1, flexDirection: 'row', height: '100vh' as any, backgroundColor: A.bg },
  list: { width: 340, borderRightWidth: 1, borderRightColor: A.line },
  listHeader: { padding: 20, borderBottomWidth: 1, borderBottomColor: A.line },
  listTitle: { fontSize: 22, fontWeight: '800', color: A.ink, marginBottom: 14 },
  search: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: A.line, backgroundColor: A.bg2, fontSize: 14, color: A.ink, ...(({ outlineStyle: 'none' } as any)) },
  row: { flexDirection: 'row', gap: 12, padding: 14, borderBottomWidth: 1, borderBottomColor: A.lineLight, alignItems: 'center' },
  rowActive: { backgroundColor: A.primaryLight, borderLeftWidth: 3, borderLeftColor: A.primary },
  rowName: { fontWeight: '700', color: A.ink, fontSize: 14 },
  rowTime: { fontSize: 11, color: A.ink3 },
  rowLast: { fontSize: 12, color: A.ink3, flex: 1 },
  dot: { position: 'absolute' as any, bottom: 0, right: 0, width: 12, height: 12, borderRadius: 6, backgroundColor: A.success, borderWidth: 2, borderColor: '#fff' },
  unread: { width: 22, height: 22, borderRadius: 999, backgroundColor: A.primary, alignItems: 'center', justifyContent: 'center' },

  chat: { flex: 1, flexDirection: 'column' },
  chatHeader: { padding: 16, paddingHorizontal: 24, borderBottomWidth: 1, borderBottomColor: A.line, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: A.bg },
  bubble: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, maxWidth: 480 },
  bubbleMe: { backgroundColor: A.primary, borderBottomRightRadius: 4 },
  bubbleThem: { backgroundColor: A.bg, borderBottomLeftRadius: 4, borderWidth: 1, borderColor: A.line },
  listingCard: { width: 280, backgroundColor: A.bg, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: A.line },
  listingImg: { width: '100%', aspectRatio: 16 / 9, alignItems: 'center', justifyContent: 'center' },
  composer: { padding: 16, paddingHorizontal: 24, borderTopWidth: 1, borderTopColor: A.line, flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: A.bg },
  iconBtn: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: A.bg2, borderWidth: 1, borderColor: A.line },
  input: { flex: 1, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 999, borderWidth: 1, borderColor: A.line, backgroundColor: A.bg2, fontSize: 14, color: A.ink, ...(({ outlineStyle: 'none' } as any)) },
  send: { backgroundColor: A.primary, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 10 },
});
