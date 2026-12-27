import { safeInitials } from '../../utils/displayName';
import { parseLocalDate } from '../../utils/dateUtils';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, TextInput, useWindowDimensions, Pressable, Platform } from 'react-native';
import { GroupMemberStack } from '../../components/groups/GroupMemberStack';
import { useGroupCardMembers } from '../../hooks/useGroupCardMembers';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Avatar, Badge, Button, H2, Sub, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { formatGroupBudget } from '../../utils/groupBudget';
import { getOpenGroupsPublic, getMyGroups, joinGroup } from '../../services/groupService';
import { listMyDeclinedInviteGroupIds } from '../../services/groupInviteService';
import { filterGroups, areaOptions, sizeOptions, activeFilterCount, openSpots, parseMoney, parseDateInput, DEFAULT_GROUP_FILTERS, type GroupFilters } from '../../utils/groupBrowse';

import { palette } from '../../constants/tokens';
const AV_GRADIENTS: [string, string][] = [
  [palette.coral, '#4ECDC4'], ['#FFA500', palette.coral],
  ['#4ECDC4', '#5B7FFF'], [palette.amber, palette.coral],
];

function initialsOf(name?: string) {
  return safeInitials(name);
}

function fmtDate(v: any): string {
  const d = parseLocalDate(v);
  if (!d) return 'Flexible';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const fmtBudget = formatGroupBudget;

export default function WebOpenGroupsScreen() {
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const isNarrow = width < 520;
  const navigation = useNavigation<any>();
  const [groups, setGroups] = useState<any[]>([]);
  const cardMembers = useGroupCardMembers(groups.map((g: any) => g.id));
  const [myIds, setMyIds] = useState<Set<string>>(new Set());
  const [declinedGroupIds, setDeclinedGroupIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [area, setArea] = useState('');
  const [minBudget, setMinBudget] = useState('');
  const [maxBudget, setMaxBudget] = useState('');
  const [moveInBy, setMoveInBy] = useState('');
  const [size, setSize] = useState('');
  const [minSpots, setMinSpots] = useState('1');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [all, mine, decIds] = await Promise.all([
        getOpenGroupsPublic(),
        user ? getMyGroups(user.id) : Promise.resolve([]),
        user ? listMyDeclinedInviteGroupIds(user.id).catch(() => [] as string[]) : Promise.resolve([] as string[]),
      ]);
      setGroups(all || []);
      setMyIds(new Set((mine || []).map((g: any) => g.id)));
      setDeclinedGroupIds(new Set(decIds));
    } catch (e: any) {
      notify(e?.message || 'Could not load open groups');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const open = useMemo(() => groups.filter((g) => !(myIds.has(g.id) || g.is_member) && openSpots(g) > 0), [groups, myIds]);
  const filters: GroupFilters = useMemo(() => ({
    ...DEFAULT_GROUP_FILTERS,
    q: query, area, minBudget: parseMoney(minBudget), maxBudget: parseMoney(maxBudget),
    moveInBy: parseDateInput(moveInBy), size: size ? Number(size) : null, minOpenSpots: Number(minSpots) || 1,
  }), [query, area, minBudget, maxBudget, moveInBy, size, minSpots]);
  const shown = useMemo(() => filterGroups(open, filters), [open, filters]);
  const nActive = activeFilterCount(filters);
  const clearAll = () => { setQuery(''); setArea(''); setMinBudget(''); setMaxBudget(''); setMoveInBy(''); setSize(''); setMinSpots('1'); };

  const onJoin = async (g: any) => {
    if (!user) { notify('Please log in to join'); return; }
    if (declinedGroupIds.has(g.id)) {
      if (!(await confirmAction(`You previously declined an invite to "${g.name || 'this group'}". Join anyway?`))) return;
    }
    setJoining(g.id);
    try {
      await joinGroup(user.id, g.id);
      notify(`Joined ${g.name}`);
      await load();
    } catch (e: any) {
      const msg = String(e?.message || '');
      if (/duplicate|unique|already/i.test(msg)) notify("You're already in this group");
      else notify(msg || 'Could not join group');
    } finally {
      setJoining(null);
    }
  };

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: isNarrow ? 16 : 24, maxWidth: 1080, width: '100%', alignSelf: 'center' }}>
        <H2>Open groups</H2>
        <Sub>Groups accepting new members right now</Sub>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 16, flexWrap: 'wrap' }}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search by group name or area"
            placeholderTextColor={C.ink3}
            accessibilityLabel="Search open groups"
            style={[s.search, { flex: 1, marginTop: 0 }]}
          />
          <Button label="Swipe groups" variant="outline" onPress={() => navigation.navigate('WebGroupSwipe' as any)} />
        </View>
        <View style={s.filters} accessibilityLabel="Group filters">
          <View style={s.f}>
            <Text style={s.fl}>Borough / area</Text>
            <select aria-label="Filter area" value={area} onChange={(e: any) => setArea(e.target.value)} style={sel as any}>
              <option value="">Any area</option>
              {areaOptions(groups).map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </View>
          <View style={s.f}>
            <Text style={s.fl}>Budget from</Text>
            <TextInput accessibilityLabel="Filter min budget" value={minBudget} onChangeText={setMinBudget} placeholder="$ min" placeholderTextColor={C.ink3} style={s.fi} />
          </View>
          <View style={s.f}>
            <Text style={s.fl}>Budget up to</Text>
            <TextInput accessibilityLabel="Filter max budget" value={maxBudget} onChangeText={setMaxBudget} placeholder="$ max" placeholderTextColor={C.ink3} style={s.fi} />
          </View>
          <View style={s.f}>
            <Text style={s.fl}>Move in by</Text>
            <input aria-label="Filter move in by" type="date" value={moveInBy} onChange={(e: any) => setMoveInBy(e.target.value)} style={sel as any} />
          </View>
          <View style={s.f}>
            <Text style={s.fl}>Group size</Text>
            <select aria-label="Filter group size" value={size} onChange={(e: any) => setSize(e.target.value)} style={sel as any}>
              <option value="">Any size</option>
              {sizeOptions(groups).map((n) => <option key={n} value={String(n)}>{n} people</option>)}
            </select>
          </View>
          <View style={s.f}>
            <Text style={s.fl}>Open spots</Text>
            <select aria-label="Filter open spots" value={minSpots} onChange={(e: any) => setMinSpots(e.target.value)} style={sel as any}>
              <option value="1">1+</option><option value="2">2+</option><option value="3">3+</option>
            </select>
          </View>
        </View>
        {!loading ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 }}>
            <Text style={{ color: C.ink2, fontSize: 13 }} accessibilityLabel="Result count">{shown.length} of {open.length} open group{open.length === 1 ? '' : 's'}</Text>
            {nActive > 0 ? <Button label={`Clear filters (${nActive})`} variant="ghost" size="sm" onPress={clearAll} /> : null}
          </View>
        ) : null}

        {loading ? (
          <View style={{ padding: 64, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : open.length > 0 && shown.length === 0 ? (
          <Card style={{ marginTop: 20, padding: 32, alignItems: 'center' }}>
            <Text style={{ fontWeight: '700', color: C.ink }}>{query.trim() ? `No open groups match "${query.trim()}"` : 'No open groups match these filters'}</Text>
            <Sub style={{ marginTop: 4, textAlign: 'center' }}>Try another name or area, or loosen the filters.</Sub>
            <Button label="Clear filters" variant="outline" onPress={clearAll} style={{ marginTop: 12 }} />
          </Card>
        ) : open.length === 0 ? (
          <Card style={{ marginTop: 20, padding: 32, alignItems: 'center' }}>
            <Feather name="users" size={28} color={C.ink3} />
            <Text style={{ marginTop: 12, fontWeight: '700', color: C.ink }}>No open groups right now</Text>
            <Sub style={{ marginTop: 4, textAlign: 'center' }}>Be the first to start one in your city.</Sub>
            <Button label="+ Create group" onPress={() => { try { navigation.navigate('WebGroupSetup' as any); } catch {} }} style={{ marginTop: 12 }} />
          </Card>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: 20 }}>
            {shown.map((g, i) => {
              const max = g.max_members || 4;
              const count = g.member_count ?? 0;
              const loc = [g.city, g.state].filter(Boolean).join(', ') || 'Location TBD';
              return (
                <Pressable
                  key={g.id}
                  accessibilityRole="button"
                  accessibilityLabel={`View ${g.name} and the people in it`}
                  testID={`group-card-${g.id}`}
                  onPress={() => navigation.navigate('WebGroupInfo' as any, { id: g.id, groupId: g.id })}
                  style={({ pressed, hovered }: any) => [s.card, isNarrow && { width: '100%' }, { backgroundColor: C.bg, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 20 }, Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null, hovered ? { borderColor: C.primary } : null, pressed ? { opacity: 0.9 } : null]}
                >
                  <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                    <Avatar initials={initialsOf(g.name)} size={48} gradient={AV_GRADIENTS[i % AV_GRADIENTS.length]} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 16, fontWeight: '700', color: C.ink }}>{g.name}</Text>
                      <Text style={{ fontSize: 13, color: C.ink3 }}>{loc} · {fmtBudget(g)}</Text>
                    </View>
                    <Badge variant="success">{count}/{max}</Badge>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 6, marginTop: 12, flexWrap: 'wrap' }}>
                    <Badge variant="info">Move in {fmtDate(g.move_in_date)}</Badge>
                    <Badge variant="neutral">{openSpots(g)} open spot{openSpots(g) === 1 ? '' : 's'}</Badge>
                  </View>
                  <GroupMemberStack members={cardMembers[g.id]} loaded={cardMembers[g.id] !== undefined} />
                  <View onStartShouldSetResponder={() => true} style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
                    <Button label={joining === g.id ? 'Joining…' : 'Join group'} onPress={() => onJoin(g)} />
                    <Button label="View" variant="outline" onPress={() => navigation.navigate('WebGroupInfo' as any, { id: g.id })} />
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>
    </WebPage>
  );
}

const sel = { width: '100%', padding: 9, borderRadius: 10, border: '1px solid #ddd', fontSize: 14, background: 'transparent', boxSizing: 'border-box' };
const s = StyleSheet.create({
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 },
  f: { width: 160, flexGrow: 1 },
  fl: { fontSize: 12, fontWeight: '700', color: C.ink2, marginBottom: 4 },
  fi: { borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14, color: C.ink },
  card: { width: '48.5%', marginBottom: 14 },
  search: { marginTop: 16, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, fontSize: 14, color: C.ink, backgroundColor: C.bg },
});
