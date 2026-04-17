import React, { useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Switch } from 'react-native';
import { C, Card, H2, H3, Sub, WebPage } from './_shell';

const SECTIONS: { title: string; items: { key: string; label: string; desc?: string }[] }[] = [
  { title: 'Matching', items: [
    { key: 'newMatch', label: 'New matches' },
    { key: 'newLike', label: 'Someone liked you', desc: 'Premium feature' },
    { key: 'aiSuggestion', label: 'AI match suggestions' },
  ] },
  { title: 'Messages', items: [
    { key: 'newMsg', label: 'New messages' },
    { key: 'msgReact', label: 'Message reactions' },
    { key: 'typing', label: 'Typing indicators' },
  ] },
  { title: 'Listings', items: [
    { key: 'newListing', label: 'New listings matching saved searches' },
    { key: 'priceDrop', label: 'Price drops on saved listings' },
    { key: 'tour', label: 'Tour reminders' },
  ] },
  { title: 'Groups', items: [
    { key: 'groupInvite', label: 'Group invites' },
    { key: 'groupChat', label: 'Group chat' },
    { key: 'groupVote', label: 'Apartment votes' },
  ] },
];

export default function WebNotificationPreferencesScreen() {
  const [vals, setVals] = useState<Record<string, { push: boolean; email: boolean }>>({});
  const get = (k: string) => vals[k] ?? { push: true, email: false };
  const set = (k: string, kind: 'push' | 'email', v: boolean) => setVals((p) => ({ ...p, [k]: { ...get(k), [kind]: v } }));

  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
      <H2>Notifications</H2>
      <Sub>Choose what you want to hear about</Sub>

      <View style={{ marginTop: 20, gap: 16 }}>
        {SECTIONS.map((sec) => (
          <Card key={sec.title}>
            <H3>{sec.title}</H3>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 40, marginTop: 8 }}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: C.ink3, letterSpacing: 1 }}>PUSH</Text>
              <Text style={{ fontSize: 11, fontWeight: '700', color: C.ink3, letterSpacing: 1 }}>EMAIL</Text>
            </View>
            {sec.items.map((it) => {
              const v = get(it.key);
              return (
                <View key={it.key} style={s.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, color: C.ink }}>{it.label}</Text>
                    {it.desc ? <Text style={{ fontSize: 11, color: C.ink3 }}>{it.desc}</Text> : null}
                  </View>
                  <Switch value={v.push} onValueChange={(b) => set(it.key, 'push', b)} />
                  <Switch value={v.email} onValueChange={(b) => set(it.key, 'email', b)} />
                </View>
              );
            })}
          </Card>
        ))}
      </View>
    </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.lineLight },
});
