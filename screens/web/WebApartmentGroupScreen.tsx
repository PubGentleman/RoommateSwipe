import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, View } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getUserPreformedGroup, removeFromShortlist } from '../../services/preformedGroupService';
import { getMyGroups } from '../../services/groupService';
import { getShortlistWithVotes, castVote, ShortlistItemWithVotes } from '../../services/groupVotingService';
import { sendListingToGroup } from '../../services/groupListingShareService';
import { b5MoveIn } from '../../components/groups/batch5/groupSummary';
import { B5Page, B5CardGrid } from '../../components/groups/batch5/Batch5Page';
import {
  B5, B5Badge, B5Button, B5ButtonRow, B5Card, B5Flex, B5H2, B5H3, B5Muted,
} from '../../components/groups/batch5/Batch5UI';

function shortAddr(listing: any): string {
  if (!listing) return 'Listing';
  const parts: string[] = [];
  if (listing.title) parts.push(listing.title);
  else if (listing.address) parts.push(listing.address);
  if (listing.neighborhood) parts.push(listing.neighborhood);
  else if (listing.city) parts.push(listing.city);
  return parts.join(' · ') || 'Listing';
}

function fmtPrice(n?: number | null): string {
  if (!n || !Number.isFinite(Number(n))) return '—';
  return '$' + Math.round(Number(n)).toLocaleString() + '/mo';
}

function detailLine(listing: any, people: number): string {
  const rent = Number(listing?.rent ?? listing?.price);
  const parts: string[] = [];
  if (rent > 0 && people > 0) parts.push('$' + Math.round(rent / people).toLocaleString() + '/person');
  const beds = listing?.bedrooms;
  if (beds != null) parts.push(beds + ' bed');
  const baths = listing?.bathrooms;
  if (baths != null) parts.push(baths + ' bath');
  const avail = b5MoveIn(listing?.available_date || listing?.available_from || listing?.move_in_date);
  if (avail) parts.push('Avail ' + avail);
  return parts.join(' · ');
}

