import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { C, Card, Avatar, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';

const MEMBERS = [
  { id: '1', name: 'James D.', email: 'james@rhomeagency.com', role: 'Owner', initials: 'JD', grad: ['#FF6B6B', '#4ECDC4'] as [string, string] },
  { id: '2', name: 'Riya P.', email: 'riya@rhomeagency.com', role: 'Agent', initials: 'RP', grad: ['#A855F7', '#FF6B6B'] as [string, string] },
  { id: '3', name: 'Marcus T.', email: 'marcus@rhomeagency.com', role: 'Agent', initials: 'MT', grad: ['#4ECDC4', '#5B7FFF'] as [string, string] },
  { id: '4', name: 'Lin K.', email: 'lin@rhomeagency.com', role: 'Viewer', initials: 'LK', grad: ['#3ECF8E', '#4ECDC4'] as [string, string] },
];

const PENDING = [
  { id: 'p1', email: 'sam@example.com', role: 'Agent' },
  { id: 'p2', email: 'pat@example.com', role: 'Viewer' },
];

export default function WebTeamManagementScreen() {
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 880, width: '100%', alignSelf: 'center' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <View>
          <H2>Team</H2>
          <Sub>Rhome Agency · {MEMBERS.length} members</Sub>
        </View>
        <Button label="+ Invite member" onPress={() => notify('Invite link copied — share with your teammate')} />
      </View>

      <Card style={{ marginTop: 20 }}>
        <H3>Members</H3>
        <View style={{ marginTop: 12 }}>
          {MEMBERS.map((m) => (
            <View key={m.id} style={s.row}>
              <Avatar initials={m.initials} size={44} gradient={m.grad} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>{m.name}</Text>
                <Text style={{ fontSize: 12, color: C.ink3 }}>{m.email}</Text>
              </View>
              <Badge variant={m.role === 'Owner' ? 'primary' : m.role === 'Agent' ? 'success' : 'neutral'}>{m.role}</Badge>
              <Button label="Manage" variant="outline" size="sm" onPress={() => notify(`Manage ${m.name}`)} />
            </View>
          ))}
        </View>
      </Card>

      <Card style={{ marginTop: 16 }}>
        <H3>Pending invites</H3>
        <View style={{ marginTop: 12 }}>
          {PENDING.map((p) => (
            <View key={p.id} style={s.row}>
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 18 }}>✉️</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, color: C.ink }}>{p.email}</Text>
                <Text style={{ fontSize: 11, color: C.ink3 }}>Invite sent · {p.role}</Text>
              </View>
              <Button label="Resend" variant="outline" size="sm" onPress={() => notify(`Invite resent to ${p.email}`)} />
              <Button label="Revoke" variant="ghost" size="sm" onPress={() => notify(`Invite revoked for ${p.email}`)} />
            </View>
          ))}
        </View>
      </Card>
    </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.lineLight },
});
