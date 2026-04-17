import React from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable } from 'react-native';
import { C, Badge, H2, Sub, WebPage } from './_shell';

const NOTES = [
  { id: '1', emoji: '💜', text: 'Sarah M. liked you back!', when: '2m', unread: true },
  { id: '2', emoji: '💬', text: 'Maya: "Brunch sounds amazing"', when: '14m', unread: true },
  { id: '3', emoji: '🏠', text: 'Price drop on a saved listing', when: '1h', unread: true },
  { id: '4', emoji: '👥', text: 'Ella requested to join your group', when: '3h', unread: false },
  { id: '5', emoji: '📅', text: 'Tour tomorrow at 11:00 AM', when: '1d', unread: false },
  { id: '6', emoji: '🎁', text: 'You earned $20 in referral credits', when: '2d', unread: false },
];

export default function WebNotificationsScreen() {
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <View>
          <H2>Notifications</H2>
          <Sub>{NOTES.filter((n) => n.unread).length} unread</Sub>
        </View>
        <Pressable><Text style={{ fontSize: 13, fontWeight: '600', color: C.primary }}>Mark all read</Text></Pressable>
      </View>

      <View style={{ marginTop: 20, gap: 6 }}>
        {NOTES.map((n) => (
          <View key={n.id} style={[s.item, n.unread && { backgroundColor: C.primaryLight }]}>
            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: 18 }}>{n.emoji}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 14, color: C.ink, fontWeight: n.unread ? '700' : '500' }}>{n.text}</Text>
              <Text style={{ fontSize: 11, color: C.ink3, marginTop: 2 }}>{n.when} ago</Text>
            </View>
            {n.unread ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.primary }} /> : null}
          </View>
        ))}
      </View>
    </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 12 },
});
