import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ActivityIndicator, Platform, Share } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { G1GroupDetail, type G1Listing } from '../../components/groups/G1GroupDetail';
import { G1Button, type G1Action } from '../../components/groups/G1GroupCard';
import { ReportBlockModal } from '../../components/ReportBlockModal';
import { reportGroup } from '../../services/moderationService';
import { getGroupDetails, getOpenGroupsPublic, joinGroup } from '../../services/groupService';
import { getMyLikedGroupIds, likeGroupServer, unlikeGroupServer } from '../../services/groupFeaturesService';
import { getMyRequests } from '../../services/groupJoinService';
import { clearG1Cache } from '../../services/groupG1Service';
import { useG1Group, useG1Shortlist } from '../../hooks/useG1Group';
import { cleanRouteId } from '../../utils/groupAdmin';
import { G1, fromGroupRow, fromOpenListing, isHostView, isRealUserId, spotsLeft, toMember, type G1Group } from '../../utils/groupG1';
import type { OpenGroupListing } from '../../types/models';

const web = Platform.OS === 'web';
const EMPTY: G1Group = { id: '', name: '', members: [], memberCount: 0, maxMembers: 4, neighborhoods: [], vibes: [] };

export function shareGroupLink(g: G1Group, path = `/group/${g.id}/detail`) {
  const origin = web && typeof window !== 'undefined' ? window.location.origin : 'https://rhomeapp.io';
  const url = `${origin}${path}`;
  const message = `${g.name} on Rhome: ${url}`;
  if (web) {
    const nav: any = typeof navigator !== 'undefined' ? navigator : null;
    if (nav?.share) return nav.share({ title: g.name, url }).then(() => null).catch(() => null);
    if (nav?.clipboard) return nav.clipboard.writeText(url).then(() => 'Group link copied').catch(() => url);
    return Promise.resolve(url);
  }
  return Share.share({ message, url }).then(() => null).catch(() => null);
}

