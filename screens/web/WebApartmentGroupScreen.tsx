import { WAVE2_D3 } from '../../theme/wave2D3';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getUserPreformedGroup } from '../../services/preformedGroupService';
import { getMyGroups } from '../../services/groupService';
import { getShortlistWithVotes, castVote, ShortlistItemWithVotes } from '../../services/groupVotingService';

import { palette } from '../../constants/tokens';
const GRADS: [string, string][] = [['#E4E6EB', '#E4E6EB'], ['#E4E6EB', '#E4E6EB'], ['#E4E6EB', '#E4E6EB'], ['#E4E6EB', '#E4E6EB'], ['#E4E6EB', '#E4E6EB']];

function fmtPrice(n?: number | null): string {
  if (!n || !Number.isFinite(n)) return '—';
  return `$${Math.round(n).toLocaleString()}/mo`;
}

function shortAddr(listing: any): string {
  if (!listing) return 'Listing';
  const parts: string[] = [];
  if (listing.title) parts.push(listing.title);
  else if (listing.address) parts.push(listing.address);
  if (listing.neighborhood) parts.push(listing.neighborhood);
  else if (listing.city) parts.push(listing.city);
  return parts.join(' · ') || 'Listing';
}

export default function WebApartmentGroupScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const routeGroupId: string | undefined = route?.params?.groupId || route?.params?.id;

  const [groupId, setGroupId] = useState<string | undefined>(routeGroupId);
  const [groupName, setGroupName] = useState<string>('');
  const [items, setItems] = useState<ShortlistItemWithVotes[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyVoteId, setBusyVoteId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    setLoading(true);
    try {
      let gid = routeGroupId;
      if (!gid) {
        const myGroup = await getUserPreformedGroup(user.id);
        gid = myGroup?.id;
        setGroupName(myGroup?.name || '');
      }
      if (!gid) {
        const myGroups = await getMyGroups(user.id).catch(() => [] as any[]);
        const first = Array.isArray(myGroups) ? myGroups[0] : null;
        if (first?.id) {
          gid = first.id;
          setGroupName(first.name || '');
        }
      }
      setGroupId(gid);
      if (!gid) {
        setItems([]);
        return;
      }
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
      return {
        ...it,
        myVote: nextVote,
        upvotes: Math.max(0, it.upvotes + upDelta),
        downvotes: Math.max(0, it.downvotes + downDelta),
        voteCount: it.voteCount + (upDelta - downDelta),
      };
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

  const onBrowse = () => {
    try { navigation.navigate('WebExplore' as any); } catch { /* no-op */ }
  };

  const onOpenListing = (listingId?: string) => {
    if (!listingId) return;
    try { navigation.navigate('WebListingDetail' as any, { listingId }); } catch { /* no-op */ }
  };

  const leader = useMemo(() => {
    if (!items.length) return null;
    const sorted = [...items].sort((a, b) => b.voteCount - a.voteCount);
    return sorted[0].voteCount > 0 ? sorted[0] : null;
  }, [items]);

  return (
    <WebPage bg={WAVE2_D3.canvas}>
      <ScrollView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ padding: 24, maxWidth: 1080, width: '100%', alignSelf: 'center' }}>
        <H2>Apartment shortlist</H2>
        <Sub>{groupName ? `${groupName} · Vote on listings together` : 'Vote on listings together'}</Sub>

        {loading ? (
          <View style={{ padding: 64, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : !groupId ? (
          <Card style={{ marginTop: 20, alignItems: 'center', paddingVertical: 32 }}>
            <Feather name="users" size={28} color={C.ink3} />
            <Text style={{ fontSize: 14, color: C.ink2, marginTop: 12, fontWeight: '700' }}>You're not in a group yet</Text>
            <Sub style={{ marginTop: 4, textAlign: 'center' }}>Join or create a group to start a shared shortlist.</Sub>
            <View style={{ marginTop: 16 }}>
              <Button label="Find groups" onPress={() => { try { navigation.navigate('WebGroups' as any); } catch { /* no-op */ } }} />
            </View>
          </Card>
        ) : (
          <>
            {leader ? (
              <Card style={{ marginTop: 16, backgroundColor: '#FFFFFF', borderColor: 'rgba(17,17,17,0.08)' }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: '#166534', letterSpacing: 1 }}>LEADING CHOICE</Text>
                <Text style={{ fontSize: 22, fontWeight: '900', color: C.ink, marginTop: 4 }}>{shortAddr(leader.listing)}</Text>
                <Text style={{ fontSize: 14, color: C.ink2, marginTop: 4 }}>
                  {fmtPrice(leader.listing?.rent ?? leader.listing?.price)} · {leader.upvotes} up, {leader.downvotes} down
                </Text>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
                  <Button label="View listing" onPress={() => onOpenListing(leader.listingId)} />
                </View>
              </Card>
            ) : null}

            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 24, marginBottom: 12 }}>
              <H3>All shortlisted ({items.length})</H3>
              <Button label="+ Add listing" variant="outline" onPress={onBrowse} />
            </View>

            {items.length === 0 ? (
              <Card style={{ alignItems: 'center', paddingVertical: 32 }}>
                <Feather name="bookmark" size={28} color={C.ink3} />
                <Text style={{ fontSize: 14, color: C.ink2, marginTop: 12, fontWeight: '700' }}>No listings yet</Text>
                <Sub style={{ marginTop: 4, textAlign: 'center' }}>Browse listings and add ones you'd like the group to vote on.</Sub>
              </Card>
            ) : (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
                {items.map((it, idx) => {
                  const grad = GRADS[idx % GRADS.length];
                  const isLead = leader && leader.id === it.id;
                  const photo = Array.isArray(it.listing?.photos) && it.listing.photos.length > 0 ? it.listing.photos[0] : null;
                  return (
                    <View key={it.id} style={s.card}>
                      <View style={[s.img, { backgroundColor: grad[0], ...(({ backgroundImage: photo ? `url(${photo})` : 'none', backgroundSize: 'cover', backgroundPosition: 'center' } as any)) }]}>
                        {!photo ? <Feather name="home" size={32} color="#4B5563" /> : null}
                        {isLead ? (
                          <View style={s.leadBadge}>
                            <Text style={{ fontSize: 14, fontWeight: '700', color: '#111111' }}>Leading</Text>
                          </View>
                        ) : null}
                      </View>
                      <View style={{ padding: 12 }}>
                        <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink }}>{fmtPrice(it.listing?.rent ?? it.listing?.price)}</Text>
                        <Text style={{ fontSize: 14, color: C.ink2, marginTop: 2 }} numberOfLines={1}>{shortAddr(it.listing)}</Text>
                        {it.addedByName ? <Text style={{ fontSize: 14, color: C.ink3, marginTop: 4 }}>Added by {it.addedByName}</Text> : null}
                        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                          <Button
                            label={`▲ ${it.upvotes}`}
                            variant={it.myVote === 1 ? 'primary' : 'outline'}
                            size="sm"
                            onPress={() => onVote(it, 1)}
                            disabled={busyVoteId === it.id}
                          />
                          <Button
                            label={`▼ ${it.downvotes}`}
                            variant={it.myVote === -1 ? 'primary' : 'outline'}
                            size="sm"
                            onPress={() => onVote(it, -1)}
                            disabled={busyVoteId === it.id}
                          />
                          <View style={{ flex: 1 }} />
                          <Button label="Open" variant="outline" size="sm" onPress={() => onOpenListing(it.listingId)} />
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  card: { width: '48.5%', marginBottom: 14, backgroundColor: C.bg, borderRadius: R.md, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)' },
  img: { width: '100%', aspectRatio: 16 / 10, alignItems: 'center', justifyContent: 'center', position: 'relative' as any },
  leadBadge: { position: 'absolute' as any, top: 8, left: 8, backgroundColor: '#E7F6EE', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
});
