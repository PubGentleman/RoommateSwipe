import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getMyPendingInvites, respondToInvite, joinGroupByCode, getGroup } from '../../services/groupService';
import { getMyGroupsForActions, inviteToGroup, suggestMember } from '../../services/groupInviteService';
import { getMatchedRoommates, getGroupInviteState, type MatchedRoommate } from '../../services/matchedRoommateInviteService';
import { pickerGroups, pickerRowState, type PickerGroup } from '../../utils/matchedRoommatePicker';
import { safeInitials } from '../../utils/displayName';
import { B5Page } from '../../components/groups/batch5/Batch5Page';
import {
  B5, B5Avatar, B5Badge, B5Button, B5ButtonRow, B5Card, B5Chip, B5Chips, B5Flex, B5H2, B5H3, B5Input, B5MemberRow, B5Muted, B5RowBetween, B5RowStart, B5SectionLabel, B5Strong,
} from '../../components/groups/batch5/Batch5UI';

/** R13 — Group invite, send & receive (Batch 5). */
export default function WebGroupInviteScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();

  const inviteId: string | undefined = route.params?.inviteId;
  const code: string | undefined = route.params?.code;
  const routeGroupId: string | undefined = route.params?.groupId;

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [invite, setInvite] = useState<any>(null);
  const [otherInvites, setOtherInvites] = useState<any[]>([]);

  const [mates, setMates] = useState<MatchedRoommate[]>([]);
  const [myGroups, setMyGroups] = useState<PickerGroup[]>([]);
  const [targetGroup, setTargetGroup] = useState<string | null>(routeGroupId || null);
  const [groupName, setGroupName] = useState<string>('');
  const [groupState, setGroupState] = useState<{ memberIds: Set<string>; invitedIds: Set<string> }>({ memberIds: new Set(), invitedIds: new Set() });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<Record<string, 'invited' | 'suggested'>>({});
  const [query, setQuery] = useState('');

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

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    Promise.all([
      getMatchedRoommates(user.id).catch(() => [] as MatchedRoommate[]),
      getMyGroupsForActions(user.id).catch(() => []),
    ]).then(([list, groups]) => {
      if (cancelled) return;
      setMates(list || []);
      const pg = pickerGroups(groups as any, user.id);
      setMyGroups(pg);
      setTargetGroup((cur) => cur || routeGroupId || (pg.length ? pg[0].id : null));
    });
    return () => { cancelled = true; };
  }, [user?.id, routeGroupId]);

  useEffect(() => {
    if (!targetGroup) return;
    let cancelled = false;
    getGroupInviteState(targetGroup).then((st) => { if (!cancelled) setGroupState(st); }).catch(() => {});
    getGroup(targetGroup).then((g: any) => { if (!cancelled && g?.name) setGroupName(g.name); }).catch(() => {});
    return () => { cancelled = true; };
  }, [targetGroup]);

  const targetIsAdmin = !!targetGroup && (myGroups.find((g) => g.id === targetGroup)?.isAdmin ?? !!routeGroupId);

  const onPickMate = async (mate: MatchedRoommate) => {
    if (!targetGroup || busyId) return;
    setBusyId(mate.id);
    try {
      if (targetIsAdmin) {
        await inviteToGroup(targetGroup, mate.id);
        setSentIds((cur) => ({ ...cur, [mate.id]: 'invited' }));
        notify(`Invite sent to ${mate.name}`);
      } else {
        await suggestMember(targetGroup, mate.id);
        setSentIds((cur) => ({ ...cur, [mate.id]: 'suggested' }));
        notify(`Suggested ${mate.name} to the group admin`);
      }
    } catch (e: any) {
      notify(e?.message || 'Could not send the invite');
    } finally {
      setBusyId(null);
    }
  };

  const onAccept = async () => {
    if (!user) { notify('Please log in'); return; }
    setBusy(true);
    try {
      if (code && !invite) {
        const result = await joinGroupByCode(user.id, code);
        notify(`Joined ${result.groupName}`);
        navigation.navigate('WebMyGroup' as any, { groupId: result.groupId });
        return;
      }
      if (invite) {
        await respondToInvite(user.id, invite.id, 'accepted');
        notify(`Joined ${invite.groupName}`);
        navigation.navigate('WebMyGroup' as any, { groupId: invite.groupId });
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
      await load();
    } catch (e: any) {
      notify(e?.message || 'Could not decline');
    } finally {
      setBusy(false);
    }
  };

  const shownMates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? mates.filter((m) => String(m.name || '').toLowerCase().includes(q)) : mates;
  }, [mates, query]);

  if (loading) {
    return (
      <B5Page subTitle="Group invites" desktopTitle="Group invites">
        <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={B5.coral} /></View>
      </B5Page>
    );
  }

  const pending = invite || code ? (
    <B5Card testID="group-invite-pending">
      <B5RowBetween>
        <B5SectionLabel>Pending invite</B5SectionLabel>
        <B5Badge label="New" tone="coral" />
      </B5RowBetween>
      <B5H2>{`You've been invited to ${invite?.groupName || 'a group'}`}</B5H2>
      <B5Muted>{[invite?.invitedByName ? `${invite.invitedByName} invited you` : null, invite?.listingTitle || null, code ? 'Code: ' + code : null].filter(Boolean).join(' · ')}</B5Muted>
      <B5ButtonRow>
        <B5Flex><B5Button label={busy ? 'Joining…' : 'Accept invite'} onPress={onAccept} disabled={busy} full /></B5Flex>
        {invite ? <B5Flex><B5Button label="Decline" variant="outline" onPress={onDecline} disabled={busy} full /></B5Flex> : null}
      </B5ButtonRow>
      {otherInvites.length > 0 ? (
        <View style={{ gap: 8 }}>
          <B5SectionLabel>Other invites</B5SectionLabel>
          {otherInvites.map((i) => (
            <Pressable key={i.id} onPress={() => navigation.setParams({ inviteId: i.id } as any)} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
              <B5Strong>{i.groupName}</B5Strong>
            </Pressable>
          ))}
        </View>
      ) : null}
    </B5Card>
  ) : (
    <B5Card testID="group-invite-empty" style={{ alignItems: 'center' }}>
      <B5H3>No pending invites — You're all caught up.</B5H3>
    </B5Card>
  );

  const send = targetGroup ? (
    <B5Card testID="matched-roommate-picker">
      <B5H2>{groupName ? `Invite renters to ${groupName}` : 'Invite renters'}</B5H2>
      {!routeGroupId && myGroups.length > 1 ? (
        <B5Chips>
          {myGroups.map((g) => <B5Chip key={g.id} label={g.name} active={targetGroup === g.id} onPress={() => setTargetGroup(g.id)} />)}
        </B5Chips>
      ) : null}
      <B5Input value={query} onChangeText={setQuery} placeholder="Search Rhome renters by name or area" accessibilityLabel="Search Rhome renters by name or area" />
      {shownMates.length === 0 ? (
        <B5Muted>No matched roommates yet. When you match with someone in Roommates, they'll show up here.</B5Muted>
      ) : shownMates.map((m, i) => {
        const sent = sentIds[m.id];
        const state = sent ? 'invited' : pickerRowState({ inGroup: groupState.memberIds.has(m.id), invited: groupState.invitedIds.has(m.id), isAdmin: targetIsAdmin });
        const label = sent === 'suggested' ? 'Suggested' : state === 'invited' ? 'Invited' : state === 'in_group' ? 'In group' : state === 'suggest' ? 'Suggest' : 'Invite';
        const actionable = (state === 'invite' || state === 'suggest') && busyId !== m.id;
        return (
          <B5MemberRow key={m.id} last={i === shownMates.length - 1} testID={'matched-roommate-' + m.id}>
            <B5RowStart style={{ flex: 1, minWidth: 0 }}>
              <B5Avatar initials={safeInitials(m.name)} tone={(i % 3) as any} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <B5Strong numberOfLines={1}>{m.name}</B5Strong>
              </View>
            </B5RowStart>
            {actionable ? (
              <B5Button label={label} onPress={() => onPickMate(m)} />
            ) : state === 'in_group' ? (
              <B5Badge label="In group" tone="ok" />
            ) : (
              <B5Badge label={busyId === m.id ? 'Sending…' : label} tone="neutral" />
            )}
          </B5MemberRow>
        );
      })}
    </B5Card>
  ) : null;

  return (
    <B5Page subTitle="Group invites" desktopTitle="Group invites" testID="group-invites">
      <View style={{ gap: 14, width: '100%', maxWidth: 720 }}>
        {pending}
        {send}
      </View>
    </B5Page>
  );
}
