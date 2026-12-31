import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { getMyGroups, getGroupMembers, getGroupLikers } from '../../services/groupService';
import { groupInfoParams } from '../../utils/groupAdmin';
import { GroupCard } from '../../components/deck/UnifiedCards';
import { b5GroupSummary } from '../../components/groups/batch5/groupSummary';
import { B5Page, B5TwoCol } from '../../components/groups/batch5/Batch5Page';
import {
  B5, B5Badge, B5Button, B5ButtonRow, B5Card, B5Divider, B5Flex, B5H3, B5Link, B5Muted, B5RowBetween, B5Strong,
} from '../../components/groups/batch5/Batch5UI';

/** R06 — My Group (Batch 5). */
export default function WebMyGroupScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const targetGroupId: string | undefined = route?.params?.groupId;
  const { user } = useAuth();
  const [group, setGroup] = useState<any>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [interested, setInterested] = useState(0);
  const [shortlistCount, setShortlistCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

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
        const m = await getGroupMembers(picked.id);
        setMembers(m || []);
        getGroupLikers(picked.id).then((l) => setInterested((l || []).length)).catch(() => setInterested(0));
        try {
          const { getShortlistWithVotes } = require('../../services/groupVotingService');
          const sl = await getShortlistWithVotes(picked.id, user.id);
          setShortlistCount(Array.isArray(sl) ? sl.length : null);
        } catch { setShortlistCount(null); }
      } else {
        setMembers([]);
      }
    } catch (e: any) {
      setLoadError(e?.message || 'Could not load your group. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [user?.id, targetGroupId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const go = (routeName: string, params?: any) => { try { navigation.navigate(routeName as any, params); } catch { /* no-op */ } };

  if (loading) {
    return (
      <B5Page subTitle="My Group" desktopTitle="My Group" testID="my-group-loading">
        <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={B5.coral} /></View>
      </B5Page>
    );
  }

  if (loadError && !group) {
    return (
      <B5Page subTitle="My Group" desktopTitle="My Group" testID="my-group-load-error">
        <B5Card>
          <B5Strong>Couldn't load your group</B5Strong>
          <B5Muted>{loadError}</B5Muted>
          <B5Button label="Try again" onPress={load} />
        </B5Card>
      </B5Page>
    );
  }

  if (!group) {
    return (
      <B5Page subTitle="My Group" desktopTitle="My Group" testID="my-group-empty">
        <B5Card style={{ alignItems: 'center', padding: 32 }}>
          <B5H3>You're not in a group yet</B5H3>
          <B5Muted style={{ textAlign: 'center' }}>Create a group or join an open one to get started.</B5Muted>
          <B5ButtonRow style={{ width: '100%' }}>
            <B5Flex><B5Button label="Create group" onPress={() => go('WebGroupSetup')} full /></B5Flex>
            <B5Flex><B5Button label="Browse open groups" variant="outline" onPress={() => go('WebGroups')} full /></B5Flex>
          </B5ButtonRow>
          <B5Link label="I have an invite code" onPress={() => go('WebAcceptGroupInvite')} />
        </B5Card>
      </B5Page>
    );
  }

  const myMember = members.find((x: any) => (x.userId || x.user_id || x.user?.id) === user?.id);
  const isAdmin = myMember?.role === 'admin' || myMember?.role === 'leader' || group.created_by === user?.id;
  const discoverable = group.is_discoverable ?? group.discoverable;
  const sum = b5GroupSummary({ ...group, members: members.length ? members : group.members }, { discoverable: discoverable == null ? null : !!discoverable });
  const openSpots = sum.openSpots;

  const groupCard = (
    <GroupCard
      role="renter"
      name={sum.name}
      members={[]}
      testID={`group-card-${group.id}`}
      onOpen={() => go('WebGroupInfo', groupInfoParams(group.id))}
      list={{
        subtitle: sum.subtitle,
        badge: isAdmin ? 'Admin' : 'Member',
        members: sum.members,
        filledLabel: sum.filledLabel,
        chips: sum.chips,
        footerLabel: 'View full group profile',
        onFooter: () => go('WebGroupInfo', groupInfoParams(group.id)),
        actions: (
          <B5ButtonRow>
            <B5Flex><B5Button label="Open group chat" onPress={() => go('WebMessages', { groupId: group.id })} full /></B5Flex>
            <B5Flex><B5Button label="Invite friends" variant="outline" onPress={() => go('WebGroupInvite', { groupId: group.id })} full /></B5Flex>
          </B5ButtonRow>
        ),
      }}
    />
  );

  const side = (
    <View style={{ gap: 16 }}>
      <B5Card>
        <B5H3>Find a place together</B5H3>
        <B5Muted>Browse NYC listings as a group, vote on your shortlist, and see apartments matched to your group size and budget.</B5Muted>
        <B5ButtonRow>
          <B5Flex><B5Button label={shortlistCount != null ? `Apartment shortlist (${shortlistCount})` : 'Apartment shortlist'} onPress={() => go('WebApartmentGroup', { groupId: group.id })} full testID="my-group-shortlist" /></B5Flex>
          <B5Flex><B5Button label="Pi suggestions" variant="outline" onPress={() => go('WebGroupApartmentSuggestions', { id: group.id, groupId: group.id })} full testID="my-group-suggestions" /></B5Flex>
        </B5ButtonRow>
      </B5Card>
      <B5Card>
        <Pressable onPress={() => go('WebPromoteAdmin', { id: group.id, groupId: group.id })} accessibilityRole="button" accessibilityLabel="Join requests and members" style={{ minHeight: 44, justifyContent: 'center' }} testID="my-group-requests">
          <B5RowBetween>
            <View style={{ flex: 1, minWidth: 0 }}>
              <B5H3>Join requests & members</B5H3>
              <B5Muted>{`${interested} interested · ${openSpots} open spot${openSpots === 1 ? '' : 's'}`}</B5Muted>
            </View>
            {interested > 0 ? <B5Badge label={String(interested)} tone="coral" /> : null}
          </B5RowBetween>
        </Pressable>
        <B5Divider />
        <Pressable onPress={() => go('WebGroupInfo', groupInfoParams(group.id))} accessibilityRole="button" accessibilityLabel="Group info and settings" style={{ minHeight: 44, justifyContent: 'center' }} testID="my-group-info">
          <B5RowBetween>
            <View style={{ flex: 1, minWidth: 0 }}>
              <B5H3>Group info & settings</B5H3>
              <B5Muted>Manage members, invite link, and host visibility</B5Muted>
            </View>
            <B5Link label="Manage ›" onPress={() => go('WebGroupInfo', groupInfoParams(group.id))} />
          </B5RowBetween>
        </Pressable>
      </B5Card>
    </View>
  );

  return (
    <B5Page subTitle="My Group" desktopTitle="My Group" testID="my-group">
      <B5TwoCol left={groupCard} right={side} />
    </B5Page>
  );
}
