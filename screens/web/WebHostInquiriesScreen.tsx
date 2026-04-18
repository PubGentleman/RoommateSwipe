import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, Avatar, Badge, Button, H2, Sub, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';

const INQUIRIES = [
  { id: '1', name: 'Sarah M.', listing: '123 Macon St', when: '2h ago', match: 96, msg: 'Hi! I love this place. Is it still available May 1?', initials: 'SM', grad: ['#FF6B6B', '#FFA500'] as [string, string], status: 'new' },
  { id: '2', name: 'The Brooklyn Crew', listing: '88 Berry St', when: '5h ago', match: 91, msg: 'Group of 3 looking for June 1. Can we tour this weekend?', initials: 'BC', grad: ['#4ECDC4', '#5B7FFF'] as [string, string], status: 'new' },
  { id: '3', name: 'Maya R.', listing: '123 Macon St', when: '1d ago', match: 88, msg: 'Are pets allowed? I have a small cat.', initials: 'MR', grad: ['#A855F7', '#FF6B6B'] as [string, string], status: 'replied' },
];

export default function WebHostInquiriesScreen() {
  const navigation = useNavigation<any>();
  const [tab, setTab] = useState<'all' | 'unread'>('unread');
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 880, width: '100%', alignSelf: 'center' }}>
      <H2>Inquiries</H2>
      <Sub>Renters reaching out about your listings</Sub>

      <View style={{ flexDirection: 'row', gap: 6, marginTop: 16 }}>
        {(['unread', 'all'] as const).map((t) => (
          <Pressable key={t} style={[s.tab, tab === t && s.tabActive]} onPress={() => setTab(t)}>
            <Text style={[s.tabText, tab === t && s.tabTextActive]}>{t === 'unread' ? 'Unread' : 'All'}</Text>
          </Pressable>
        ))}
      </View>

      <View style={{ marginTop: 16, gap: 10 }}>
        {INQUIRIES.map((i) => (
          <View key={i.id} style={s.row}>
            <Avatar initials={i.initials} size={48} gradient={i.grad} />
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>{i.name}</Text>
                <Badge variant="success">{i.match}%</Badge>
              </View>
              <Text style={{ fontSize: 12, color: C.ink3 }}>{i.listing} · {i.when}</Text>
              <Text style={{ fontSize: 13, color: C.ink2, marginTop: 6 }} numberOfLines={2}>"{i.msg}"</Text>
            </View>
            <View style={{ gap: 6 }}>
              <Button label="Reply" size="sm" onPress={() => navigation.navigate('WebMessages')} />
              <Button label="Decline" variant="outline" size="sm" onPress={() => { if (confirmAction(`Decline inquiry from ${i.name}?`)) notify('Inquiry declined'); }} />
            </View>
          </View>
        ))}
      </View>
    </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  tabActive: { backgroundColor: C.primaryLight },
  tabText: { fontSize: 13, fontWeight: '600', color: C.ink3 },
  tabTextActive: { color: C.primaryDark },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, borderRadius: 12, backgroundColor: C.bg, borderWidth: 1, borderColor: C.lineLight },
});
