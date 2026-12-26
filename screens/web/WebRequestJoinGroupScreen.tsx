import { safeInitials } from '../../utils/displayName';
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, TextInput, Platform, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { C, R, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getGroupById, getGroupMembers } from '../../services/preformedGroupService';
import { requestToJoin } from '../../services/groupJoinService';
import type { PreformedGroup, PreformedGroupMember } from '../../types/models';

import { palette } from '../../constants/tokens';
const PI_AMBER = palette.amber;
const FRIENDS_GREEN = '#22C55E';

const GRADIENTS: [string, string][] = [
  ['#667EEA', '#764BA2'],
  ['#F59E0B', '#EF4444'],
  ['#4ADE80', '#3B82F6'],
  ['#EC4899', palette.amber],
  ['#06B6D4', '#3B82F6'],
];

const MAX = 200;

function MemberRow({ m, idx }: { m: PreformedGroupMember; idx: number }) {
  const grad = GRADIENTS[idx % GRADIENTS.length];
  const initial = safeInitials(m.name).charAt(0);
  return (
    <View style={s.memberRow}>
      <View
        style={[
          s.avatar,
          { backgroundColor: grad[0] },
          Platform.OS === 'web'
            ? ({ backgroundImage: `linear-gradient(135deg, ${grad[0]}, ${grad[1]})` } as any)
            : null,
        ]}
      >
        <Text style={s.avatarText}>{initial}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.memberName}>{m.name || 'Member'}</Text>
        <Text style={s.memberOcc}>{m.status === 'joined' ? 'Confirmed member' : 'Pending'}</Text>
      </View>
    </View>
  );
}

