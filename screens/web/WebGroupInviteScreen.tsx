import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getMyPendingInvites, respondToInvite, joinGroupByCode } from '../../services/groupService';

const GREEN = '#22C55E';

export default function WebGroupInviteScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();

  const inviteId: string | undefined = route.params?.inviteId;
  const code: string | undefined = route.params?.code;

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [invite, setInvite] = useState<any>(null);
  const [otherInvites, setOtherInvites] = useState<any[]>([]);

  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const all = await getMyPendingInvites(user.id);
      const matched = inviteId ? (all || []).find((x) => x.id === inviteId) : (all || [])[0];
      setInvite(matched || null);
      setOtherInvites((all || []).filter((x) => x.id !== matched?.id));
    } catch (e: any) {
      notify(e?.message || 'Could not load invites');
    } finally {
      setLoading(false);
    }
  }, [user?.id, inviteId]);

  useEffect(() => { load(); }, [load]);

  const onAccept = async () => {
    if (!user) { notify('Please log in'); return; }
    setBusy(true);
    try {
      if (code && !invite) {
        const result = await joinGroupByCode(user.id, code);
        notify(`Joined ${result.groupName}`);
        navigation.navigate('WebRenterGroupDetail' as any, { groupId: result.groupId });
        return;
      }
      if (invite) {
        await respondToInvite(user.id, invite.id, 'accepted');
        notify(`Joined ${invite.groupName}`);
        navigation.navigate('WebRenterGroupDetail' as any, { groupId: invite.groupId });
      }
    } catch (e: any) {
      notify(e?.message || 'Could not accept invite');
    } finally {
      setBusy(false);
    }
  };

  const onDecline = async () => {
    if (!user || !invite) { back(); return; }
    setBusy(true);
    try {
      await respondToInvite(user.id, invite.id, 'declined');
      notify('Invite declined');
      back();
    } catch (e: any) {
      notify(e?.message || 'Could not decline');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <WebPage>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 64 }}>
          <ActivityIndicator color={C.primary} />
        </View>
      </WebPage>
    );
  }

  if (!invite && !code) {
    return (
      <WebPage>
        <ScrollView contentContainerStyle={{ padding: 48, alignItems: 'center' }}>
          <Feather name="mail" size={32} color={C.ink3} />
          <Text style={{ marginTop: 12, fontSize: 16, fontWeight: '700', color: C.ink }}>No pending invites</Text>
          <Text style={{ marginTop: 4, color: C.ink2, fontSize: 13 }}>You're all caught up.</Text>
          <Pressable onPress={back} style={{ marginTop: 16, paddingVertical: 10, paddingHorizontal: 20, borderRadius: 12, borderWidth: 1, borderColor: C.line }}>
            <Text style={{ color: C.ink2, fontWeight: '700' }}>Back</Text>
          </Pressable>
        </ScrollView>
      </WebPage>
    );
  }

  const groupName = invite?.groupName || 'Group invite';
  const inviterName = invite?.invitedByName || 'Someone';
  const listingTitle = invite?.listingTitle;

  return (
    <WebPage>
      <ScrollView
        style={{ flex: 1, backgroundColor: C.bg2 }}
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 60, paddingBottom: 40, alignSelf: 'center', width: '100%', maxWidth: 480, alignItems: 'center' }}
      >
        <View style={s.logo}>
          <View style={[s.logoDot, { backgroundColor: C.primary }]} />
          <Text style={s.logoText}>Rhome</Text>
        </View>

        <View style={s.card}>
          <View style={s.iconCircle}>
            <Feather name="users" size={28} color={GREEN} />
          </View>
          <Text style={s.headline}>You've been invited!</Text>
          <Text style={[s.groupName, { color: GREEN }]}>{groupName}</Text>
          <Text style={s.lead}>Invited by {inviterName}</Text>

          {listingTitle ? (
            <View style={s.detailRow}>
              <Feather name="home" size={14} color={C.ink2} />
              <Text style={s.detailText}>{listingTitle}</Text>
            </View>
          ) : null}
          {code ? (
            <View style={s.detailRow}>
              <Feather name="key" size={14} color={C.ink2} />
              <Text style={s.detailText}>Code: {code}</Text>
            </View>
          ) : null}
        </View>

        <Pressable
          style={[s.acceptBtn, { backgroundColor: GREEN }, busy && { opacity: 0.7 }]}
          onPress={onAccept}
          disabled={busy}
        >
          <Feather name="check" size={18} color="#fff" />
          <Text style={s.acceptText}>{busy ? 'Joining…' : 'Join group'}</Text>
        </Pressable>
        {invite ? (
          <Pressable style={s.declineBtn} onPress={onDecline} disabled={busy}>
            <Text style={s.declineText}>Decline</Text>
          </Pressable>
        ) : null}

        {otherInvites.length > 0 ? (
          <View style={{ marginTop: 16, width: '100%' }}>
            <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink3, textTransform: 'uppercase', marginBottom: 8 }}>Other invites</Text>
            {otherInvites.map((i) => (
              <Pressable
                key={i.id}
                onPress={() => navigation.setParams({ inviteId: i.id } as any)}
                style={{ padding: 12, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff', marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 8 }}
              >
                <Feather name="mail" size={14} color={C.ink3} />
                <Text style={{ color: C.ink, fontWeight: '700', flex: 1 }}>{i.groupName}</Text>
                <Feather name="chevron-right" size={16} color={C.ink3} />
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  logo: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 24 },
  logoDot: { width: 10, height: 10, borderRadius: 5 },
  logoText: { fontSize: 18, fontWeight: '800', color: C.ink },

  card: { width: '100%', backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: 20, padding: 24, alignItems: 'center', marginBottom: 28 },
  iconCircle: { width: 60, height: 60, borderRadius: 30, backgroundColor: 'rgba(34,197,94,0.12)', alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  headline: { fontSize: 22, fontWeight: '800', color: C.ink, marginBottom: 4, textAlign: 'center' },
  groupName: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
  lead: { fontSize: 13, color: C.ink2, marginBottom: 16 },

  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  detailText: { fontSize: 13, color: C.ink2 },

  acceptBtn: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 16, borderRadius: R.lg, marginBottom: 12 },
  acceptText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  declineBtn: { paddingVertical: 12, alignItems: 'center' },
  declineText: { color: C.ink3, fontSize: 14 },
});
