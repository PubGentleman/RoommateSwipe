import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { C, WebPage } from './_shell';
import { notify } from './_actions';

type Member = { id: string; name: string; gradient: [string, string] };

const MEMBERS: Member[] = [
  { id: 'm1', name: 'Jordan Kim', gradient: ['#F59E0B', '#EF4444'] },
  { id: 'm2', name: 'Taylor Morgan', gradient: ['#4ADE80', '#3B82F6'] },
];

export default function WebPromoteAdminScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const groupName = (route.params?.group as string) || 'Park Slope Crew';
  const [selected, setSelected] = React.useState<string | null>('m1');

  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };
  const confirm = () => {
    if (!selected) return;
    notify('Admin promoted — you have left the group');
    back();
  };

  return (
    <WebPage>
      <View style={s.layout}>
        <View style={s.header}>
          <Pressable onPress={back} style={{ width: 24 }}>
            <Text style={s.backArrow}>←</Text>
          </Pressable>
          <Text style={s.title}>Choose a New Admin</Text>
          <View style={{ width: 24 }} />
        </View>

        <Text style={s.desc}>
          Select someone to take over "{groupName}" before you leave.
        </Text>

        {MEMBERS.map((m) => {
          const isSel = selected === m.id;
          return (
            <Pressable
              key={m.id}
              onPress={() => setSelected(m.id)}
              style={[
                s.row,
                {
                  borderColor: isSel ? C.primary : C.line,
                  backgroundColor: isSel ? 'rgba(255,107,91,0.06)' : C.bg,
                },
              ]}
            >
              <View
                style={[
                  s.avatar,
                  { backgroundImage: `linear-gradient(135deg, ${m.gradient[0]}, ${m.gradient[1]})` } as any,
                ]}
              >
                <Text style={s.avatarText}>{m.name.charAt(0)}</Text>
              </View>
              <Text style={s.name}>{m.name}</Text>
              {isSel ? <Text style={[s.check, { color: C.primary }]}>✓</Text> : null}
            </Pressable>
          );
        })}

        <Pressable
          onPress={confirm}
          disabled={!selected}
          style={[
            s.confirmBtn,
            { backgroundColor: C.primary, opacity: selected ? 1 : 0.5 },
          ]}
        >
          <Text style={s.confirmText}>Promote & Leave</Text>
        </Pressable>
      </View>
    </WebPage>
  );
}

const s = StyleSheet.create({
  layout: { maxWidth: 500, width: '100%', alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 32 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 24 },
  backArrow: { fontSize: 22, color: C.ink },
  title: { flex: 1, fontSize: 18, fontWeight: '800', color: C.ink, textAlign: 'center' },
  desc: { fontSize: 14, color: C.ink2, lineHeight: 21, marginBottom: 24, paddingHorizontal: 4 },

  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    padding: 14, borderRadius: 14, borderWidth: 1.5,
    marginBottom: 10,
  },
  avatar: {
    width: 44, height: 44, borderRadius: 22,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#667EEA',
  },
  avatarText: { color: '#fff', fontWeight: '800', fontSize: 18 },
  name: { flex: 1, fontSize: 15, fontWeight: '700', color: C.ink },
  check: { fontSize: 20, fontWeight: '800' },

  confirmBtn: {
    width: '100%', paddingVertical: 16, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center',
    marginTop: 24,
  },
  confirmText: { color: '#fff', fontSize: 16, fontWeight: '800' },
});