export default function WebRequestJoinGroupScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const groupId: string | undefined = route?.params?.id || route?.params?.groupId;

  const [group, setGroup] = useState<PreformedGroup | null>(null);
  const [members, setMembers] = useState<PreformedGroupMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  const load = useCallback(async () => {
    if (!groupId) { setErr('No group selected'); setLoading(false); return; }
    setLoading(true); setErr(null);
    try {
      const [g, ms] = await Promise.all([
        getGroupById(groupId),
        getGroupMembers(groupId),
      ]);
      setGroup(g);
      setMembers((ms || []).filter((m) => m.status !== 'declined'));
    } catch (e: any) {
      setErr(e?.message || 'Could not load group');
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => { load(); }, [load]);

  const onSend = async () => {
    if (!groupId) return;
    if (!user?.id) { notify('Sign in to request to join'); return; }
    setSubmitting(true);
    try {
      await requestToJoin(user.id, groupId, 'preformed', message.trim() || undefined);
      notify('Request sent — they\u2019ll be notified');
      back();
    } catch (e: any) {
      notify(e?.message || 'Could not send request');
    } finally {
      setSubmitting(false);
    }
  };

  const joined = members.filter((m) => m.status === 'joined').length;
  const total = group?.group_size ?? members.length;
  const openSpots = Math.max(0, total - joined);
  const budget = group?.combined_budget_min && group?.combined_budget_max
    ? `$${group.combined_budget_min.toLocaleString()}–$${group.combined_budget_max.toLocaleString()}/mo`
    : 'Flexible';
  const neighborhoods = group?.preferred_neighborhoods?.length
    ? group.preferred_neighborhoods.join(', ')
    : (group?.city || 'Open to neighborhoods');
  const bedrooms = group?.desired_bedroom_count;

  return (
    <WebPage>
      <ScrollView
        style={{ flex: 1, backgroundColor: C.bg2 }}
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 32, paddingBottom: 40, alignSelf: 'center', width: '100%', maxWidth: 560 }}
      >
        <Pressable onPress={back} style={s.back}>
          <Text style={{ color: C.ink2, fontSize: 14 }}>← Back</Text>
        </Pressable>
        <Text style={s.pageTitle}>Request to Join</Text>

        {loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}>
            <ActivityIndicator color={C.primary} />
          </View>
        ) : err || !group ? (
          <View style={s.errorBox} testID="request-join-unavailable">
            <Text style={{ color: err ? C.error : C.ink, fontSize: 14, fontWeight: '700', textAlign: 'center', lineHeight: 20 }}>
              {err || "This group isn't open to join requests — ask a member for an invite code or link."}
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <Pressable onPress={() => { try { navigation.navigate('WebGroups' as any); } catch { back(); } }} style={s.retryBtn}>
                <Text style={s.retryText}>Back to Groups</Text>
              </Pressable>
              {err && groupId ? (
                <Pressable onPress={load} style={s.retryBtn}>
                  <Text style={s.retryText}>Try again</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : (
          <>
            <View style={s.card}>
              <View style={s.cardTop}>
                <View style={[s.typeBadge, { backgroundColor: 'rgba(255,176,0,0.15)' }]}>
                  <Text style={[s.typeBadgeText, { color: PI_AMBER }]}>
                    {group.name || 'Roommate group'}
                  </Text>
                </View>
                <Text style={[s.spotsText, { color: openSpots > 0 ? C.primary : C.ink3 }]}>
                  {openSpots > 0 ? `${openSpots} spot${openSpots === 1 ? '' : 's'} open` : 'Full'}
                </Text>
              </View>

              <Text style={s.sectionLabel}>MEMBERS ({members.length})</Text>
              {members.length === 0 ? (
                <Text style={{ fontSize: 13, color: C.ink3, marginBottom: 8 }}>No members yet.</Text>
              ) : (
                members.map((m, i) => <MemberRow key={m.id} m={m} idx={i} />)
              )}

              <View style={s.divider} />

              <View style={s.detailItem}>
                <Text style={s.detailIcon}>📍</Text>
                <Text style={s.detailText}>{neighborhoods}</Text>
              </View>
              <View style={s.detailItem}>
                <Text style={s.detailIcon}>💰</Text>
                <Text style={s.detailText}>{budget}</Text>
              </View>
              {bedrooms ? (
                <View style={s.detailItem}>
                  <Text style={s.detailIcon}>🏠</Text>
                  <Text style={s.detailText}>{bedrooms} Bedroom{bedrooms === 1 ? '' : 's'}</Text>
                </View>
              ) : null}
            </View>

            <Text style={[s.sectionLabel, { marginTop: 20 }]}>SAY HI (OPTIONAL)</Text>
            <TextInput
              value={message}
              onChangeText={(t) => setMessage(t.slice(0, MAX))}
              placeholder="Tell them a bit about yourself..."
              placeholderTextColor={C.ink4}
              multiline
              editable={!submitting}
              style={s.input}
            />
            <Text style={s.charCount}>{message.length}/{MAX}</Text>

            <Pressable
              style={[s.sendBtn, { backgroundColor: FRIENDS_GREEN, opacity: submitting || openSpots === 0 ? 0.5 : 1 }]}
              onPress={onSend}
              disabled={submitting || openSpots === 0}
            >
              <Text style={s.sendBtnText}>
                {submitting ? 'Sending…' : openSpots === 0 ? 'Group is full' : '✉  Send Request'}
              </Text>
            </Pressable>
            <Pressable style={s.cancelBtn} onPress={back}>
              <Text style={s.cancelText}>Cancel</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  back: { marginBottom: 16, alignSelf: 'flex-start' },
  pageTitle: { fontSize: 18, fontWeight: '800', color: C.ink, marginBottom: 20, textAlign: 'center' },

  card: {
    backgroundColor: '#fff', borderWidth: 1, borderColor: C.line,
    borderRadius: R.lg, padding: 16, marginBottom: 14,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, gap: 8 },
  typeBadge: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: 8, flexShrink: 1 },
  typeBadgeText: { fontSize: 12, fontWeight: '800' },
  spotsText: { fontSize: 13, fontWeight: '700' },

  sectionLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, color: C.ink3, marginBottom: 8 },

  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  avatar: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  memberName: { fontSize: 15, fontWeight: '700', color: C.ink },
  memberOcc: { fontSize: 12, color: C.ink2, marginTop: 2 },

  divider: { height: 1, backgroundColor: C.line, marginVertical: 14 },

  detailItem: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  detailIcon: { fontSize: 14 },
  detailText: { fontSize: 14, color: C.ink, flex: 1 },

  errorBox: {
    padding: 24, borderRadius: 14, borderWidth: 1, borderColor: C.line,
    backgroundColor: '#fff', alignItems: 'center', gap: 12,
  },
  retryBtn: { paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20, backgroundColor: C.primary },
  retryText: { color: '#fff', fontWeight: '700', fontSize: 13 },

  input: {
    width: '100%', padding: 14, borderRadius: 12, borderWidth: 1, borderColor: C.line,
    backgroundColor: '#fff', color: C.ink, fontSize: 15, minHeight: 80,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null),
  },
  charCount: { fontSize: 12, color: C.ink3, textAlign: 'right', marginTop: 4, marginBottom: 20 },

  sendBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 16, borderRadius: R.lg, marginBottom: 12,
  },
  sendBtnText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  cancelBtn: { paddingVertical: 12, alignItems: 'center' },
  cancelText: { color: C.ink2, fontSize: 14 },
});