/** R15 — Apartment group shortlist (Batch 5). */
export default function WebApartmentGroupScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const routeGroupId: string | undefined = route?.params?.groupId || route?.params?.id;

  const [groupId, setGroupId] = useState<string | undefined>(routeGroupId);
  const [groupSize, setGroupSize] = useState(0);
  const [items, setItems] = useState<ShortlistItemWithVotes[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyVoteId, setBusyVoteId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    setLoading(true);
    try {
      let gid = routeGroupId;
      let size = 0;
      if (!gid) {
        const myGroup = await getUserPreformedGroup(user.id);
        gid = myGroup?.id;
      }
      const myGroups = await getMyGroups(user.id).catch(() => [] as any[]);
      if (!gid) {
        const first = Array.isArray(myGroups) ? myGroups[0] : null;
        if (first?.id) gid = first.id;
      }
      const g = (myGroups || []).find((x: any) => x.id === gid);
      size = Number(g?.max_members) || (Array.isArray(g?.members) ? g.members.length : 0) || 0;
      setGroupSize(size);
      setGroupId(gid);
      if (!gid) { setItems([]); return; }
      const sl = await getShortlistWithVotes(gid, user.id);
      setItems(sl || []);
    } catch (e: any) {
      notify(e?.message || 'Could not load shortlist');
    } finally {
      setLoading(false);
    }
  }, [user?.id, routeGroupId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onVote = async (item: ShortlistItemWithVotes, vote: 1 | -1) => {
    if (!user?.id || busyVoteId) return;
    setBusyVoteId(item.id);
    const prev = items;
    setItems((cur) => cur.map((it) => {
      if (it.id !== item.id) return it;
      const sameVote = it.myVote === vote;
      const oldVote = it.myVote || 0;
      const nextVote = sameVote ? null : vote;
      let upDelta = 0;
      let downDelta = 0;
      if (oldVote === 1) upDelta -= 1;
      if (oldVote === -1) downDelta -= 1;
      if (nextVote === 1) upDelta += 1;
      if (nextVote === -1) downDelta += 1;
      return { ...it, myVote: nextVote, upvotes: Math.max(0, it.upvotes + upDelta), downvotes: Math.max(0, it.downvotes + downDelta), voteCount: it.voteCount + (upDelta - downDelta) };
    }));
    try {
      await castVote(item.id, user.id, vote);
    } catch (e: any) {
      setItems(prev);
      notify(e?.message || 'Could not record vote');
    } finally {
      setBusyVoteId(null);
    }
  };

  const onRemove = async (item: ShortlistItemWithVotes) => {
    if (!groupId) return;
    const prev = items;
    setItems((cur) => cur.filter((x) => x.id !== item.id));
    try {
      const ok = await removeFromShortlist(groupId, item.listingId);
      if (!ok) throw new Error('Could not remove listing');
    } catch (e: any) {
      setItems(prev);
      notify(e?.message || 'Could not remove listing');
    }
  };

  const onShare = async (item: ShortlistItemWithVotes) => {
    if (!user?.id || !groupId) return;
    try {
      await sendListingToGroup(user.id, groupId, { id: item.listingId, title: item.listing?.title, rent: item.listing?.rent ?? item.listing?.price, neighborhood: item.listing?.neighborhood, city: item.listing?.city });
      notify('Shared in group chat');
      try { navigation.navigate('WebMessages' as any, { groupId }); } catch { /* no-op */ }
    } catch (e: any) {
      notify(e?.message || 'Could not share listing');
    }
  };

  const onBrowse = () => { try { navigation.navigate('WebExplore' as any); } catch { /* no-op */ } };
  const onOpenListing = (listingId?: string) => {
    if (!listingId) return;
    try { navigation.navigate('WebListingDetail' as any, { listingId }); } catch { /* no-op */ }
  };

  const leader = useMemo(() => {
    if (!items.length) return null;
    const sorted = [...items].sort((a, b) => b.voteCount - a.voteCount);
    return sorted[0].voteCount > 0 ? sorted[0] : null;
  }, [items]);

  const memberTotal = groupSize || 0;

  const card = (it: ShortlistItemWithVotes) => {
    const isLead = !!leader && leader.id === it.id;
    const photo = Array.isArray(it.listing?.photos) && it.listing.photos.length > 0 ? it.listing.photos[0] : null;
    const denom = memberTotal || Math.max(it.upvotes + it.downvotes, 1);
    return (
      <B5Card key={it.id} tight testID={`shortlist-card-${it.id}`}>
        <Pressable onPress={() => onOpenListing(it.listingId)} accessibilityRole="button" accessibilityLabel={'Open ' + shortAddr(it.listing)}>
          {photo ? (
            <Image source={{ uri: photo }} style={[{ width: '100%', height: 156 }, Platform.OS === 'web' ? ({ objectFit: 'cover', objectPosition: 'center 25%' } as any) : null]} resizeMode="cover" />
          ) : (
            <View style={{ width: '100%', height: 156, backgroundColor: B5.bg }} />
          )}
        </Pressable>
        <View style={{ padding: 16, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            {isLead ? (
              <B5Badge label={`Leading choice · ${it.upvotes}/${denom} votes`} tone="ok" />
            ) : (
              <B5Badge label={`${it.upvotes} of ${denom} votes`} tone="neutral" />
            )}
            <B5H2>{fmtPrice(it.listing?.rent ?? it.listing?.price)}</B5H2>
          </View>
          <B5H2>{shortAddr(it.listing)}</B5H2>
          <B5Muted>{detailLine(it.listing, memberTotal)}</B5Muted>
          <B5ButtonRow>
            {isLead ? (
              <>
                <B5Flex><B5Button label={it.myVote === 1 ? 'Voted yes' : 'Vote yes'} onPress={() => onVote(it, 1)} disabled={busyVoteId === it.id} full /></B5Flex>
                <B5Flex><B5Button label="Share in chat" variant="outline" onPress={() => onShare(it)} full /></B5Flex>
              </>
            ) : (
              <>
                <B5Flex><B5Button label={it.myVote === 1 ? 'Voted yes' : 'Vote yes'} variant={it.myVote === 1 ? 'coral' : 'outline'} onPress={() => onVote(it, 1)} disabled={busyVoteId === it.id} full /></B5Flex>
                <B5Flex><B5Button label="Remove" variant="outline" onPress={() => onRemove(it)} full /></B5Flex>
              </>
            )}
          </B5ButtonRow>
        </View>
      </B5Card>
    );
  };

  const ordered = useMemo(() => {
    if (!leader) return items;
    return [leader, ...items.filter((x) => x.id !== leader.id)];
  }, [items, leader]);

  return (
    <B5Page subTitle="Apartment shortlist" desktopTitle="Apartment shortlist" testID="apartment-shortlist">
      {loading ? (
        <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={B5.coral} /></View>
      ) : !groupId ? (
        <B5Card style={{ alignItems: 'center', padding: 32 }}>
          <B5H3>You're not in a group yet</B5H3>
          <B5Muted style={{ textAlign: 'center' }}>Join or create a group to start a shared shortlist.</B5Muted>
          <B5Button label="Find groups" onPress={() => { try { navigation.navigate('WebGroups' as any); } catch { /* no-op */ } }} />
        </B5Card>
      ) : items.length === 0 ? (
        <View style={{ gap: 14 }}>
          <B5Card style={{ alignItems: 'center', padding: 32 }}>
            <B5H3>No listings yet</B5H3>
            <B5Muted style={{ textAlign: 'center' }}>Browse listings and add ones you'd like the group to vote on.</B5Muted>
          </B5Card>
          <B5Button label="Browse more listings" variant="outline" full onPress={onBrowse} />
        </View>
      ) : (
        <View style={{ gap: 14 }}>
          <B5CardGrid>{ordered.map(card)}</B5CardGrid>
          <B5Button label="Browse more listings" variant="outline" full onPress={onBrowse} />
        </View>
      )}
    </B5Page>
  );
}
