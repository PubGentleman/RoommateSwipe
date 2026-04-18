import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { C, Card, Avatar, Button, H2, Sub, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';

const BLOCKED = [
  { id: '1', name: 'Anonymous user', initials: 'AU', when: 'Blocked Mar 28', grad: ['#FF6B6B', '#FFA500'] as [string, string] },
  { id: '2', name: 'Anonymous user', initials: 'AU', when: 'Blocked Mar 12', grad: ['#A855F7', '#FF6B6B'] as [string, string] },
];

export default function WebBlockedUsersScreen() {
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
      <H2>Blocked users</H2>
      <Sub>People you've blocked won't see your profile or messages</Sub>

      {BLOCKED.length === 0 ? (
        <Card style={{ marginTop: 20, alignItems: 'center', paddingVertical: 32 }}>
          <Text style={{ fontSize: 32 }}>🛡️</Text>
          <Text style={{ fontSize: 14, color: C.ink2, marginTop: 8 }}>No blocked users</Text>
        </Card>
      ) : (
        <View style={{ marginTop: 20, gap: 10 }}>
          {BLOCKED.map((b) => (
            <Card key={b.id}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Avatar initials={b.initials} size={44} gradient={b.grad} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink }}>{b.name}</Text>
                  <Text style={{ fontSize: 12, color: C.ink3 }}>{b.when}</Text>
                </View>
                <Button label="Unblock" variant="outline" onPress={() => { if (confirmAction(`Unblock ${b.name}?`)) notify(`${b.name} unblocked`); }} />
              </View>
            </Card>
          ))}
        </View>
      )}
    </ScrollView>
    </WebPage>
  );
}
