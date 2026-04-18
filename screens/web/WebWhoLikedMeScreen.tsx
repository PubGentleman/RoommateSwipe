import React from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, Avatar, Badge, Button, H2, Sub, WebPage } from './_shell';

const LIKES = [
  { id: '1', initials: 'SM', name: 'Sarah, 26', meta: 'Designer · Brooklyn', match: 96, blurred: false, grad: ['#FF6B6B', '#FFA500'] as [string, string] },
  { id: '2', initials: 'MR', name: 'Maya, 28', meta: 'Engineer · Williamsburg', match: 92, blurred: false, grad: ['#4ECDC4', '#5B7FFF'] as [string, string] },
  { id: '3', initials: '??', name: '???', meta: 'Upgrade to see', match: 89, blurred: true, grad: ['#A855F7', '#FF6B6B'] as [string, string] },
  { id: '4', initials: '??', name: '???', meta: 'Upgrade to see', match: 87, blurred: true, grad: ['#3ECF8E', '#4ECDC4'] as [string, string] },
  { id: '5', initials: '??', name: '???', meta: 'Upgrade to see', match: 84, blurred: true, grad: ['#FFA500', '#FF6B6B'] as [string, string] },
  { id: '6', initials: '??', name: '???', meta: 'Upgrade to see', match: 80, blurred: true, grad: ['#5B7FFF', '#A855F7'] as [string, string] },
];

export default function WebWhoLikedMeScreen() {
  const navigation = useNavigation<any>();
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 1080, width: '100%', alignSelf: 'center' }}>
      <H2>💜 Who liked you</H2>
      <Sub>{LIKES.length} people liked your profile</Sub>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 20 }}>
        {LIKES.map((l) => (
          <Pressable key={l.id} style={s.card}>
            <View style={[s.cover, l.blurred ? ({ filter: 'blur(12px)' } as any) : null]}>
              <Avatar initials={l.initials} size={80} gradient={l.grad} />
            </View>
            <View style={{ padding: 12 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink }}>{l.name}</Text>
                <Badge variant="success">{l.match}%</Badge>
              </View>
              <Text style={{ fontSize: 12, color: C.ink3, marginTop: 2 }}>{l.meta}</Text>
              {l.blurred ? <Button label="🔓 Unlock" onPress={() => navigation.navigate('WebPlans')} style={{ marginTop: 8 }} /> : <Button label="View profile" variant="outline" onPress={() => navigation.navigate('WebRenterProfileDetail')} style={{ marginTop: 8 }} />}
            </View>
          </Pressable>
        ))}
      </View>
    </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  card: { width: 220, backgroundColor: C.bg, borderRadius: R.md, overflow: 'hidden', borderWidth: 1, borderColor: C.lineLight },
  cover: { aspectRatio: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg2 },
});
