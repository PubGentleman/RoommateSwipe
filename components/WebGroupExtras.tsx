/**
 * Group page extras for members (web): apartment suggestions + swipe links, host invites for the group (admins answer, draft 95),
 * and people who liked the group (admins like back / dismiss; draft 94 notifies the liker on like-back).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, Badge, Button } from '../screens/web/_shell';
import { notify } from '../screens/web/_actions';
import { supabase } from '../lib/supabase';
import { listMyGroupInvites, respondToGroupInvite, type GroupInviteRow } from '../services/groupFeaturesService';
import { adminLikeBack, dismissGroupLiker } from '../services/groupService';
import { displayNameOf } from '../utils/displayName';

type Liker = { userId: string; name: string; likedBack: boolean };

export default function WebGroupExtras({ groupId, isAdmin }: { groupId: string; isAdmin: boolean }) {
  const navigation = useNavigation<any>();
  const [invites, setInvites] = useState<GroupInviteRow[]>([]);
  const [likers, setLikers] = useState<Liker[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const inv = await listMyGroupInvites();
      setInvites(inv.rows.filter((r) => r.direction === 'received' && r.groupId === groupId));
    } catch {}
    if (isAdmin) {
      const { data } = await supabase
        .from('group_likes')
        .select('user_id, admin_liked_back, user:users!group_likes_user_id_fkey(display_name)')
        .eq('group_id', groupId).eq('dismissed', false).order('created_at', { ascending: false });
      setLikers((data || []).map((r: any) => ({ userId: r.user_id, name: displayNameOf(r.user, 'A renter'), likedBack: !!r.admin_liked_back })));
    }
  }, [groupId, isAdmin]);
  useEffect(() => { load(); }, [load]);

  const answer = async (r: GroupInviteRow, accept: boolean) => {
    setBusy(true);
    try {
      const res = await respondToGroupInvite(r.id, accept);
      notify(accept ? 'Accepted. A chat with the host is open.' : 'Declined');
      if (accept && res.inquiryGroupId) navigation.navigate('WebGroupInfo' as any, { id: res.inquiryGroupId });
      await load();
    } catch (e: any) { notify(e?.message || 'Could not answer'); } finally { setBusy(false); }
  };
  const likeBack = async (l: Liker) => {
    setBusy(true);
    try { await adminLikeBack(groupId, l.userId); notify(`${l.name} can join now`); await load(); }
    catch (e: any) { notify(e?.message || 'Could not like back'); } finally { setBusy(false); }
  };
  const dismiss = async (l: Liker) => {
    setBusy(true);
    try { await dismissGroupLiker(groupId, l.userId); await load(); } catch (e: any) { notify(e?.message || 'Could not dismiss'); } finally { setBusy(false); }
  };

  return (
    <View style={{ marginBottom: 16 }}>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <Button label="Apartment suggestions" onPress={() => navigation.navigate('WebGroupApartmentSuggestions' as any, { id: groupId })} />
        <Button label="Swipe other groups" variant="outline" onPress={() => navigation.navigate('WebGroupSwipe' as any)} />
      </View>
      {invites.length > 0 ? (
        <View style={s.box}>
          <Text style={s.label}>HOST INVITES</Text>
          {invites.map((r) => (
            <View key={r.id} style={s.row}>
              <View style={{ flex: 1 }}>
                <Text style={s.title}>{r.listingTitle || 'A listing'}{r.neighborhood ? ` · ${r.neighborhood}` : ''}{r.rent ? ` · $${r.rent.toLocaleString()}` : ''}</Text>
                {r.note ? <Text style={s.sub}>“{r.note}”</Text> : null}
                <Text style={s.sub}>{r.status === 'accepted' ? 'Accepted' : `Expires ${new Date(r.expiresAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`}</Text>
              </View>
              {r.canRespond ? (
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Button label="Accept" size="sm" onPress={() => answer(r, true)} disabled={busy} />
                  <Button label="Decline" size="sm" variant="ghost" onPress={() => answer(r, false)} disabled={busy} />
                </View>
              ) : r.status === 'accepted' && r.inquiryGroupId ? (
                <Button label="Open chat" size="sm" variant="outline" onPress={() => navigation.navigate('WebGroupInfo' as any, { id: r.inquiryGroupId })} />
              ) : <Badge variant="neutral">Admin decides</Badge>}
            </View>
          ))}
        </View>
      ) : null}
      {isAdmin && likers.length > 0 ? (
        <View style={s.box}>
          <Text style={s.label}>PEOPLE WHO LIKED THIS GROUP ({likers.length})</Text>
          {likers.map((l) => (
            <View key={l.userId} style={s.row}>
              <Text style={[s.title, { flex: 1 }]}>{l.name}</Text>
              {l.likedBack ? <Badge variant="success">Liked back</Badge> : (
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Button label="Like back" size="sm" onPress={() => likeBack(l)} disabled={busy} />
                  <Button label="Dismiss" size="sm" variant="ghost" onPress={() => dismiss(l)} disabled={busy} />
                </View>
              )}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  box: { backgroundColor: C.bg, borderRadius: 14, borderWidth: 1, borderColor: C.line, padding: 14, marginBottom: 12 },
  label: { fontSize: 12, fontWeight: '800', color: C.ink3, letterSpacing: 0.5, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  title: { fontSize: 14, fontWeight: '700', color: C.ink },
  sub: { fontSize: 12, color: C.ink3, marginTop: 2 },
});
