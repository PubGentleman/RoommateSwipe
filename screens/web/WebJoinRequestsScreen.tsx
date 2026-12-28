import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform, ActivityIndicator } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getMyGroups } from '../../services/groupService';
import { getGroupRequests, decideOnRequest } from '../../services/groupJoinService';
import { displayNameOf } from '../../utils/displayName';
import { useRoute } from '@react-navigation/native';
import { G1OutgoingRequests, G1RequestCard, G1RequestTabs } from '../../components/groups/G1JoinRequests';
import { LiveG1Card } from '../../components/groups/LiveG1Card';
import { G1, fromGroupRow, type G1Group } from '../../utils/groupG1';
import { cleanRouteId } from '../../utils/groupAdmin';

function timeRemaining(createdAt?: string | null, hours = 48): string {
  if (!createdAt) return '';
  const expires = new Date(createdAt).getTime() + hours * 3600 * 1000;
  const ms = expires - Date.now();
  if (ms <= 0) return 'Expired';
  const h = Math.floor(ms / 3600000);
  if (h >= 1) return `${h}h remaining`;
  const m = Math.floor(ms / 60000);
  return `${m}m remaining`;
}

export default function WebJoinRequestsScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<'incoming' | 'outgoing'>('incoming');
  const [summary, setSummary] = useState<G1Group | null>(null);
  const route = useRoute<any>();
  const focusId = cleanRouteId(route?.params?.id) || cleanRouteId(route?.params?.groupId);
  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const myGroups = await getMyGroups(user.id);
      const adminGroups = (myGroups || []).filter((g: any) =>
        (g.members || []).some((m: any) => m.user_id === user.id && (m.role === 'admin' || m.role === 'leader'))
      );
      const focus = adminGroups.find((g: any) => g.id === focusId) || adminGroups[0];
      setSummary(focus ? fromGroupRow(focus) : null);
      const all: any[] = [];
      for (const g of adminGroups) {
        try {
          const reqs = await getGroupRequests(g.id, 'preformed');
          for (const r of reqs || []) all.push({ ...r, _groupName: g.name });
        } catch { /* skip group on error */ }
      }
      setRequests(all);
    } catch (e: any) {
      notify(e?.message || 'Could not load requests');
    } finally {
      setLoading(false);
    }
  }, [user?.id, focusId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onDecide = async (r: any, d: 'approve' | 'decline') => {
    if (!user) return;
    setBusy(r.id);
    try {
      await decideOnRequest(user.id, r.id, d);
      setRequests((cur) => cur.filter((x) => x.id !== r.id));
      notify(d === 'approve' ? `Approved ${displayNameOf(r.requester || r.user, 'request')}` : `Declined ${displayNameOf(r.requester || r.user, 'request')}`);
    } catch (e: any) {
      notify(e?.message || 'Could not record decision');
    } finally {
      setBusy(null);
    }
  };

  return (
    <WebPage>
      <ScrollView
        style={{ flex: 1, backgroundColor: G1.canvas }}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 24, paddingBottom: 40, alignSelf: 'center', width: '100%', maxWidth: 760 }}
      >
        <Pressable onPress={back} style={s.back}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Feather name="arrow-left" size={14} color={C.ink2} />
            <Text style={{ color: C.ink2, fontSize: 14 }}>Back</Text>
          </View>
        </Pressable>
        <Text style={s.pageTitle}>Join requests</Text>
        {summary ? <LiveG1Card group={summary} variant="summary" withFit={false} heroHeight={200} style={{ marginBottom: 16 }} onOpen={() => navigation.navigate('WebRoommateGroupDetail', { id: summary.id, groupId: summary.id })} /> : null}
        <G1RequestTabs tab={tab} onTab={setTab} incoming={requests.length} />

        {tab === 'outgoing' ? <G1OutgoingRequests userId={user?.id} onError={notify} /> : loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : requests.length === 0 ? (
          <View style={[s.card, { alignItems: 'center', paddingVertical: 32 }]}>
            <Feather name="inbox" size={28} color={C.ink3} />
            <Text style={{ marginTop: 12, fontWeight: '700', color: C.ink }}>No pending requests</Text>
            <Text style={{ marginTop: 4, color: C.ink2, fontSize: 14, textAlign: 'center' }}>Requests to join your groups will appear here.</Text>
          </View>
        ) : (
          requests.map((r) => (
            <G1RequestCard key={r.id} r={r} viewer={user} subtitle={`For ${r._groupName || 'your group'}`} remaining={timeRemaining(r.created_at)} busy={busy === r.id}
              onDecide={(d) => onDecide(r, d)} onProfile={(m) => navigation.navigate('WebRoommateDetail', { userId: m.id })} />
          ))
        )}
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  back: { marginBottom: 8, minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  pageTitle: { fontSize: 24, fontWeight: '800', color: G1.ink, marginBottom: 16 },

  card: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: R.lg, padding: 16, marginBottom: 14 },

  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  photo: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  photoText: { color: '#fff', fontWeight: '700', fontSize: 20 },
  name: { fontSize: 17, fontWeight: '700', color: C.ink },
  detail: { fontSize: 14, color: C.ink2, marginTop: 2 },
  timeRemaining: { fontSize: 14, color: C.ink3 },

  compatRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  compatText: { fontSize: 14, fontWeight: '700' },

  messageBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: C.bg2, borderRadius: 10, padding: 12, marginBottom: 10 },
  messageText: { fontSize: 14, color: C.ink, lineHeight: 21, fontStyle: 'italic', flex: 1 },

  actionRow: { flexDirection: 'row', gap: 10 },
  declineBtn: { flex: 1, paddingVertical: 12, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: 'transparent', alignItems: 'center' },
  declineText: { color: C.ink2, fontSize: 15, fontWeight: '600' },
  approveBtn: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  approveText: { color: '#fff', fontSize: 15, fontWeight: '800' },
});
