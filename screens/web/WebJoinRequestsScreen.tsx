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

const GREEN = '#22C55E';
const AMBER = '#F59E0B';

const GRADS: [string, string][] = [
  ['#667EEA', '#764BA2'], ['#F59E0B', '#EF4444'], ['#4ADE80', '#3B82F6'], ['#A855F7', '#FF6B6B'],
];

function initialsOf(name?: string | null) {
  return (name || '?').split(' ').map((p) => p[0]).filter(Boolean).slice(0, 1).join('').toUpperCase() || '?';
}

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

function Avatar({ initial, gradient }: { initial: string; gradient: [string, string] }) {
  return (
    <View
      style={[
        s.photo,
        { backgroundColor: gradient[0] },
        Platform.OS === 'web'
          ? ({ backgroundImage: `linear-gradient(135deg, ${gradient[0]}, ${gradient[1]})` } as any)
          : null,
      ]}
    >
      <Text style={s.photoText}>{initial}</Text>
    </View>
  );
}

export default function WebJoinRequestsScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const myGroups = await getMyGroups(user.id);
      const adminGroups = (myGroups || []).filter((g: any) =>
        (g.members || []).some((m: any) => m.user_id === user.id && (m.role === 'admin' || m.role === 'leader'))
      );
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
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onDecide = async (r: any, d: 'approve' | 'decline') => {
    if (!user) return;
    setBusy(r.id);
    try {
      await decideOnRequest(user.id, r.id, d);
      setRequests((cur) => cur.filter((x) => x.id !== r.id));
      notify(d === 'approve' ? `Approved ${displayNameOf(r.user, 'request')}` : `Declined ${displayNameOf(r.user, 'request')}`);
    } catch (e: any) {
      notify(e?.message || 'Could not record decision');
    } finally {
      setBusy(null);
    }
  };

  return (
    <WebPage>
      <ScrollView
        style={{ flex: 1, backgroundColor: C.bg2 }}
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 32, paddingBottom: 40, alignSelf: 'center', width: '100%', maxWidth: 640 }}
      >
        <Pressable onPress={back} style={s.back}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Feather name="arrow-left" size={14} color={C.ink2} />
            <Text style={{ color: C.ink2, fontSize: 14 }}>Back</Text>
          </View>
        </Pressable>
        <Text style={s.pageTitle}>Join Requests</Text>

        {loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : requests.length === 0 ? (
          <View style={[s.card, { alignItems: 'center', paddingVertical: 32 }]}>
            <Feather name="inbox" size={28} color={C.ink3} />
            <Text style={{ marginTop: 12, fontWeight: '700', color: C.ink }}>No pending requests</Text>
            <Text style={{ marginTop: 4, color: C.ink2, fontSize: 13, textAlign: 'center' }}>Requests to join your groups will appear here.</Text>
          </View>
        ) : (
          requests.map((r, i) => {
            const userInfo = r.user || {};
            const compat = Math.round((r.compatibility_score || r.match_score || 0) * 100) || null;
            return (
              <View key={r.id} style={s.card}>
                <View style={s.header}>
                  <Avatar initial={initialsOf(displayNameOf(userInfo, '')) || '?'} gradient={GRADS[i % GRADS.length]} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.name}>{displayNameOf(userInfo, 'Renter')}</Text>
                    <Text style={s.detail}>For {r._groupName || 'your group'}</Text>
                  </View>
                  <Text style={s.timeRemaining}>{timeRemaining(r.created_at)}</Text>
                </View>

                {r.message ? (
                  <View style={s.messageBox}>
                    <Feather name="message-circle" size={14} color={C.ink3} style={{ marginTop: 2 }} />
                    <Text style={s.messageText}>{r.message}</Text>
                  </View>
                ) : null}

                {compat ? (
                  <View style={s.compatRow}>
                    <Feather name="zap" size={13} color={AMBER} />
                    <Text style={[s.compatText, { color: AMBER }]}>{compat}% compatible</Text>
                  </View>
                ) : null}

                <View style={s.actionRow}>
                  <Pressable style={[s.declineBtn, busy === r.id && { opacity: 0.6 }]} onPress={() => onDecide(r, 'decline')} disabled={busy === r.id}>
                    <Text style={s.declineText}>Decline</Text>
                  </Pressable>
                  <Pressable style={[s.approveBtn, { backgroundColor: GREEN }, busy === r.id && { opacity: 0.6 }]} onPress={() => onDecide(r, 'approve')} disabled={busy === r.id}>
                    <Text style={s.approveText}>{busy === r.id ? 'Saving…' : 'Approve'}</Text>
                  </Pressable>
                </View>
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
  pageTitle: { fontSize: 18, fontWeight: '800', color: C.ink, marginBottom: 20, textAlign: 'center' },

  card: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: R.lg, padding: 16, marginBottom: 14 },

  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  photo: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  photoText: { color: '#fff', fontWeight: '700', fontSize: 20 },
  name: { fontSize: 17, fontWeight: '700', color: C.ink },
  detail: { fontSize: 13, color: C.ink2, marginTop: 2 },
  timeRemaining: { fontSize: 12, color: C.ink3 },

  compatRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  compatText: { fontSize: 13, fontWeight: '700' },

  messageBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: C.bg2, borderRadius: 10, padding: 12, marginBottom: 10 },
  messageText: { fontSize: 14, color: C.ink, lineHeight: 21, fontStyle: 'italic', flex: 1 },

  actionRow: { flexDirection: 'row', gap: 10 },
  declineBtn: { flex: 1, paddingVertical: 12, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: 'transparent', alignItems: 'center' },
  declineText: { color: C.ink2, fontSize: 15, fontWeight: '600' },
  approveBtn: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  approveText: { color: '#fff', fontSize: 15, fontWeight: '800' },
});
