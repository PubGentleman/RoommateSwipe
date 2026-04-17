import React from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { C, Avatar, Badge, H2, Sub, WebPage } from './_shell';

const NEW = [
  { id: '1', initials: 'SM', name: 'Sarah', grad: ['#FF6B6B', '#FFA500'] as [string, string] },
  { id: '2', initials: 'MR', name: 'Maya', grad: ['#4ECDC4', '#5B7FFF'] as [string, string] },
  { id: '3', initials: 'EL', name: 'Ella', grad: ['#A855F7', '#FF6B6B'] as [string, string] },
  { id: '4', initials: 'JK', name: 'Jess', grad: ['#3ECF8E', '#4ECDC4'] as [string, string] },
];

const CONVOS = [
  { id: '1', name: 'Sarah M.', last: 'Brunch sounds amazing 🥞', when: '2m', unread: 2, online: true, grad: ['#FF6B6B', '#FFA500'] as [string, string] },
  { id: '2', name: 'Maya R.', last: 'I saw the listing — looks great', when: '1h', unread: 0, online: true, grad: ['#4ECDC4', '#5B7FFF'] as [string, string] },
  { id: '3', name: 'Ella L.', last: 'Tour Friday 6pm?', when: '3h', unread: 1, online: false, grad: ['#A855F7', '#FF6B6B'] as [string, string] },
  { id: '4', name: 'Jess K.', last: 'Yes I have a cat 🐱', when: 'Yest', unread: 0, online: false, grad: ['#3ECF8E', '#4ECDC4'] as [string, string] },
];

export default function WebMatchesListScreen() {
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 880, width: '100%', alignSelf: 'center' }}>
      <H2>Matches</H2>
      <Sub>{NEW.length} new matches · {CONVOS.length} active conversations</Sub>

      <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink3, letterSpacing: 1, marginTop: 24, marginBottom: 12 }}>NEW MATCHES</Text>
      <View style={{ flexDirection: 'row', gap: 14 }}>
        {NEW.map((m) => (
          <Pressable key={m.id} style={{ alignItems: 'center', width: 70 }}>
            <Avatar initials={m.initials} size={64} gradient={m.grad} />
            <Text style={{ fontSize: 12, fontWeight: '600', color: C.ink, marginTop: 6 }}>{m.name}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink3, letterSpacing: 1, marginTop: 24, marginBottom: 12 }}>CONVERSATIONS</Text>
      <View style={{ gap: 4 }}>
        {CONVOS.map((c) => (
          <Pressable key={c.id} style={s.row}>
            <View style={{ position: 'relative' }}>
              <Avatar initials={c.name.split(' ').map((w) => w[0]).join('')} size={48} gradient={c.grad} />
              {c.online ? <View style={s.dot} /> : null}
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>{c.name}</Text>
                <Text style={{ fontSize: 12, color: C.ink3 }}>{c.when}</Text>
              </View>
              <Text style={{ fontSize: 13, color: c.unread ? C.ink : C.ink3, marginTop: 2 }} numberOfLines={1}>{c.last}</Text>
            </View>
            {c.unread ? <Badge variant="primary">{c.unread}</Badge> : null}
          </Pressable>
        ))}
      </View>
    </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 12, backgroundColor: C.bg, borderWidth: 1, borderColor: C.lineLight },
  dot: { position: 'absolute', bottom: 2, right: 2, width: 12, height: 12, borderRadius: 6, backgroundColor: C.success, borderWidth: 2, borderColor: '#fff' },
});
