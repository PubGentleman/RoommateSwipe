import React from 'react';
import { View, Text, Pressable, TextInput } from 'react-native';
import { notify } from '../_actions';
import { CompanyShell, Card, Btn, H1, H3, H4, Sub, Small, Avatar, Badge, C } from './_shell';

const THREADS = [
  { id: 't1', name: 'Sarah Chen', initials: 'SC', color: C.info, last: 'Just confirmed Bay Ridge tour', when: '2m', unread: 2 },
  { id: 't2', name: 'David Martinez', initials: 'DM', color: C.success, last: 'Group ready to sign Williamsburg', when: '14m', unread: 0 },
  { id: 't3', name: 'Jessica Kim', initials: 'JK', color: '#FFB366', last: 'Sent shortlist to Astoria Squad', when: '1h', unread: 1 },
  { id: 't4', name: 'Marcus Brown', initials: 'MB', color: '#E85A5A', last: 'Need approval on $1,600 listing', when: '3h', unread: 0 },
  { id: 't5', name: 'Brooklyn Property Group', initials: 'BG', color: C.primary, last: 'Team announcement: Q2 goals…', when: '1d', unread: 0 },
];

const MSGS = [
  { from: 'them', text: 'Just confirmed the Bay Ridge tour for Saturday at 11am' },
  { from: 'me', text: 'Great — make sure to send them the application link beforehand' },
  { from: 'them', text: 'On it. Group is also asking about pet policy on Unit 1B' },
];

export default function WebCompanyMessagesScreen() {
  const [active, setActive] = React.useState('t1');
  const [draft, setDraft] = React.useState('');
  const send = () => {
    if (!draft.trim()) { notify('Type something to send'); return; }
    notify('Message sent');
    setDraft('');
  };

  return (
    <CompanyShell activeKey="WebCompanyMessages" noPadding>
      <View style={{ flex: 1, padding: 32 }}>
        <View style={{ marginBottom: 24 }}>
          <H1>Messages</H1>
          <Sub style={{ marginTop: 8 }}>Conversations with your team and renter groups</Sub>
        </View>

        <View style={{ flex: 1, flexDirection: 'row', gap: 16, minHeight: 540 }}>
          <Card style={{ width: 320, padding: 0 }}>
            <View style={{ padding: 16, borderBottomWidth: 1, borderBottomColor: C.line }}>
              <H3>Inbox</H3>
            </View>
            {THREADS.map((t) => {
              const isActive = t.id === active;
              return (
                <Pressable key={t.id} onPress={() => setActive(t.id)} style={{
                  padding: 14, flexDirection: 'row', gap: 12, alignItems: 'center',
                  borderBottomWidth: 1, borderBottomColor: C.lineLight,
                  backgroundColor: isActive ? C.warningLight : 'transparent',
                }}>
                  <Avatar initials={t.initials} color={t.color} />
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <H4>{t.name}</H4>
                      <Small>{t.when}</Small>
                    </View>
                    <Text numberOfLines={1} style={{ fontSize: 12, color: C.ink3, marginTop: 2 }}>{t.last}</Text>
                  </View>
                  {t.unread > 0 ? <Badge variant="primary">{String(t.unread)}</Badge> : null}
                </Pressable>
              );
            })}
          </Card>

          <Card style={{ flex: 1, padding: 0 }}>
            <View style={{ padding: 16, borderBottomWidth: 1, borderBottomColor: C.line, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar initials="SC" color={C.info} />
              <View>
                <H4>Sarah Chen</H4>
                <Small>Admin · Online</Small>
              </View>
            </View>

            <View style={{ flex: 1, padding: 16, gap: 12 }}>
              {MSGS.map((m, i) => (
                <View key={i} style={{
                  alignSelf: m.from === 'me' ? 'flex-end' : 'flex-start',
                  backgroundColor: m.from === 'me' ? C.primary : C.bg2,
                  paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14, maxWidth: '70%',
                }}>
                  <Text style={{ color: m.from === 'me' ? '#fff' : C.ink, fontSize: 14 }}>{m.text}</Text>
                </View>
              ))}
            </View>

            <View style={{ padding: 16, borderTopWidth: 1, borderTopColor: C.line, flexDirection: 'row', gap: 8 }}>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder="Type a message…"
                style={{ flex: 1, height: 40, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: C.line, fontSize: 14, color: C.ink }}
              />
              <Btn label="Send" onPress={send} />
            </View>
          </Card>
        </View>
      </View>
    </CompanyShell>
  );
}
