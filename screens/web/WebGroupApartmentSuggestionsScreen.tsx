import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, View } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { getGroupApartmentSuggestions, type SuggestedListing } from '../../services/groupFeaturesService';
import { fetchGroupCommuteOverlap, type GroupCommute } from '../../services/commuteOverlapService';
import { addToShortlist } from '../../services/preformedGroupService';
import { sendListingToGroup } from '../../services/groupListingShareService';
import { groupShareDivisor } from '../../utils/groupShareDivisor';
import { B5Page, B5CardGrid } from '../../components/groups/batch5/Batch5Page';
import {
  B5, B5Badge, B5Button, B5ButtonRow, B5Card, B5Chips, B5Flex, B5H2, B5H3, B5Muted,
} from '../../components/groups/batch5/Batch5UI';

type GroupInfo = { id: string; name: string; city: string | null; budget_min: number | null; budget_max: number | null; member_count: number };

function money(n: number | null | undefined) { return n == null ? '—' : '$' + Number(n).toLocaleString('en-US'); }

/** R16 — Group apartment suggestions (Batch 5). No tour or showing UI. */
export default function WebGroupApartmentSuggestionsScreen() {
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const groupId: string | undefined = route.params?.id || route.params?.groupId;
  const [group, setGroup] = useState<GroupInfo | null>(null);
  const [notMember, setNotMember] = useState(false);
  const [items, setItems] = useState<SuggestedListing[]>([]);
  const [groupCommute, setGroupCommute] = useState<GroupCommute | null>(null);
  const [loading, setLoading] = useState(true);
  const [added, setAdded] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user || !groupId) { setLoading(false); return; }
    setLoading(true);
    try {
      const { data: mem } = await supabase.from('group_members').select('user_id, status').eq('group_id', groupId);
      const active = (mem || []).filter((m: any) => m.status === 'active');
      if (!active.some((m: any) => m.user_id === user.id)) { setNotMember(true); return; }
      fetchGroupCommuteOverlap(groupId).then(setGroupCommute).catch(() => {});
      const { data: g } = await supabase.from('groups').select('id, name, city, budget_min, budget_max').eq('id', groupId).maybeSingle();
      if (!g) { setNotMember(true); return; }
      const info: GroupInfo = { ...(g as any), member_count: active.length };
      setGroup(info);
      const list = await getGroupApartmentSuggestions(info);
      setItems(list || []);
    } catch (e: any) {
      notify(e?.message || 'Could not load suggestions');
    } finally {
      setLoading(false);
    }
  }, [user?.id, groupId]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const commuteActive = !!groupCommute && groupCommute.membersWithCommute >= 2;
  const fitsEveryone = (l: SuggestedListing) => {
    if (!commuteActive) return false;
    if (l.commuteScore != null) return l.commuteScore >= 100;
    return false;
  };
  const sorted = useMemo(() => (commuteActive ? [...items].sort((a, b) => Number(fitsEveryone(b)) - Number(fitsEveryone(a))) : items), [items, groupCommute]);

  const onAdd = async (l: SuggestedListing) => {
    if (!user || !groupId || busyId) return;
    setBusyId(l.id);
    try {
      const ok = await addToShortlist(user.id, groupId, l.id);
      if (!ok) throw new Error('Could not add to shortlist');
      setAdded((cur) => ({ ...cur, [l.id]: true }));
      notify('Added to shortlist');
    } catch (e: any) {
      notify(e?.message || 'Could not add to shortlist');
    } finally {
      setBusyId(null);
    }
  };

  const onShare = async (l: SuggestedListing) => {
    if (!user || !groupId) return;
    try {
      await sendListingToGroup(user.id, groupId, { id: l.id, title: l.title, rent: l.rent, neighborhood: l.neighborhood, city: l.city });
      notify('Shared to group');
      try { navigation.navigate('WebMessages' as any, { groupId }); } catch { /* no-op */ }
    } catch (e: any) {
      notify(e?.message || 'Could not share listing');
    }
  };

  const card = (l: SuggestedListing) => {
    const per = l.rent ? Math.round(l.rent / groupShareDivisor(group?.member_count, l.bedrooms)) : null;
    const title = [l.title, l.neighborhood].filter(Boolean).join(' · ');
    const meta = [
      per ? '$' + per.toLocaleString() + '/person' : null,
      l.bedrooms != null ? l.bedrooms + ' bed' : null,
      (l as any).bathrooms != null ? (l as any).bathrooms + ' bath' : null,
      l.listingKind === 'room' ? 'Room' : 'Whole apartment',
    ].filter(Boolean).join(' · ');
    const already = added[l.id] || l.source === 'shortlist';
    return (
      <B5Card key={l.id} tight testID={`suggestion-${l.id}`}>
        <Pressable onPress={() => navigation.navigate('WebListingDetail' as any, { listingId: l.id })} accessibilityRole="button" accessibilityLabel={'View ' + l.title}>
          {l.photo ? (
            <Image source={{ uri: l.photo }} style={[{ width: '100%', height: 156 }, Platform.OS === 'web' ? ({ objectFit: 'cover', objectPosition: 'center 25%' } as any) : null]} resizeMode="cover" />
          ) : (
            <View style={{ width: '100%', height: 156, backgroundColor: B5.bg, alignItems: 'center', justifyContent: 'center' }}><B5Muted>No photos yet</B5Muted></View>
          )}
        </Pressable>
        <View style={{ padding: 16, gap: 10 }}>
          <B5Chips>
            <B5Badge label="Fits size & budget" tone="ok" />
            {fitsEveryone(l) ? <B5Badge label="Works for everyone's commute" tone="tint" />
              : l.commuteScore != null && l.commuteScore > 0 ? <B5Badge label="In some commute areas" tone="neutral" /> : null}
            {l.listingKind === 'room' ? <B5Badge label="Not a whole-apartment listing" tone="neutral" /> : null}
          </B5Chips>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
            <B5H2 style={{ flex: 1 }}>{title}</B5H2>
            <B5H2>{money(l.rent)}/mo</B5H2>
          </View>
          <B5Muted>{meta}</B5Muted>
          <B5ButtonRow>
            <B5Flex><B5Button label={already ? 'On shortlist' : 'Add to shortlist'} onPress={() => onAdd(l)} disabled={already || busyId === l.id} full /></B5Flex>
            <B5Flex><B5Button label="Share to group" variant="outline" onPress={() => onShare(l)} full /></B5Flex>
          </B5ButtonRow>
        </View>
      </B5Card>
    );
  };

  return (
    <B5Page subTitle="Apartment suggestions" desktopTitle="Apartment suggestions" testID="group-suggestions">
      <View style={{ gap: 14 }}>
        <B5Muted>Only group members can see apartment suggestions. Ranked by group size, budget, and commute preferences.</B5Muted>
        {loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={B5.coral} /></View>
        ) : notMember ? (
          <B5Card style={{ alignItems: 'center', padding: 32 }}>
            <B5H3>Only group members can see apartment suggestions.</B5H3>
          </B5Card>
        ) : sorted.length === 0 ? (
          <B5Card style={{ alignItems: 'center', padding: 32 }}>
            <B5Muted>No apartment suggestions for this group yet.</B5Muted>
          </B5Card>
        ) : (
          <B5CardGrid>{sorted.map(card)}</B5CardGrid>
        )}
      </View>
    </B5Page>
  );
}
