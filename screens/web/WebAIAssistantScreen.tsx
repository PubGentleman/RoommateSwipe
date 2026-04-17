import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, TextInput, Platform } from 'react-native';
import { C, R, Card, Avatar, Badge, Button, H2, H3, Sub, WebPage } from './_shell';

type Msg = { id: string; me: boolean; body: string; time: string; suggestions?: string[] };

const STARTER_MSGS: Msg[] = [
  { id: '1', me: false, time: 'Just now', body: "Hey Errol! I'm Pi, your AI matchmaker. I've reviewed your profile and your top 3 matches today. Want me to walk you through them?", suggestions: ['Walk me through them', 'Why this match?', 'Find me cheaper options'] },
];

const SUGGESTIONS = [
  { e: '🏠', l: 'Find me a 2BR in Crown Heights under $2k' },
  { e: '🤝', l: 'Who are my top matches this week?' },
  { e: '💸', l: 'Is this listing fairly priced?' },
  { e: '📍', l: 'Tell me about Bed-Stuy at night' },
  { e: '🧠', l: 'Why was Sarah a 98% match?' },
  { e: '✨', l: 'Plan my apartment search this month' },
];

export default function WebAIAssistantScreen() {
  const [msgs, setMsgs] = useState<Msg[]>(STARTER_MSGS);
  const [draft, setDraft] = useState('');

  const send = (text?: string) => {
    const body = (text ?? draft).trim();
    if (!body) return;
    const now = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const userMsg: Msg = { id: String(Date.now()), me: true, body, time: now };
    const reply: Msg = {
      id: String(Date.now() + 1),
      me: false,
      body: "Great question! Let me think about that for a moment. Based on your profile and the listings I've seen this week, I'd recommend focusing on Crown Heights and Bed-Stuy. Both fit your budget and have strong roommate matches in your network.",
      time: now,
      suggestions: ['Show me those listings', 'Add to my saved searches', 'What about Prospect?'],
    };
    setMsgs([...msgs, userMsg, reply]);
    setDraft('');
  };

  return (
    <WebPage>
    <View style={s.layout}>
      <View style={s.sideRail}>
        <ScrollView contentContainerStyle={{ padding: 20 }}>
          <View style={s.piHeader}>
            <View style={s.piAvatar}><Text style={{ fontSize: 28 }}>✨</Text></View>
            <View>
              <Text style={s.piName}>Pi</Text>
              <Text style={s.piSub}>Your AI matchmaker</Text>
            </View>
          </View>

          <View style={s.modeCard}>
            <Text style={s.kicker}>CURRENT MODE</Text>
            <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink, marginTop: 6 }}>Smart match assistant</Text>
            <Sub style={{ marginTop: 4 }}>Walking you through your matches and listings</Sub>
          </View>

          <Text style={s.sectionLabel}>SWITCH MODE</Text>
          {[
            { e: '🎯', l: 'Smart matches', active: true },
            { e: '💰', l: 'Price advisor' },
            { e: '📍', l: 'Neighborhood expert' },
            { e: '🏠', l: 'Listing critic' },
            { e: '🤝', l: 'Compatibility coach' },
          ].map((m) => (
            <Pressable key={m.l} style={[s.modeRow, m.active && { backgroundColor: C.primaryLight }]}>
              <Text style={{ fontSize: 18 }}>{m.e}</Text>
              <Text style={[{ fontSize: 14, color: C.ink2, fontWeight: '600' }, m.active && { color: C.primaryDark, fontWeight: '700' }]}>{m.l}</Text>
            </Pressable>
          ))}

          <Text style={s.sectionLabel}>RECENT CHATS</Text>
          {[
            { l: 'Crown Heights vs Bed-Stuy', t: '2 days ago' },
            { l: 'Is $2,400 fair for that 2BR?', t: '1 week ago' },
            { l: 'How to message a host', t: '2 weeks ago' },
          ].map((r) => (
            <Pressable key={r.l} style={s.recentRow}>
              <Text style={{ fontSize: 13, color: C.ink2, fontWeight: '600' }} numberOfLines={1}>{r.l}</Text>
              <Text style={{ fontSize: 11, color: C.ink4 }}>{r.t}</Text>
            </Pressable>
          ))}

          <View style={s.upgradeMini}>
            <Text style={{ fontWeight: '800', color: C.primaryDark, fontSize: 13, marginBottom: 4 }}>⚡ 2 of 5 free questions left</Text>
            <Sub style={{ fontSize: 12, marginBottom: 10 }}>Upgrade to Premium for unlimited Pi access</Sub>
            <Button label="Upgrade" size="sm" full />
          </View>
        </ScrollView>
      </View>

      <View style={s.chat}>
        <View style={s.chatHeader}>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <View style={s.piHeaderDot} />
            <View>
              <Text style={{ fontWeight: '800', color: C.ink, fontSize: 15 }}>Pi · Smart match assistant</Text>
              <Text style={{ fontSize: 12, color: C.success, fontWeight: '600' }}>● Online · Average reply: instant</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable style={s.iconBtn}><Text>🔄</Text></Pressable>
            <Pressable style={s.iconBtn}><Text>⋯</Text></Pressable>
          </View>
        </View>

        <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 24, gap: 16 }}>
          <View style={s.dayDivider}><Text style={{ fontSize: 12, color: C.ink4, fontWeight: '600' }}>Today</Text></View>

          {msgs.map((m) => (
            <View key={m.id} style={{ flexDirection: 'row', justifyContent: m.me ? 'flex-end' : 'flex-start', gap: 10, alignItems: 'flex-start' }}>
              {!m.me ? <View style={s.bubbleAvatar}><Text style={{ fontSize: 16 }}>✨</Text></View> : null}
              <View style={{ maxWidth: '70%' as any, alignItems: m.me ? 'flex-end' : 'flex-start' }}>
                <View style={[s.bubble, m.me ? s.bubbleMe : s.bubbleThem]}>
                  <Text style={{ color: m.me ? '#fff' : C.ink, fontSize: 14, lineHeight: 21 }}>{m.body}</Text>
                </View>
                <Text style={s.bubbleTime}>{m.time}</Text>
                {m.suggestions ? (
                  <View style={s.suggRow}>
                    {m.suggestions.map((sug) => (
                      <Pressable key={sug} onPress={() => send(sug)} style={s.suggChip}>
                        <Text style={{ fontSize: 13, color: C.primaryDark, fontWeight: '600' }}>{sug}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </View>
            </View>
          ))}

          {msgs.length === 1 ? (
            <View style={{ marginTop: 24 }}>
              <Text style={s.starterLabel}>Or try one of these</Text>
              <View style={s.starterGrid}>
                {SUGGESTIONS.map((sg) => (
                  <Pressable key={sg.l} onPress={() => send(sg.l)} style={s.starterCard}>
                    <Text style={{ fontSize: 22, marginBottom: 8 }}>{sg.e}</Text>
                    <Text style={{ fontSize: 13, color: C.ink2, fontWeight: '600', lineHeight: 18 }}>{sg.l}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}
        </ScrollView>

        <View style={s.composer}>
          <Pressable style={s.iconBtn}><Text>📎</Text></Pressable>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={() => send()}
            placeholder="Ask Pi anything about your search..."
            placeholderTextColor={C.ink4}
            style={s.composerInput}
          />
          <Pressable onPress={() => send()} style={s.sendBtn}>
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 14 }}>Send →</Text>
          </Pressable>
        </View>
      </View>
    </View>
    </WebPage>
  );
}

const s = StyleSheet.create({
  layout: { flex: 1, flexDirection: 'row', height: '100vh' as any, backgroundColor: C.bg },
  sideRail: { width: 280, borderRightWidth: 1, borderRightColor: C.line, backgroundColor: C.bg },
  piHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  piAvatar: { width: 48, height: 48, borderRadius: 12, backgroundColor: C.primaryLight, alignItems: 'center', justifyContent: 'center' },
  piName: { fontSize: 18, fontWeight: '800', color: C.ink },
  piSub: { fontSize: 12, color: C.ink3 },
  modeCard: { padding: 14, backgroundColor: C.bg2, borderRadius: R.md, borderWidth: 1, borderColor: C.line, marginBottom: 18 },
  kicker: { fontSize: 11, color: C.ink3, fontWeight: '700', letterSpacing: 0.6 },
  sectionLabel: { fontSize: 11, color: C.ink3, fontWeight: '700', letterSpacing: 0.8, marginTop: 18, marginBottom: 8 },
  modeRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10 },
  recentRow: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  upgradeMini: { padding: 14, backgroundColor: C.primaryLight, borderRadius: R.md, marginTop: 24, borderWidth: 1, borderColor: C.primary },
  chat: { flex: 1, flexDirection: 'column' },
  chatHeader: { padding: 16, paddingHorizontal: 24, borderBottomWidth: 1, borderBottomColor: C.line, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: C.bg },
  piHeaderDot: { width: 36, height: 36, borderRadius: 10, backgroundColor: C.primaryLight, alignItems: 'center', justifyContent: 'center' },
  iconBtn: { width: 36, height: 36, borderRadius: 10, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg },
  dayDivider: { alignItems: 'center', paddingVertical: 4 },
  bubbleAvatar: { width: 32, height: 32, borderRadius: 10, backgroundColor: C.primaryLight, alignItems: 'center', justifyContent: 'center' },
  bubble: { paddingHorizontal: 16, paddingVertical: 12, borderRadius: 18 },
  bubbleMe: { backgroundColor: C.primary, borderBottomRightRadius: 4 },
  bubbleThem: { backgroundColor: C.bg, borderWidth: 1, borderColor: C.line, borderBottomLeftRadius: 4 },
  bubbleTime: { fontSize: 11, color: C.ink4, marginTop: 4 },
  suggRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  suggChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: C.primaryLight, borderWidth: 1, borderColor: C.primary },
  starterLabel: { fontSize: 12, color: C.ink3, fontWeight: '700', letterSpacing: 0.8, marginBottom: 12, textAlign: 'center' as any },
  starterGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center' },
  starterCard: { width: 'calc(33.333% - 8px)' as any, padding: 16, borderRadius: R.md, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line },
  composer: { padding: 16, paddingHorizontal: 24, borderTopWidth: 1, borderTopColor: C.line, flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: C.bg },
  composerInput: { flex: 1, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg2, fontSize: 14, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
  sendBtn: { backgroundColor: C.primary, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10 },
});
