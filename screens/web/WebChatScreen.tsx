import React, { useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, TextInput, Pressable, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, Avatar, Badge, Button, WebPage } from './_shell';
import { loadThread, saveThread, formatNowTime, StoredMessage } from './_actions';

const CHAT_CONVERSATION_ID = 'web-chat-sarah-m';

type ChatItem = { id: string; from: 'me' | 'them'; text?: string; kind?: 'listing'; addr?: string; price?: string; meta?: string; when: string };

const SEED: ChatItem[] = [
  { id: '1', from: 'them', text: 'Hey! Loved your profile. Are you still looking for May 1?', when: '10:14 AM' },
  { id: '2', from: 'me', text: 'Yes! Looking in Brooklyn — 2BR ideally.', when: '10:16 AM' },
  { id: '3', from: 'them', text: 'Same! I have a place in Bed-Stuy I want to share.', when: '10:18 AM' },
  { id: '4', from: 'them', kind: 'listing', addr: '123 Macon St · Bed-Stuy', price: '$3,200/mo', meta: '2BR · 1BA · Garden', when: '10:18 AM' },
  { id: '5', from: 'me', text: 'Beautiful! When can we tour?', when: '10:21 AM' },
];

export default function WebChatScreen() {
  const navigation = useNavigation<any>();
  const [text, setText] = useState('');
  const [extra, setExtra] = useState<StoredMessage[]>(() => loadThread(CHAT_CONVERSATION_ID));
  const hydrated = useRef(false);

  useEffect(() => {
    if (!hydrated.current) {
      hydrated.current = true;
      return;
    }
    saveThread(CHAT_CONVERSATION_ID, extra);
  }, [extra]);

  const appendMessage = (m: StoredMessage) => {
    setExtra((prev) => [...prev, m]);
  };

  const send = () => {
    const t = text.trim();
    if (!t) return;
    appendMessage({ id: `m-${Date.now()}`, from: 'me', text: t, when: formatNowTime() });
    setText('');
  };

  const msgs: ChatItem[] = [...SEED, ...extra];

  return (
    <WebPage>
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={s.header}>
        <Avatar initials="SM" size={40} gradient={['#FF6B6B', '#FFA500']} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>Sarah M.</Text>
          <Text style={{ fontSize: 12, color: C.success }}>● Online now</Text>
        </View>
        <Button label="View profile" variant="outline" onPress={() => navigation.navigate('WebRenterProfileDetail')} />
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 24, maxWidth: 760, width: '100%', alignSelf: 'center', gap: 8 }}>
        {msgs.map((m: any) => (
          <View key={m.id} style={{ alignItems: m.from === 'me' ? 'flex-end' : 'flex-start' }}>
            {m.kind === 'listing' ? (
              <View style={s.listingCard}>
                <View style={s.listingImg}><Text style={{ fontSize: 32 }}>🏙️</Text></View>
                <View style={{ padding: 12 }}>
                  <Text style={{ fontSize: 15, fontWeight: '800', color: C.ink }}>{m.price}</Text>
                  <Text style={{ fontSize: 12, color: C.ink3 }}>{m.addr}</Text>
                  <Text style={{ fontSize: 11, color: C.ink3, marginTop: 2 }}>{m.meta}</Text>
                  <Button label="View listing" variant="outline" onPress={() => navigation.navigate('WebHostListingDetail')} style={{ marginTop: 8 }} />
                </View>
              </View>
            ) : (
              <View style={[s.bubble, m.from === 'me' ? s.bubbleMe : s.bubbleThem]}>
                <Text style={{ fontSize: 14, color: m.from === 'me' ? '#fff' : C.ink, lineHeight: 20 }}>{m.text}</Text>
              </View>
            )}
            <Text style={{ fontSize: 11, color: C.ink4, marginTop: 4 }}>{m.when}</Text>
          </View>
        ))}
      </ScrollView>

      <View style={s.composer}>
        <Pressable style={s.iconBtn} onPress={() => appendMessage({ id: `m-${Date.now()}`, from: 'me', text: '📎 Sent an attachment', when: formatNowTime() })}><Text style={{ fontSize: 18 }}>📎</Text></Pressable>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Type a message..."
          placeholderTextColor={C.ink4}
          style={s.input}
          onSubmitEditing={send}
          returnKeyType="send"
          blurOnSubmit={false}
        />
        <Pressable style={[s.sendBtn, !text.trim() && { opacity: 0.5 }]} onPress={send} disabled={!text.trim()}>
          <Text style={{ color: '#fff', fontSize: 14, fontWeight: '700' }}>Send</Text>
        </Pressable>
      </View>
    </View>
    </WebPage>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, backgroundColor: C.bg, borderBottomWidth: 1, borderBottomColor: C.lineLight },
  bubble: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, maxWidth: 480 },
  bubbleMe: { backgroundColor: C.primary, borderBottomRightRadius: 4 },
  bubbleThem: { backgroundColor: C.bg2, borderBottomLeftRadius: 4 },
  listingCard: { width: 280, backgroundColor: C.bg, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: C.lineLight },
  listingImg: { width: '100%', aspectRatio: 16 / 9, alignItems: 'center', justifyContent: 'center', ...(({ backgroundImage: 'linear-gradient(135deg, #FF6B6B, #FFA500)' } as any)) },
  composer: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderTopWidth: 1, borderTopColor: C.lineLight, backgroundColor: C.bg },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg2 },
  input: { flex: 1, height: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, fontSize: 14, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
  sendBtn: { paddingHorizontal: 18, height: 44, borderRadius: 22, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' },
});
