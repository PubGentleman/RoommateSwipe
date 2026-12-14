import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, ActivityIndicator, TextInput } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, Card, Avatar, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify, withTimeout } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getMyGroups, getOpenGroupsPublic, joinGroup } from '../../services/groupService';
import { displayNameOf } from '../../utils/displayName';

type GroupRow = any;

function initialsOf(name?: string) {
  return (name || '?').split(' ').map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || '?';
}

const AV_GRADIENTS: [string, string][] = [
  ['#FF6B6B', '#FFA500'], ['#4ECDC4', '#5B7FFF'], ['#3ECF8E', '#4ECDC4'],
  ['#A855F7', '#FF6B6B'], ['#5B7FFF', '#A855F7'], ['#FFA500', '#FF6B6B'],
];

export default function WebGroupsScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [groupTab, setGroupTab] = useState<'all' | 'open'>('open');
  const [myGroups, setMyGroups] = useState<GroupRow[]>([]);
  const [discover, setDiscover] = useState<GroupRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [mine, all] = await withTimeout(Promise.all([
        user ? getMyGroups(user.id) : Promise.resolve([]),
        getOpenGroupsPublic(),
      ]), 10000, 'groups');
      setMyGroups(mine || []);
      const myIds = new Set((mine || []).map((g: any) => g.id));
      setDiscover((all || []).filter((g: any) => !myIds.has(g.id) && !g.is_member));
    } catch (e: any) {
      notify(e?.message || 'Could not load groups');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const tabDiscover = useMemo(() => {
    if (groupTab === 'open') {
      return discover.filter((g: any) => {
        return (g.member_count ?? 0) < (g.max_members || 4);
      });
    }
    return discover;
  }, [discover, groupTab]);
  const q = query.trim().toLowerCase();
  const filteredDiscover = useMemo(
    () => (q ? tabDiscover.filter((g: any) => [g.name, g.city, g.state].filter(Boolean).join(' ').toLowerCase().includes(q)) : tabDiscover),
    [tabDiscover, q],
  );

  const onJoin = async (g: any) => {
    if (!user) { notify('Please log in to join'); return; }
    setJoining(g.id);
    try {
      await joinGroup(user.id, g.id);
      notify('Joined group');
      await load();
    } catch (e: any) {
      const msg = String(e?.message || '');
      if (msg.includes('duplicate') || msg.includes('unique') || /already/i.test(msg)) {
        notify("You're already in this group");
        await load();
      } else {
        notify(msg || 'Could not join group');
      }
    } finally {
      setJoining(null);
    }
  };

  const onCreate = () => {
    try { navigation.navigate('WebGroupSetup' as any); }
    catch { notify('Group creation coming soon'); }
  };

  const onManagePrimary = () => {
    if (!primaryGroup?.id) { onCreate(); return; }
    try { navigation.navigate('WebMyGroup' as any, { groupId: primaryGroup.id }); }
    catch { notify('Open My Group to manage'); }
  };

  const primaryGroup = myGroups[0];

  if (loading) {
    return (
      <WebPage>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 64 }}>
          <ActivityIndicator color={C.primary} />
        </View>
      </WebPage>
    );
  }

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32 }}>
        <View style={s.headerRow}>
          <View>
            <Text style={s.h1}>My groups</Text>
            <Sub>Browse listings and plan together</Sub>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button label="Swipe groups" variant="outline" onPress={() => navigation.navigate('WebGroupSwipe' as any)} />
            <Button label="Search & filters" variant="outline" onPress={() => navigation.navigate('WebOpenGroups' as any)} />
            <Button label="+ Create group" onPress={onCreate} />
          </View>
        </View>

        {primaryGroup ? <PrimaryGroupCard group={primaryGroup} onManage={onManagePrimary} /> : (
          <Card style={{ marginBottom: 32, padding: 32, alignItems: 'center' }}>
            <H3 style={{ marginBottom: 8 }}>You're not in a group yet</H3>
            <Sub style={{ marginBottom: 18, textAlign: 'center', maxWidth: 420 }}>Create your own group and invite roommates, or browse open groups below and join one.</Sub>
            <Button label="+ Create your group" onPress={onCreate} />
          </Card>
        )}

        {myGroups.length > 1 ? (
          <View style={{ marginBottom: 32 }}>
            <H3 style={{ marginBottom: 12 }}>Other groups you're in</H3>
            <View style={s.suggestRow}>
              {myGroups.slice(1, 4).map((g: any) => (
                <DiscoverCard key={g.id} group={g} onAction={() => { try { navigation.navigate('WebMyGroup' as any, { groupId: g.id }); } catch { /* no-op */ } }} actionLabel="Open" />
              ))}
            </View>
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <H3>Discover groups</H3>
          <View style={s.tabsBar}>
            {(['open', 'all'] as const).map((t) => (
              <Pressable key={t} style={[s.tabBtn, groupTab === t && s.tabBtnActive]} onPress={() => setGroupTab(t)}>
                <Text style={[s.tabBtnText, groupTab === t && s.tabBtnTextActive]}>
                  {t === 'open' ? 'Open' : 'All'}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search groups by name or city"
          placeholderTextColor={C.ink3}
          accessibilityLabel="Search groups"
          style={s.search}
        />
        {filteredDiscover.length === 0 ? (
          <Card style={{ padding: 32, alignItems: 'center' }}>
            <Sub>{q && tabDiscover.length > 0
              ? `No groups match "${query.trim()}". Try another name or city.`
              : groupTab === 'open' && discover.length > 0
                ? 'Every public group is full right now. Check the All tab, or create your own group.'
                : 'No public groups yet — be the first to create one in your city.'}</Sub>
          </Card>
        ) : (
          <View style={s.suggestRow}>
            {filteredDiscover.slice(0, 6).map((g: any) => (
              <DiscoverCard
                key={g.id}
                group={g}
                onAction={() => { if ((g.member_count ?? 0) >= (g.max_members || 4)) { try { navigation.navigate('WebGroupInfo' as any, { id: g.id }); } catch { /* no-op */ } } else onJoin(g); }}
                actionLabel={(g.member_count ?? 0) >= (g.max_members || 4) ? 'Full · View' : joining === g.id ? 'Joining…' : 'Join group'}
              />
            ))}
          </View>
        )}
        {filteredDiscover.length > 6 ? (
          <View style={{ alignItems: 'center', marginTop: 8 }}>
            <Button label={`See all open groups (${filteredDiscover.length})`} variant="outline" onPress={() => { try { navigation.navigate('WebOpenGroups' as any); } catch { /* no-op */ } }} />
          </View>
        ) : null}
      </ScrollView>
    </WebPage>
  );
}

function fmtDate(v: any): string {
  if (!v) return 'TBD';
  const d = new Date(v);
  if (isNaN(d.getTime())) return 'TBD';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function PrimaryGroupCard({ group, onManage }: { group: any; onManage: () => void }) {
  const members = group.members || [];
  const budgetMin = group.budget_min;
  const budgetMax = group.budget_max;
  const combined = (budgetMin != null && budgetMax != null)
    ? `$${Number(budgetMin).toLocaleString()} - $${Number(budgetMax).toLocaleString()}`
    : '—';
  const moveIn = fmtDate(group.move_in_date);

  return (
    <Card elevated style={{ marginBottom: 32 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
        <View style={{ flex: 1 }}>
          <View style={{ marginBottom: 8 }}>
            <Badge variant={group.is_archived ? 'neutral' : 'success'}>{group.is_archived ? 'Archived' : 'Active'}</Badge>
          </View>
          <H2 style={{ marginBottom: 4 }}>{group.name}</H2>
          <Sub>
            {group.description ||
              `${members.length} of ${group.max_members || 4} members · Move in ${moveIn}${group.city ? ` · ${group.city}` : ''}`}
          </Sub>
        </View>
        <Button label="Manage" variant="outline" size="sm" onPress={onManage} />
      </View>

      <View style={s.membersRow}>
        {members.length === 0 ? (
          <Sub>No members yet — invite roommates to get started.</Sub>
        ) : members.slice(0, 4).map((m: any, i: number) => (
          <View key={m.user_id || i} style={s.memberTile}>
            <Avatar initials={initialsOf(displayNameOf(m, '') || m.user_id)} size={56} gradient={AV_GRADIENTS[i % AV_GRADIENTS.length]} />
            <Text style={{ fontWeight: '600', color: C.ink, marginTop: 12 }}>{displayNameOf(m, '') || `Member ${i + 1}`}</Text>
            <Text style={{ fontSize: 13, color: C.ink3, marginTop: 2 }}>{m.role === 'admin' ? 'Admin' : 'Member'}</Text>
          </View>
        ))}
      </View>

      <View style={s.kpiRow}>
        <View style={s.kpiCard}>
          <Text style={{ fontSize: 22, fontWeight: '800', color: C.primary }}>{combined}</Text>
          <Text style={{ fontSize: 12, color: C.ink3, marginTop: 4, textAlign: 'center' }}>Budget range</Text>
        </View>
        <View style={s.kpiCard}>
          <Text style={{ fontSize: 22, fontWeight: '800', color: C.secondary }}>{members.length}/{group.max_members || 4}</Text>
          <Text style={{ fontSize: 12, color: C.ink3, marginTop: 4, textAlign: 'center' }}>Members</Text>
        </View>
        <View style={s.kpiCard}>
          <Text style={{ fontSize: 22, fontWeight: '800', color: C.info }}>{moveIn}</Text>
          <Text style={{ fontSize: 12, color: C.ink3, marginTop: 4, textAlign: 'center' }}>Move-in</Text>
        </View>
        <View style={s.kpiCard}>
          <Text style={{ fontSize: 22, fontWeight: '800', color: C.success }}>{group.city || group.state || '—'}</Text>
          <Text style={{ fontSize: 12, color: C.ink3, marginTop: 4, textAlign: 'center' }}>Searching in</Text>
        </View>
      </View>
    </Card>
  );
}

function DiscoverCard({ group, onAction, actionLabel }: { group: any; onAction: () => void; actionLabel: string }) {
  const count = group.member_count ?? (group.members || []).length;
  const max = group.max_members || 4;
  const moveIn = fmtDate(group.move_in_date);
  const budget = (group.budget_min != null && group.budget_max != null)
    ? `$${Number(group.budget_min).toLocaleString()} - $${Number(group.budget_max).toLocaleString()}`
    : 'Budget TBD';

  return (
    <Card style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
        <Text style={{ fontWeight: '700', color: C.ink, fontSize: 15, flex: 1 }}>{group.name}</Text>
        <Badge variant={count < max ? 'success' : 'neutral'}>{count}/{max}</Badge>
      </View>
      <Row icon="map-pin" text={[group.city, group.state].filter(Boolean).join(', ') || 'Location TBD'} />
      <Row icon="dollar-sign" text={budget} />
      <Row icon="calendar" text={`Move in ${moveIn}`} />
      <View style={{ height: 14 }} />
      <Button label={actionLabel} variant="outline" size="sm" full onPress={onAction} />
    </Card>
  );
}

function Row({ icon, text }: { icon: keyof typeof Feather.glyphMap; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
      <Feather name={icon} size={12} color={C.ink3} />
      <Text style={{ color: C.ink3, fontSize: 13 }}>{text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  search: { marginBottom: 16, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, fontSize: 14, color: C.ink, backgroundColor: C.bg },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  h1: { fontSize: 26, fontWeight: '800', color: C.ink, letterSpacing: -0.5 },
  membersRow: {
    flexDirection: 'row', gap: 24, padding: 24, backgroundColor: C.bg2,
    borderRadius: R.md, marginBottom: 20, justifyContent: 'space-around',
  },
  memberTile: { alignItems: 'center', flex: 1 },
  kpiRow: { flexDirection: 'row', gap: 12, marginBottom: 8 },
  kpiCard: {
    flex: 1, padding: 16, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: C.line, borderRadius: R.md, backgroundColor: C.bg,
  },
  suggestRow: { flexDirection: 'row', gap: 16, flexWrap: 'wrap' },
  tabsBar: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 999, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line },
  tabBtn: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999 },
  tabBtnActive: { backgroundColor: C.primary },
  tabBtnText: { fontSize: 13, color: C.ink3, fontWeight: '600' },
  tabBtnTextActive: { color: '#fff', fontWeight: '700' },
});
