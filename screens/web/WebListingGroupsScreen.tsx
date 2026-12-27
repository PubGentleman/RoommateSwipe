import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, ActivityIndicator, Platform } from 'react-native';
import { GroupMemberStack } from '../../components/groups/GroupMemberStack';
import { useGroupCardMembers } from '../../hooks/useGroupCardMembers';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { joinGroup, listListingGroups } from '../../services/groupService';

type Group = {
  id: string;
  name: string;
  members: number;
  max: number;
  city?: string;
  is_member: boolean;
};

export default function WebListingGroupsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const listingId: string | undefined = route.params?.listingId || route.params?.id;

  const [groups, setGroups] = useState<Group[]>([]);
  const cardMembers = useGroupCardMembers(groups.map((g) => g.id));
  const [loading, setLoading] = useState(true);
  const [requesting, setRequesting] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // B-3: counts only, through list_listing_groups (open groups for this listing plus your own).
      const rows: Group[] = listingId
        ? (await listListingGroups(listingId)).map((g) => ({ id: g.id, name: g.name, members: g.members, max: g.max, city: g.city, is_member: g.is_member }))
        : [];
      setGroups(rows);
    } catch (e: any) {
      notify(e?.message || 'Could not load groups');
    } finally {
      setLoading(false);
    }
  }, [listingId, user?.id]);

  useEffect(() => { load(); }, [load]);

  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  const onRequest = async (g: Group) => {
    if (!user) { notify('Please log in to join'); return; }
    setRequesting(g.id);
    try {
      await joinGroup(user.id, g.id);
      notify(`Requested to join ${g.name}`);
      await load();
    } catch (e: any) {
      const msg = String(e?.message || '');
      if (/duplicate|unique|already/i.test(msg)) notify("You're already in this group");
      else notify(msg || 'Could not send request');
    } finally {
      setRequesting(null);
    }
  };

  return (
    <WebPage>
      <ScrollView
        style={{ flex: 1, backgroundColor: C.bg2 }}
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 32, paddingBottom: 40, alignSelf: 'center', width: '100%', maxWidth: 600 }}
      >
        <Pressable onPress={back} style={s.back}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Feather name="arrow-left" size={14} color={C.ink2} />
            <Text style={{ color: C.ink2, fontSize: 14 }}>Back to listing</Text>
          </View>
        </Pressable>

        <Text style={s.title}>Groups for this listing</Text>
        <Text style={s.subtitle}>
          These groups are looking for roommates for this property. Request to join one.
        </Text>

        {loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : groups.length === 0 ? (
          <View style={s.empty}>
            <Feather name="users" size={36} color={C.ink3} />
            <Text style={[s.emptyText, { marginTop: 16 }]}>No groups have shown interest in this listing yet.</Text>
          </View>
        ) : (
          groups.map((g) => (
            <Pressable
              key={g.id}
              accessibilityRole="button"
              accessibilityLabel={`View ${g.name} and the people in it`}
              testID={`group-card-${g.id}`}
              onPress={() => navigation.navigate('WebGroupInfo' as any, { id: g.id, groupId: g.id })}
              style={({ pressed, hovered }: any) => [s.card, Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null, hovered ? { borderColor: C.primary } : null, pressed ? { opacity: 0.9 } : null]}
            >
              <View style={{ flex: 1 }}>
                <Text style={s.name}>{g.name}</Text>
                <View style={s.membersRow}>
                  <Feather name="users" size={12} color={C.ink2} />
                  <Text style={s.membersText}>
                    {g.members} of {g.max} members{g.city ? ` · ${g.city}` : ''}
                  </Text>
                </View>
                <GroupMemberStack members={cardMembers[g.id]} loaded={cardMembers[g.id] !== undefined} />
              </View>
              {g.is_member ? (
                <View style={s.requestedBadge}>
                  <Text style={[s.requestedText, { color: C.primary }]}>Joined</Text>
                </View>
              ) : (
                <Pressable
                  style={[s.joinBtn, requesting === g.id && { opacity: 0.7 }]}
                  onPress={(e: any) => { try { e?.stopPropagation?.(); } catch { /* no-op */ } onRequest(g); }}
                  disabled={requesting === g.id}
                >
                  <Text style={s.joinText}>{requesting === g.id ? 'Sending…' : 'Request to join'}</Text>
                </Pressable>
              )}
            </Pressable>
          ))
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
  membersRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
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
  emptyText: { fontSize: 14, color: C.ink2, textAlign: 'center' },
});
