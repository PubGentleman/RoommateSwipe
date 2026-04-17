import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { C, Avatar, Badge, H2, Sub, WebPage } from './_shell';

const FEED = [
  { id: '1', when: 'Today', items: [
    { id: 'a', kind: 'match', text: 'You matched with Sarah M.', emoji: '💜', initials: 'SM', grad: ['#FF6B6B', '#FFA500'] as [string, string] },
    { id: 'b', kind: 'price', text: 'Price drop: 123 Macon St — now $1,750/mo', emoji: '📉', initials: '🏙️', grad: ['#3ECF8E', '#4ECDC4'] as [string, string] },
    { id: 'c', kind: 'group', text: 'Maya joined The Brooklyn Crew', emoji: '👥', initials: 'MR', grad: ['#4ECDC4', '#5B7FFF'] as [string, string] },
  ] },
  { id: '2', when: 'Yesterday', items: [
    { id: 'd', kind: 'view', text: 'Your profile was viewed 5 times', emoji: '👀', initials: '👁️', grad: ['#A855F7', '#FF6B6B'] as [string, string] },
    { id: 'e', kind: 'event', text: 'Brooklyn renters meetup — RSVPed', emoji: '📅', initials: '🎉', grad: ['#FFA500', '#FF6B6B'] as [string, string] },
  ] },
];

export default function WebActivityFeedScreen() {
  const [tab, setTab] = useState<'all' | 'matches' | 'groups' | 'listings'>('all');
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
      <H2>Activity</H2>
      <Sub>Everything that's happening for you</Sub>

      <View style={{ flexDirection: 'row', gap: 6, marginTop: 16 }}>
        {(['all', 'matches', 'groups', 'listings'] as const).map((t) => (
          <Pressable key={t} style={[s.tab, tab === t && s.tabActive]} onPress={() => setTab(t)}>
            <Text style={[s.tabText, tab === t && s.tabTextActive]}>{t.charAt(0).toUpperCase() + t.slice(1)}</Text>
          </Pressable>
        ))}
      </View>

      {FEED.map((day) => (
        <View key={day.id} style={{ marginTop: 24 }}>
          <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink3, letterSpacing: 1, marginBottom: 12 }}>{day.when.toUpperCase()}</Text>
          <View style={{ gap: 8 }}>
            {day.items.map((it) => (
              <View key={it.id} style={s.item}>
                <Avatar initials={it.initials} size={40} gradient={it.grad} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 14, color: C.ink }}>{it.text}</Text>
                </View>
                <Text style={{ fontSize: 16 }}>{it.emoji}</Text>
              </View>
            ))}
          </View>
        </View>
      ))}
    </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  tabActive: { backgroundColor: C.primaryLight },
  tabText: { fontSize: 13, fontWeight: '600', color: C.ink3 },
  tabTextActive: { color: C.primaryDark },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 12, backgroundColor: C.bg, borderWidth: 1, borderColor: C.lineLight },
});
