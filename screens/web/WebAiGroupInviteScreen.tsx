import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';

type Member = {
  initial: string;
  name: string;
  detail: string;
  gradient: [string, string];
};

const MEMBERS: Member[] = [
  { initial: 'A', name: 'Alex Rivera', detail: 'Early bird · Cleanliness 8/10', gradient: ['#667EEA', '#764BA2'] },
  { initial: 'J', name: 'Jordan Kim', detail: 'Night owl · Cleanliness 7/10', gradient: ['#F59E0B', '#EF4444'] },
  { initial: 'S', name: 'Sam Chen', detail: 'Flexible hours · Cleanliness 9/10', gradient: ['#4ADE80', '#3B82F6'] },
];

function MemberRow({ m }: { m: Member }) {
  return (
    <View style={s.row}>
      <View
        style={[
          s.photo,
          { backgroundColor: m.gradient[0] },
          Platform.OS === 'web'
            ? ({ backgroundImage: `linear-gradient(135deg, ${m.gradient[0]}, ${m.gradient[1]})` } as any)
            : null,
        ]}
      >
        <Text style={s.photoText}>{m.initial}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.name}>{m.name}</Text>
        <Text style={s.detail}>{m.detail}</Text>
      </View>
    </View>
  );
}

export default function WebAiGroupInviteScreen() {
  const navigation = useNavigation<any>();
  const onAccept = () => {
    notify('Joined the group — we\u2019ll find apartments that work for everyone');
    try { navigation.navigate('WebGroups' as any); } catch { /* no-op */ }
  };
  const onDecline = () => {
    if (confirmAction('Decline this group invite?')) {
      notify('Invite declined');
      try { navigation.goBack(); } catch { /* no-op */ }
    }
  };

  return (
    <WebPage>
      <ScrollView
        style={{ flex: 1, backgroundColor: C.bg2 }}
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingTop: 60, paddingBottom: 40, alignSelf: 'center', width: '100%', maxWidth: 520 }}
      >
        <View style={s.labelRow}>
          <Text style={[s.zap, { color: C.primary }]}>⚡</Text>
          <Text style={[s.label, { color: C.primary }]}>PI MATCHED YOU</Text>
        </View>

        <Text style={s.title}>You&rsquo;ve been invited to a group</Text>

        <View style={s.members}>
          {MEMBERS.map((m) => <MemberRow key={m.name} m={m} />)}
        </View>

        <Text style={s.message}>
          AI matched you based on lifestyle compatibility. Once everyone accepts, we&rsquo;ll find apartments that work for your whole group.
        </Text>

        <View style={{ flex: 1 }} />

        <Pressable style={s.acceptBtn} onPress={onAccept}>
          <Text style={s.acceptText}>Join Group</Text>
        </Pressable>
        <Pressable style={s.declineBtn} onPress={onDecline}>
          <Text style={s.declineText}>No thanks</Text>
        </Pressable>
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  zap: { fontSize: 14 },
  label: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5 },
  title: { fontSize: 24, fontWeight: '800', color: C.ink, marginBottom: 28, letterSpacing: -0.4 },

  members: { flexDirection: 'column', gap: 12, marginBottom: 24 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: '#fff', borderWidth: 1, borderColor: C.line,
    borderRadius: R.lg, padding: 14,
  },
  photo: {
    width: 48, height: 48, borderRadius: 24,
    alignItems: 'center', justifyContent: 'center',
  },
  photoText: { color: '#fff', fontWeight: '700', fontSize: 18 },
  name: { fontSize: 16, fontWeight: '700', color: C.ink },
  detail: { fontSize: 13, color: C.ink2, marginTop: 2 },

  message: { fontSize: 14, color: C.ink2, lineHeight: 22, textAlign: 'center', marginBottom: 28 },

  acceptBtn: {
    paddingVertical: 16, alignItems: 'center', justifyContent: 'center',
    borderRadius: R.lg, backgroundColor: C.primary, marginBottom: 12,
  },
  acceptText: { fontSize: 17, fontWeight: '700', color: '#fff' },
  declineBtn: { paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
  declineText: { fontSize: 15, color: C.ink3 },
});
