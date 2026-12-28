import { WAVE2_D3 } from '../../theme/wave2D3';
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, ActivityIndicator, useWindowDimensions } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, Card, Avatar, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getMyGroups, getGroupMembers, leaveGroup, getInviteCode, regenerateInviteCode, groupSupportsInviteCode } from '../../services/groupService';
import { listGroupInvites } from '../../services/groupInviteService';
import { displayNameOf, safeInitials } from '../../utils/displayName';
import { formatGroupBudget } from '../../utils/groupBudget';
import { groupInfoParams } from '../../utils/groupAdmin';
import { goToGroupsAfterLeave } from '../../utils/groupLeaveNavigation';

import { palette } from '../../constants/tokens';
const GRADS: [string, string][] = [
  [palette.coral, '#FFA500'], ['#15803D', '#166534'],
  [palette.amber, palette.coral], ['#15803D', '#3ECF8E'],
];

function initialsOf(name?: string | null) {
  return safeInitials(name);
}

function fmtMoveInDate(v: any): string {
  if (!v) return 'Flexible';
  // Date-only strings are UTC midnight; formatting them in local time moves them to the previous day in the US.
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(v);
  if (isNaN(d.getTime())) return 'Flexible';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function fmtMoveIn(v: any): string {
  const formatted = fmtMoveInDate(v);
  return formatted === 'Flexible' ? 'Flexible' : `Move-in ${formatted}`;
}

const fmtBudget = formatGroupBudget;

export default function WebMyGroupScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const targetGroupId: string | undefined = route?.params?.groupId;
  const newlyCreated: boolean = !!route?.params?.newlyCreated;
  const [copiedLink, setCopiedLink] = useState(false);
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const isNarrow = width < 520;
  const [tab, setTab] = useState<'overview' | 'members'>('overview');
  const [group, setGroup] = useState<any>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [pendingInvites, setPendingInvites] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [generatingCode, setGeneratingCode] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const ensureInviteCode = useCallback(async (groupId: string, forceRegen = false) => {
    setGeneratingCode(true);
    try {
      const code = forceRegen ? await regenerateInviteCode(groupId) : await getInviteCode(groupId);
      setGroup((cur: any) => (cur && cur.id === groupId ? { ...cur, invite_code: code } : cur));
      if (forceRegen) notify('Invite link created!');
    } catch (e: any) {
      if (forceRegen) notify(e?.message || 'Could not generate invite link');
    } finally {
      setGeneratingCode(false);
    }
  }, []);

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    setLoadError(null);
    try {
      const groups = await getMyGroups(user.id);
      const list = groups || [];
      const picked = (targetGroupId && list.find((g: any) => g.id === targetGroupId)) || list[0];
      setGroup(picked || null);
      if (picked?.id) {
        const [m, invs] = await Promise.all([
          getGroupMembers(picked.id),
          listGroupInvites(picked.id).catch(() => []),
        ]);
        setMembers(m || []);
        setPendingInvites((invs || []).filter((x: any) => x.status === 'pending'));
        const me = (m || []).find((x: any) => x.user_id === user.id);
        const viewerIsAdmin = String(me?.role || '') === 'admin' || String(me?.role || '') === 'leader' || picked.created_by === user.id;
        if (viewerIsAdmin && !picked.invite_code && groupSupportsInviteCode(picked)) {
          void getInviteCode(picked.id)
            .then((code) => { if (code) setGroup((cur: any) => (cur && cur.id === picked.id ? { ...cur, invite_code: code } : cur)); })
            .catch(() => { /* show Generate invite link button */ });
        }
      } else {
        setMembers([]);
        setPendingInvites([]);
      }
    } catch (e: any) {
      const msg = e?.message || 'Could not load your group. Please try again.';
      setLoadError(msg);
      notify(msg);
    } finally {
      setLoading(false);
    }
  }, [user?.id, targetGroupId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onLeave = async () => {
    if (!user || !group) return;
    if (!(await confirmAction(`Leave ${group.name}?`))) return;
    setLeaving(true);
    try {
      await leaveGroup(user.id, group.id);
      notify(`Left ${group.name}`);
      setGroup(null);
      setMembers([]);
      setPendingInvites([]);
      // Leave-group glitch fix: go back to the Groups tab (which reloads My groups + Discover) instead of leaving the
      // stale "You're not in a group yet" My Group page with the old groupId still in the URL.
      goToGroupsAfterLeave(navigation);
    } catch (e: any) {
      if (e?.message === 'PROMOTE_REQUIRED') {
        // Pass 21 (P1-1): send the admin to the promote-admin screen instead of leaving them stuck.
        notify("You're the group admin. Choose another member to be admin before you leave.");
        try { navigation.navigate('WebPromoteAdmin' as any, { id: group.id, groupId: group.id }); } catch { /* no-op */ }
      } else {
        notify(e?.message || 'Could not leave group');
      }
    } finally {
      setLeaving(false);
    }
  };

  if (loading) {
    return (
      <WebPage bg={WAVE2_D3.canvas}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 64 }}>
          <ActivityIndicator color={C.primary} />
        </View>
      </WebPage>
    );
  }

  if (loadError && !group) {
    return (
      <WebPage bg={WAVE2_D3.canvas}>
        <ScrollView contentContainerStyle={{ padding: 48, alignItems: 'center' }} testID="my-group-load-error">
          <Feather name="alert-circle" size={32} color="#B91C1C" />
          <Text style={{ marginTop: 12, fontWeight: '700', color: C.ink, fontSize: 16 }}>Couldn't load your group</Text>
          <Sub style={{ marginTop: 4, textAlign: 'center', maxWidth: 420 }}>{loadError}</Sub>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
            <Button label="Try again" onPress={load} />
          </View>
        </ScrollView>
      </WebPage>
    );
  }

  if (!group) {
    return (
      <WebPage bg={WAVE2_D3.canvas}>
        <ScrollView contentContainerStyle={{ paddingVertical: 48, paddingHorizontal: 16, alignItems: 'center' }}>
          <Feather name="users" size={32} color={C.ink3} />
          <Text style={{ marginTop: 12, fontWeight: '700', color: C.ink, fontSize: 16 }}>You're not in a group yet</Text>
          <Sub style={{ marginTop: 4, textAlign: 'center' }}>Create a group or join an open one to get started.</Sub>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', maxWidth: '100%', gap: 8, marginTop: 16 }}>
            <Button label="+ Create group" onPress={() => navigation.navigate('WebGroupSetup' as any)} />
            <Button label="I have an invite code" variant="outline" onPress={() => navigation.navigate('WebAcceptGroupInvite' as any)} />
            <Button label="Browse open groups" variant="outline" onPress={() => navigation.navigate('WebOpenGroups' as any)} />
          </View>
        </ScrollView>
      </WebPage>
    );
  }

  const loc = [group.city, group.state].filter(Boolean).join(', ');
  const myMember = members.find((x: any) => (x.userId || x.user_id || x.user?.id) === user?.id);
  const isAdmin = myMember?.role === 'admin' || myMember?.role === 'leader' || group.created_by === user?.id;

  return (
    <WebPage bg={WAVE2_D3.canvas}>
      <ScrollView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ padding: isNarrow ? 16 : 24, maxWidth: 1080, width: '100%', alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
          <View style={{ flexShrink: 1, minWidth: 0 }}>
            <Text style={{ fontSize: 14, color: C.ink3 }}>Your active group</Text>
            <H2>{group.name}</H2>
            <Sub>{[loc, fmtBudget(group), fmtMoveIn(group.move_in_date)].filter(Boolean).join(' · ')}</Sub>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Button label="Open chat" variant="outline" onPress={() => navigation.navigate('WebMessages' as any, { groupId: group.id })} />
            <Button label="Invite" onPress={() => navigation.navigate('WebInviteRoommates' as any, { groupId: group.id })} />
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 6, marginBottom: 16 }}>
          {(['overview', 'members'] as const).map((t) => (
            <Pressable key={t} style={[s.tab, tab === t && s.tabActive]} onPress={() => setTab(t)}>
              <Text style={[s.tabText, tab === t && s.tabTextActive]}>{t === 'overview' ? 'Overview' : `Members (${members.length})${pendingInvites.length ? ` · ${pendingInvites.length} pending` : ''}`}</Text>
            </Pressable>
          ))}
        </View>

        {tab === 'members' ? (
        <View testID="my-group-members-panel"><Card style={{ marginBottom: 16 }}>
          <H3>Members ({members.length})</H3>
          <View style={{ flexDirection: 'row', gap: 12, marginTop: 12, flexWrap: 'wrap' }}>
            {members.map((m, i) => {
              const name = displayNameOf(m.user, '') || (m.user_id === user?.id ? 'You' : 'Member');
              const isMe = m.user_id === user?.id;
              return (
                <View key={m.user_id || i} style={{ alignItems: 'center', width: 96 }}>
                  <Avatar initials={initialsOf(isMe ? 'You' : name)} size={56} gradient={GRADS[i % GRADS.length]} />
                  <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink, marginTop: 6 }}>{isMe ? 'You' : name}</Text>
                  <Text style={{ fontSize: 14, color: C.ink3 }}>{m.role === 'admin' || m.role === 'leader' ? 'Admin' : 'Member'}</Text>
                </View>
              );
            })}
            <Pressable style={s.addMember} onPress={() => navigation.navigate('WebInviteRoommates' as any, { groupId: group.id })}>
              <Feather name="plus" size={22} color={C.ink3} />
              <Text style={{ fontSize: 14, color: C.ink3, marginTop: 4 }}>Invite</Text>
            </Pressable>
          </View>
          {pendingInvites.length > 0 ? (
            <View style={{ marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: C.lineLight }} testID="my-group-pending-invites">
              <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink3 }}>
                {pendingInvites.length} pending {pendingInvites.length === 1 ? 'invite' : 'invites'}: {pendingInvites.map((inv: any) => inv.invitee_name || 'Member').join(', ')}
              </Text>
            </View>
          ) : null}
        </Card></View>
        ) : (
        <View testID="my-group-overview-panel"><Card style={{ marginBottom: 16 }}>
          <H3>Group summary</H3>
          <Sub style={{ marginTop: 6 }}>
            {members.length} {members.length === 1 ? 'member' : 'members'}
            {pendingInvites.length > 0 ? ` · ${pendingInvites.length} pending ${pendingInvites.length === 1 ? 'invite' : 'invites'}` : ''}
            {group.move_in_date ? ` · Target move-in: ${fmtMoveInDate(group.move_in_date)}` : ''}
          </Sub>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
            <Button label={`View members (${members.length})`} variant="outline" onPress={() => setTab('members')} />
            <Button label="Apartment shortlist" variant="outline" onPress={() => navigation.navigate('WebGroupApartmentSuggestions' as any, { id: group.id, groupId: group.id })} />
          </View>
        </Card></View>
        )}

        {group.invite_code ? (
          <Card style={{ marginBottom: 16, borderColor: newlyCreated ? '#111111' : C.line, backgroundColor: newlyCreated ? '#FFF9E8' : C.bg }}>
            <H3>{newlyCreated ? 'Share your group invite link' : 'Invite friends to join'}</H3>
            <Sub style={{ marginTop: 4 }}>
              Send this link so your friends can sign up and land straight in your group.
            </Sub>
            <View style={{ marginTop: 10, flexDirection: 'row', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <View style={{ flex: 1, minWidth: 220, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: C.line, backgroundColor: '#FFFFFF' }}>
                <Text selectable numberOfLines={1} style={{ fontSize: 14, fontWeight: '600', color: C.ink }} testID="my-group-invite-link">
                  {`${typeof window !== 'undefined' && window.location?.origin ? window.location.origin : 'https://rhomeapp.io'}/groups/accept?code=${encodeURIComponent(group.invite_code)}`}
                </Text>
              </View>
              <Button
                label={copiedLink ? 'Copied!' : 'Copy link'}
                onPress={() => {
                  const origin = typeof window !== 'undefined' && window.location?.origin ? window.location.origin : 'https://rhomeapp.io';
                  const url = `${origin}/groups/accept?code=${encodeURIComponent(group.invite_code)}`;
                  try {
                    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                      void navigator.clipboard.writeText(url);
                    }
                  } catch { /* ignore */ }
                  setCopiedLink(true);
                  notify('Invite link copied!');
                  setTimeout(() => setCopiedLink(false), 2000);
                }}
              />
            </View>
          </Card>
        ) : isAdmin && groupSupportsInviteCode(group) ? (
          <View testID="my-group-generate-invite-card">
            <Card style={{ marginBottom: 16 }}>
              <H3>Invite friends to join</H3>
              <Sub style={{ marginTop: 4 }}>
                Generate a shareable link so your friends can sign up and land straight in your group.
              </Sub>
              <View style={{ marginTop: 12, alignSelf: 'flex-start' }}>
                <Button
                  label={generatingCode ? 'Generating…' : 'Generate invite link'}
                  onPress={() => { void ensureInviteCode(group.id, true); }}
                  disabled={generatingCode}
                />
              </View>
            </Card>
          </View>
        ) : null}

        {tab === 'overview' ? (
        <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>
          <Card style={{ flex: 1, minWidth: 260 }}>
            <H3>Find a place together</H3>
            <Sub style={{ marginTop: 6 }}>Browse listings as a group and shortlist your favorites.</Sub>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
              <Button label="Browse listings" onPress={() => navigation.navigate('WebExplore' as any)} />
              <Button label="Saved" variant="outline" onPress={() => navigation.navigate('WebSavedListings' as any)} />
            </View>
          </Card>

          <Card style={{ flex: 1, minWidth: 260 }}>
            <H3>Group settings</H3>
            <Sub style={{ marginTop: 6 }}>Manage members, invites, and visibility.</Sub>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              <Button label="Open group page" variant="outline" onPress={() => navigation.navigate('WebGroupInfo' as any, groupInfoParams(group.id))} />
              {isAdmin && members.filter((m: any) => { const id = m.userId || m.user_id || m.user?.id; return !!id && id !== user?.id && !(m.isHost || m.is_host); }).length > 0 ? (
                <Button
                  label="Transfer admin"
                  variant="outline"
                  onPress={() => { try { navigation.navigate('WebPromoteAdmin' as any, { id: group.id, groupId: group.id }); } catch { /* no-op */ } }}
                />
              ) : null}
              <Button
                label={leaving ? 'Leaving…' : isAdmin && members.length <= 1 ? 'Dissolve group' : 'Leave group'}
                variant="danger"
                icon="log-out"
                onPress={onLeave}
                disabled={leaving}
                style={{ backgroundColor: '#B91C1C', borderColor: '#B91C1C', borderWidth: 1 }}
              />
            </View>
          </Card>
        </View>
        ) : null}
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  tab: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  tabActive: { backgroundColor: C.primaryLight },
  tabText: { fontSize: 14, fontWeight: '600', color: C.ink3 },
  tabTextActive: { color: C.primaryDark },
  addMember: { width: 96, height: 96, borderRadius: R.md, borderWidth: 1, borderColor: C.line, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
});
