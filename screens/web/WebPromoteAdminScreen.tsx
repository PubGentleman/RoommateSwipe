import { displayNameOf, safeInitials } from '../../utils/displayName';
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator, Platform } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { C, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getGroup, getGroupMembers, promoteMember, leaveGroup } from '../../services/groupService';
import type { GroupMember } from '../../types/models';

import { palette } from '../../constants/tokens';
const GRADIENTS: [string, string][] = [
  ['#F59E0B', '#EF4444'],
  ['#4ADE80', '#3B82F6'],
  ['#667EEA', '#764BA2'],
  ['#EC4899', palette.amber],
  ['#06B6D4', '#3B82F6'],
];

export default function WebPromoteAdminScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const groupId: string | undefined = route?.params?.id || route?.params?.groupId;

  const [groupName, setGroupName] = useState<string>(route?.params?.group || 'this group');
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  const load = useCallback(async () => {
    if (!groupId) { setErr('No group selected'); setLoading(false); return; }
    setLoading(true); setErr(null);
    try {
      const [g, ms] = await Promise.all([
        getGroup(groupId).catch(() => null),
        getGroupMembers(groupId),
      ]);
      if (g?.name) setGroupName(g.name);
      const others = (ms || []).filter((m: GroupMember) => m.userId !== user?.id);
      setMembers(others);
      if (others.length > 0) setSelected(others[0].userId);
    } catch (e: any) {
      setErr(e?.message || 'Could not load group members');
    } finally {
      setLoading(false);
    }
  }, [groupId, user?.id]);

  useEffect(() => { load(); }, [load]);

  const confirm = async () => {
    if (!groupId || !user?.id) return;
    if (members.length > 0 && !selected) return;
    setSubmitting(true);
    try {
      if (members.length > 0 && selected) {
        await promoteMember(user.id, groupId, selected);
      }
      await leaveGroup(user.id, groupId);
      notify(members.length === 0
        ? 'You left the group — it has been deleted'
        : 'Admin promoted — you have left the group');
      back();
    } catch (e: any) {
      notify(e?.message || 'Could not complete the action');
    } finally {
      setSubmitting(false);
    }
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
          Select someone to take over &quot;{groupName}&quot; before you leave.
        </Text>

        {loading ? (
          <View style={{ padding: 32, alignItems: 'center' }}>
            <ActivityIndicator color={C.primary} />
          </View>
        ) : err ? (
          <View style={s.emptyBox}>
            <Text style={{ color: C.error, fontSize: 14, fontWeight: '700', textAlign: 'center' }}>{err}</Text>
            {groupId ? (
              <Pressable onPress={load} style={s.retryBtn}>
                <Text style={s.retryText}>Try again</Text>
              </Pressable>
            ) : null}
          </View>
        ) : !user?.id ? (
          <View style={s.emptyBox}>
            <Text style={{ color: C.ink2, fontSize: 14, textAlign: 'center' }}>Sign in to manage this group.</Text>
          </View>
        ) : members.length === 0 ? (
          <View style={s.emptyBox}>
            <Text style={{ color: C.ink2, fontSize: 14, fontWeight: '700', textAlign: 'center' }}>No other members</Text>
            <Text style={{ color: C.ink3, fontSize: 13, textAlign: 'center', marginTop: 6 }}>
              You&apos;re the only member. Leaving will delete the group.
            </Text>
          </View>
        ) : (
          members.map((m, idx) => {
            const grad = GRADIENTS[idx % GRADIENTS.length];
            const isSel = selected === m.userId;
            const name = displayNameOf(m.user, 'Member');
            return (
              <Pressable
                key={m.id}
                onPress={() => setSelected(m.userId)}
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
                    { backgroundColor: grad[0] },
                    Platform.OS === 'web'
                      ? ({ backgroundImage: `linear-gradient(135deg, ${grad[0]}, ${grad[1]})` } as any)
                      : null,
                  ]}
                >
                  <Text style={s.avatarText}>{safeInitials(name).charAt(0)}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.name}>{name}</Text>
                  {m.user?.occupation ? (
                    <Text style={s.sub}>{m.user.occupation}{m.user.age ? ` · ${m.user.age}` : ''}</Text>
                  ) : null}
                </View>
                {isSel ? <Text style={[s.check, { color: C.primary }]}>✓</Text> : null}
              </Pressable>
            );
          })
        )}

        {!loading && !err && user?.id ? (
          <Pressable
            onPress={confirm}
            disabled={submitting || (members.length > 0 && !selected)}
            style={[
              s.confirmBtn,
              { backgroundColor: C.primary, opacity: submitting || (members.length > 0 && !selected) ? 0.5 : 1 },
            ]}
          >
            <Text style={s.confirmText}>
              {submitting ? 'Working…' : members.length === 0 ? 'Leave & Delete Group' : 'Promote & Leave'}
            </Text>
          </Pressable>
        ) : null}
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
  name: { fontSize: 15, fontWeight: '700', color: C.ink },
  sub: { fontSize: 12, color: C.ink3, marginTop: 2 },
  check: { fontSize: 20, fontWeight: '800' },

  emptyBox: {
    padding: 24, borderRadius: 14, borderWidth: 1, borderColor: C.line,
    backgroundColor: C.bg2, alignItems: 'center', gap: 12,
  },
  retryBtn: { paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20, backgroundColor: C.primary },
  retryText: { color: '#fff', fontWeight: '700', fontSize: 13 },

  confirmBtn: {
    width: '100%', paddingVertical: 16, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center',
    marginTop: 24,
  },
  confirmText: { color: '#fff', fontSize: 16, fontWeight: '800' },
});
