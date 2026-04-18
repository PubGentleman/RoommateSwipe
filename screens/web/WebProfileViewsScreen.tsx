import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, Card, Avatar, Badge, Button, H2, Sub, WebPage } from './_shell';

const VIEWS = [
  { id: '1', name: 'Sarah M.', initials: 'SM', meta: 'Designer · Brooklyn', when: 'Just now', match: 96, blurred: false },
  { id: '2', name: 'Maya R.', initials: 'MR', meta: 'Engineer · Williamsburg', when: '2 hours ago', match: 92, blurred: false },
  { id: '3', name: '???', initials: '??', meta: 'Hidden · Upgrade to see', when: '5 hours ago', match: 88, blurred: true },
  { id: '4', name: '???', initials: '??', meta: 'Hidden · Upgrade to see', when: 'Yesterday', match: 84, blurred: true },
];

export default function WebProfileViewsScreen() {
  const navigation = useNavigation<any>();
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 880, width: '100%', alignSelf: 'center' }}>
      <H2>Profile views</H2>
      <Sub>People who checked out your profile this week</Sub>

      <Card style={{ marginTop: 16, ...(({ backgroundImage: 'linear-gradient(135deg, #FFE5E8, #E6FAF8)' } as any)) }}>
        <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink }}>👀 Unlock who's viewing you</Text>
        <Text style={{ fontSize: 13, color: C.ink2, marginTop: 4 }}>Upgrade to Premium to see all profile views and like-backs.</Text>
        <Button label="Upgrade" onPress={() => navigation.navigate('WebPlans')} style={{ marginTop: 10, alignSelf: 'flex-start' }} />
      </Card>

      <View style={{ marginTop: 16, gap: 10 }}>
        {VIEWS.map((v) => (
          <Card key={v.id}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={v.blurred ? ({ filter: 'blur(8px)' } as any) : null}>
                <Avatar initials={v.initials} size={48} gradient={['#FF6B6B', '#4ECDC4']} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>{v.name}</Text>
                <Text style={{ fontSize: 13, color: C.ink3 }}>{v.meta}</Text>
                <Text style={{ fontSize: 11, color: C.ink4, marginTop: 2 }}>{v.when}</Text>
              </View>
              <Badge variant="success">{v.match}%</Badge>
            </View>
          </Card>
        ))}
      </View>
    </ScrollView>
    </WebPage>
  );
}
