import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, WebPage } from './_shell';
import { notify } from './_actions';

type Group = {
  id: string;
  name: string;
  members: number;
  requested?: boolean;
};

const GROUPS: Group[] = [
  { id: 'g1', name: 'Park Slope Crew', members: 2 },
  { id: 'g2', name: 'Brooklyn Young Professionals', members: 3 },
  { id: 'g3', name: 'Prospect Park Roomies', members: 1, requested: true },
  { id: 'g4', name: '5th Ave Collective', members: 2 },
];

export default function WebListingGroupsScreen() {
  const navigation = useNavigation<any>();
  const [requested, setRequested] = React.useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    GROUPS.forEach((g) => { if (g.requested) map[g.id] = true; });
    return map;
  });

  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };
  const onRequest = (g: Group) => {
    setRequested((r) => ({ ...r, [g.id]: true }));
    notify(`Requested to join ${g.name}`);
  };

  return (
    <WebPage>
      <ScrollView
        style={{ flex: 1, backgroundColor: C.bg2 }}
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 32, paddingBottom: 40, alignSelf: 'center', width: '100%', maxWidth: 600 }}
      >
        <Pressable onPress={back} style={s.back}>
          <Text style={{ color: C.ink2, fontSize: 14 }}>← Back to Listing</Text>
        </Pressable>

        <Text style={s.title}>Groups for this Listing</Text>
        <Text style={s.subtitle}>
          These groups are looking for roommates for this property. Request to join one!
        </Text>

        {GROUPS.length === 0 ? (
          <View style={s.empty}>
            <Text style={s.emptyIcon}>👥</Text>
            <Text style={s.emptyText}>No groups have shown interest in this listing yet.</Text>
          </View>
        ) : (
          GROUPS.map((g) => {
            const isReq = !!requested[g.id];
            return (
              <View key={g.id} style={s.card}>
                <View style={{ flex: 1 }}>
                  <Text style={s.name}>{g.name}</Text>
                  <View style={s.membersRow}>
                    <Text style={{ fontSize: 13 }}>👥</Text>
                    <Text style={s.membersText}>
                      {g.members} {g.members === 1 ? 'member' : 'members'}
                    </Text>
                  </View>
                </View>
                {isReq ? (
                  <View style={s.requestedBadge}>
                    <Text style={[s.requestedText, { color: C.primary }]}>Requested</Text>
                  </View>
                ) : (
                  <Pressable style={s.joinBtn} onPress={() => onRequest(g)}>
                    <Text style={s.joinText}>Request to Join</Text>
                  </Pressable>
                )}
              </View>
            );
          })
        )}
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  back: { marginBottom: 16, alignSelf: 'flex-start' },
  title: { fontSize: 22, fontWeight: '800', color: C.ink, textAlign: 'center', marginBottom: 12 },
  subtitle: { fontSize: 14, color: C.ink2, textAlign: 'center', marginBottom: 24, lineHeight: 21 },

  card: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: '#fff', borderWidth: 1, borderColor: C.line,
    borderRadius: R.md, padding: 14, marginBottom: 10,
  },
  name: { fontSize: 15, fontWeight: '700', color: C.ink },
  membersRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  membersText: { fontSize: 12, color: C.ink2 },

  joinBtn: {
    paddingVertical: 8, paddingHorizontal: 16,
    backgroundColor: C.primary, borderRadius: 10,
  },
  joinText: { fontSize: 13, fontWeight: '700', color: '#fff' },

  requestedBadge: {
    paddingVertical: 6, paddingHorizontal: 12,
    backgroundColor: 'rgba(255,107,107,0.12)', borderRadius: 10,
  },
  requestedText: { fontSize: 12, fontWeight: '700' },

  empty: { alignItems: 'center', paddingVertical: 60, paddingHorizontal: 20 },
  emptyIcon: { fontSize: 40, color: C.ink3, marginBottom: 16 },
  emptyText: { fontSize: 14, color: C.ink2, textAlign: 'center' },
});