/** Roommate Group Detail for renters, shared by web (WebRoommateGroupDetail) and native (RoommateGroupDetail). */
export function RoommateGroupDetailView({ groupId: forcedId, onJoined }: { groupId?: string; onJoined?: () => void }) {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const { confirm, alert } = useConfirm();
  const listing: OpenGroupListing | undefined = route?.params?.listing;
  const groupId: string = forcedId || cleanRouteId(route?.params?.id) || cleanRouteId(route?.params?.groupId) || listing?.id || '';
  const kind: 'group' | 'preformed' | 'pi_auto' = listing?.groupType === 'preformed' ? 'preformed' : listing?.groupType === 'pi_auto' ? 'pi_auto' : 'group';

  const [base, setBase] = useState<G1Group | null>(null);
  const [isMember, setIsMember] = useState(false);
  const [linked, setLinked] = useState<G1Listing | null>(null);
  const [loading, setLoading] = useState(true);
  const [liked, setLiked] = useState(false);
  const [mutual, setMutual] = useState(false);
  const [pending, setPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState(false);

  const load = useCallback(async () => {
    if (!user?.id || !groupId) { setLoading(false); return; }
    setLoading(true);
    try {
      if (listing && kind !== 'group') {
        setBase(fromOpenListing(listing, user));
        const reqs = await getMyRequests(user.id).catch(() => []);
        setPending(reqs.some((r) => r.status === 'pending' && (r.pi_auto_group_id === groupId || r.preformed_group_id === groupId)));
        return;
      }
      const [d, likes, open] = await Promise.all([
        getGroupDetails(user.id, groupId),
        getMyLikedGroupIds(user.id).catch(() => ({ liked: new Set<string>(), mutual: new Set<string>() })),
        getOpenGroupsPublic().catch(() => []),
      ]);
      const row: any = (open || []).find((o: any) => o.id === groupId) || {};
      const members = (d.members || []).map((m: any) => toMember({ id: m.id, name: m.name, photo: m.photo, role: m.isAdmin ? 'admin' : 'member' }, user));
      const g = fromGroupRow({
        ...row,
        id: d.id, name: d.name, description: d.description,
        member_count: d.memberCount, max_members: d.memberLimit,
        budget_min: d.minBudget ?? row.budget_min,
        city: d.targetNeighborhood || row.city,
        bedrooms: d.linkedListing?.bedrooms, apartmentPrice: d.linkedListing?.rent,
      }, members);
      setBase(g);
      setIsMember(!!d.isMember);
      setLiked(likes.liked.has(groupId));
      setMutual(likes.mutual.has(groupId));
      const l: any = d.linkedListing;
      setLinked(l ? { id: l.id, title: l.title || 'Linked listing', area: l.city, rent: l.rent, photo: l.photos?.[0] || null, note: 'Property linked' } : null);
    } catch {
      setBase(null);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId, user?.id, kind]);
  useEffect(() => { load(); }, [load]);

  const host = isHostView('renter', user);
  const { group } = useG1Group(base || EMPTY, user, { host, withFit: !isMember });
  const shortlist = useG1Shortlist(base ? group : null, user?.id, kind);
  const listings = useMemo(() => (linked ? [linked, ...shortlist.items.filter((x) => x.id !== linked.id)].slice(0, 3) : shortlist.items), [linked, shortlist.items]);

  const back = () => {
    if (navigation.canGoBack?.()) navigation.goBack();
    else if (web) navigation.navigate('WebGroups');
    else navigation.navigate('GroupsList');
  };
  const say = (title: string, message: string) => alert({ title, message } as any);

  const toggleLike = async () => {
    if (!user?.id || busy) return;
    setBusy(true);
    try {
      if (liked) { await unlikeGroupServer(user.id, groupId); setLiked(false); setMutual(false); }
      else { await likeGroupServer(user.id, groupId); setLiked(true); }
    } catch (e: any) { say('Could not update', e?.message || 'Please try again.'); }
    finally { setBusy(false); }
  };

  const join = async () => {
    if (!user?.id || busy) return;
    if (!(await confirm({ title: `Join ${group.name}?`, message: 'You will be added to the group and its chat right away.', confirmText: 'Join group' } as any))) return;
    setBusy(true);
    try {
      await joinGroup(user.id, groupId);
      clearG1Cache();
      if (onJoined) onJoined(); else await load();
    } catch (e: any) { say('Could not join', e?.message || 'Please try again.'); }
    finally { setBusy(false); }
  };

  const request = () => {
    if (!listing) return;
    if (web) navigation.navigate('WebRequestJoinGroup', { id: groupId, groupId });
    else navigation.navigate('GroupRequest', { group: listing });
  };

  if (loading) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: G1.canvas, padding: 48 }}><ActivityIndicator color={G1.coral} /></View>;
  if (!base) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: G1.canvas, padding: 32, gap: 16 }}>
        <Text style={{ color: G1.ink, fontSize: 18, fontWeight: '800' }}>Group not found</Text>
        <G1Button a={{ key: 'back', label: 'Back to groups', kind: 'primary', onPress: back }} style={{ flexBasis: 'auto', flexGrow: 0 }} />
      </View>
    );
  }

  const open = spotsLeft(group);
  let actions: G1Action[] = [];
  let note: string | null = null;
  let title = 'Join this group';
  if (host) {
    actions = [];
  } else if (isMember) {
    title = 'Your group';
    actions = [
      { key: 'chat', label: 'Chat', icon: 'message-circle', kind: 'primary', onPress: () => (web ? navigation.navigate('WebMessages', { groupId }) : navigation.navigate('Chat', { conversationId: `group-${groupId}` })) },
      { key: 'info', label: 'Manage', icon: 'settings', onPress: () => (web ? navigation.navigate('WebGroupInfo', { id: groupId, groupId }) : navigation.navigate('GroupInfo', { groupId, groupName: group.name })) },
    ];
  } else if (kind !== 'group') {
    actions = [
      { key: 'pass', icon: 'x', a11y: 'Pass on this group', onPress: back },
      { key: 'request', label: pending ? 'Request pending' : 'Request to join', icon: 'user-plus', kind: 'primary', disabled: pending || open <= 0, onPress: request, testID: 'g1-request-join' },
    ];
    note = 'The group reviews your request before you join.';
  } else {
    actions = [
      { key: 'pass', icon: 'x', a11y: 'Pass on this group', onPress: back },
      { key: 'join', label: open <= 0 ? 'Full' : busy ? 'Working…' : 'Join group', icon: 'user-plus', kind: 'primary', disabled: busy || open <= 0, onPress: join, testID: 'g1-join' },
      { key: 'like', label: liked ? 'Liked' : 'Like', icon: 'heart', kind: liked ? 'amberSolid' : 'amber', disabled: busy || (open <= 0 && !liked), onPress: toggleLike, a11y: liked ? 'Unlike group' : 'Like group', testID: 'g1-like' },
    ];
    note = mutual ? 'The admin liked you back.' : liked ? 'Liked. The admin can see you are interested.' : 'This is an open group. Like it to let the admin know you are interested, or join right away.';
  }

  return (
    <>
      <G1GroupDetail
        group={group}
        host={host}
        viewerId={user?.id}
        actions={actions}
        actionNote={note}
        actionTitle={title}
        status={isMember ? 'You are a member' : null}
        listings={listings}
        listingsTitle={linked ? 'Shortlisted apartments' : shortlist.title}
        onListing={(l) => (web ? navigation.navigate('WebListingDetail', { listingId: l.id }) : navigation.navigate('Explore', { screen: 'ExploreMain', params: { viewListingId: l.id } }))}
        onAllListings={isMember ? () => (web ? navigation.navigate('WebGroupApartmentSuggestions', { id: groupId, groupId }) : navigation.navigate('GroupApartmentSuggestions', { groupId })) : undefined}
        onMember={(m) => {
          if (!isRealUserId(m.id)) return;
          if (web) navigation.navigate('WebRoommateDetail', { userId: m.id });
          else navigation.navigate('Roommates', { screen: 'RoommatesList', params: { viewUserId: m.id } });
        }}
        onBack={back}
        onShare={kind === 'group' ? async () => { const r = await shareGroupLink(group); if (r) say('Share group', r); } : undefined}
        onReport={!isMember ? () => setReport(true) : undefined}
      />
      <ReportBlockModal
        visible={report}
        onClose={() => setReport(false)}
        userName={group.name}
        type="group"
        onReport={async (reason: any) => { if (!(user?.id)) throw new Error('Sign in and pick what you are reporting, then try again.'); await reportGroup(user.id, groupId, reason); }}
      />
    </>
  );
}

export default function RoommateGroupDetailScreen() {
  return <RoommateGroupDetailView />;
}
