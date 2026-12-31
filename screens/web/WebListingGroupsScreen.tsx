import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { useNavigation, useRoute } from '@react-navigation/native';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { joinGroup, listListingGroups, getGroup } from '../../services/groupService';
import { getListing } from '../../services/listingService';
import { useGroupCardMembers } from '../../hooks/useGroupCardMembers';
import { GroupCard } from '../../components/deck/UnifiedCards';
import { B5Page, B5CardGrid } from '../../components/groups/batch5/Batch5Page';
import { b5GroupSummary, b5Initials } from '../../components/groups/batch5/groupSummary';
import {
  B5, B5Button, B5Card, B5H3, B5Muted, B5RowStart, B5Strong,
} from '../../components/groups/batch5/Batch5UI';

type Group = {
  id: string;
  name: string;
  members: number;
  max: number;
  city?: string;
  is_member: boolean;
};

function listingPhoto(l: any): string | null {
  if (!l) return null;
  if (typeof l.cover_photo === 'string') return l.cover_photo;
  const photos = l.photos || l.images || l.photo_urls;
  if (Array.isArray(photos) && photos.length) {
    const p = photos[0];
    return typeof p === 'string' ? p : p?.url || null;
  }
  return null;
}

/** R20 — Listing groups (Batch 5). */
export default function WebListingGroupsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const listingId: string | undefined = route.params?.listingId || route.params?.id;

  const [groups, setGroups] = useState<Group[]>([]);
  const [details, setDetails] = useState<Record<string, any>>({});
  const [listing, setListing] = useState<any>(null);
  const cardMembers = useGroupCardMembers(groups.map((g) => g.id));
  const [loading, setLoading] = useState(true);
  const [requesting, setRequesting] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const rows: Group[] = listingId
        ? (await listListingGroups(listingId)).map((g) => ({ id: g.id, name: g.name, members: g.members, max: g.max, city: g.city, is_member: g.is_member }))
        : [];
      setGroups(rows);
      if (listingId) {
        getListing(listingId).then((l) => setListing(l || null)).catch(() => setListing(null));
      }
      const pairs = await Promise.all(rows.map(async (g) => {
        try { return [g.id, await getGroup(g.id)] as const; } catch { return [g.id, null] as const; }
      }));
      const next: Record<string, any> = {};
      pairs.forEach(([id, row]) => { if (row) next[id] = row; });
      setDetails(next);
    } catch (e: any) {
      notify(e?.message || 'Could not load groups');
    } finally {
      setLoading(false);
    }
  }, [listingId, user?.id]);

  useEffect(() => { load(); }, [load]);

  const openGroup = (id: string) => {
    try { navigation.navigate('WebGroupInfo' as any, { id, groupId: id }); } catch { /* no-op */ }
  };

  const onRequest = async (g: Group) => {
    if (!user) { notify('Please log in to join'); return; }
    setRequesting(g.id);
    try {
      await joinGroup(user.id, g.id);
      notify('Joined ' + g.name);
      await load();
    } catch (e: any) {
      const msg = String(e?.message || '');
      if (/duplicate|unique|already/i.test(msg)) notify("You're already in this group");
      else notify(msg || 'Could not join this group');
    } finally {
      setRequesting(null);
    }
  };

  const photo = listingPhoto(listing);
  const title = listing
    ? [listing.title, listing.neighborhood].filter(Boolean).join(' · ')
    : 'This listing';
  const price = listing?.price != null ? '$' + Number(listing.price).toLocaleString() + '/mo' : null;
  const countLabel = groups.length + (groups.length === 1 ? ' renter group interested' : ' renter groups interested');

  return (
    <B5Page subTitle="Groups for listing" desktopTitle="Groups for this listing" testID="listing-groups">
      <View style={{ gap: 14 }}>
        <B5Card>
          <B5RowStart>
            {photo ? (
              <Image
                source={{ uri: photo }}
                style={[{ width: 56, height: 56, borderRadius: 12 }, Platform.OS === 'web' ? ({ objectFit: 'cover', objectPosition: 'center 25%' } as any) : null]}
                resizeMode="cover"
              />
            ) : (
              <View style={{ width: 56, height: 56, borderRadius: 12, backgroundColor: B5.bg }} />
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
              <B5H3>{title}</B5H3>
              <B5Muted>{[price, countLabel].filter(Boolean).join(' · ')}</B5Muted>
            </View>
          </B5RowStart>
        </B5Card>

        {loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={B5.coral} /></View>
        ) : groups.length === 0 ? (
          <B5Card style={{ alignItems: 'center' }} testID="listing-groups-empty">
            <B5Strong style={{ textAlign: 'center' }}>No groups have shown interest in this listing yet.</B5Strong>
            <B5Button
              label="Create a group for this listing"
              onPress={() => { try { navigation.navigate('WebNewGroup' as any, listingId ? { listingId } : undefined); } catch { /* no-op */ } }}
            />
          </B5Card>
        ) : (
          <B5CardGrid>
            {groups.map((g) => {
              const row = details[g.id];
              const sum = row ? b5GroupSummary(row) : null;
              const previews = cardMembers[g.id] || [];
              const members = sum?.members?.length
                ? sum.members
                : previews.map((m, i) => ({ id: m.id || String(i), initials: b5Initials(m.name) }));
              const count = sum?.memberCount ?? g.members;
              const max = sum?.maxMembers ?? g.max;
              const open = Math.max(0, max - count);
              const filled = sum?.filledLabel || (count + ' of ' + max + ' filled' + (open > 0 ? ' · ' + open + (open === 1 ? ' spot open' : ' spots open') : ' · Full'));
              const full = open <= 0;
              return (
                <GroupCard
                  key={g.id}
                  role="renter"
                  name={sum?.name || g.name}
                  members={[]}
                  testID={'group-card-' + g.id}
                  onOpen={() => openGroup(g.id)}
                  list={{
                    subtitle: sum?.subtitle || (g.city || null),
                    badge: g.is_member ? 'Joined' : full ? 'Full' : 'Open group',
                    members,
                    filledLabel: filled,
                    chips: sum?.chips || [],
                    footerLabel: 'View group',
                    onFooter: () => openGroup(g.id),
                    actions: !g.is_member && !full ? (
                      <B5Button
                        label={requesting === g.id ? 'Joining…' : 'Request to join'}
                        full
                        disabled={requesting === g.id}
                        onPress={() => onRequest(g)}
                        testID={'listing-group-join-' + g.id}
                      />
                    ) : undefined,
                  }}
                />
              );
            })}
          </B5CardGrid>
        )}
      </View>
    </B5Page>
  );
}
