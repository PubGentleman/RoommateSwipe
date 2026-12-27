import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, ActivityIndicator, TextInput, useWindowDimensions } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, Card, Avatar, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify, confirmAction, withTimeout } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getMyGroups, getOpenGroupsPublic, joinGroup } from '../../services/groupService';
import { displayNameOf, safeInitials } from '../../utils/displayName';
import { GroupFacts } from './_groupInvite';
import {
  listMyGroupInvites, listMyDeclinedInviteGroupIds, listGroupSuggestions, respondToGroupInvite, respondToSuggestion, getGroupCard, getGroupFit,
  type MyInviteRow, type SuggestionRow, type GroupCard,
} from '../../services/groupInviteService';
import type { GroupFit } from '../../utils/groupFit';
import { dealbreakerNote, friendlyInviteError } from '../../utils/groupInvite';
import { parseLocalDate } from '../../utils/dateUtils';
import { formatGroupBudget } from '../../utils/groupBudget';
import { GroupMemberStack, pointerCursor } from '../../components/groups/GroupMemberStack';
import { useGroupCardMembers } from '../../hooks/useGroupCardMembers';
import type { GroupCardMember } from '../../utils/groupCardMembers';

import { palette } from '../../constants/tokens';
type GroupRow = any;

/** Active members in join order, the same order /WebMyGroup shows (getGroupMembers orders by joined_at). */
function orderedMembers(members: any[]): any[] {
  return members
    .filter((m) => !m?.status || m.status === 'active')
    .slice()
    .sort((a, b) => String(a?.joined_at || '').localeCompare(String(b?.joined_at || '')));
}

function initialsOf(name?: string) {
  return safeInitials(name);
}

const AV_GRADIENTS: [string, string][] = [
  [palette.coral, '#FFA500'], ['#4ECDC4', '#5B7FFF'], ['#3ECF8E', '#4ECDC4'],
  [palette.amber, palette.coral], ['#5B7FFF', palette.amber], ['#FFA500', palette.coral],
];

export default function WebGroupsScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const isNarrow = width < 520;
  const [groupTab, setGroupTab] = useState<'all' | 'open'>('open');
  const [myGroups, setMyGroups] = useState<GroupRow[]>([]);
  const [discover, setDiscover] = useState<GroupRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [invites, setInvites] = useState<MyInviteRow[]>([]);
  const [declinedGroupIds, setDeclinedGroupIds] = useState<Set<string>>(new Set());
  const [suggestions, setSuggestions] = useState<SuggestionRow[]>([]);
  const [answering, setAnswering] = useState<string | null>(null);

  const loadedOnce = React.useRef(false);
  const load = useCallback(async () => {
    // Leave-group glitch fix: only the very first load swaps the page for a spinner; later focus reloads refresh in
    // place so returning from a group you just left doesn't flicker.
    if (!loadedOnce.current) setLoading(true);
    try {
      const [mine, all] = await withTimeout(Promise.all([
        user ? getMyGroups(user.id) : Promise.resolve([]),
        getOpenGroupsPublic(),
      ]), 10000, 'groups');
      setMyGroups(mine || []);
      const myIds = new Set((mine || []).map((g: any) => g.id));
      // group-invites-1215: invites waiting for me, and member suggestions waiting for me as an admin.
      // Never show a pending direct invite card for a group the user is already a member of (e.g. joined via share link).
      Promise.all([
        listMyGroupInvites(),
        listGroupSuggestions(null),
        user ? listMyDeclinedInviteGroupIds(user.id) : Promise.resolve([] as string[]),
      ])
        .then(([inv, sug, decIds]) => {
          setInvites(inv.filter((x) => !myIds.has(x.group_id)));
          setSuggestions(sug.filter((x) => x.status === 'pending'));
          setDeclinedGroupIds(new Set(decIds));
        })
        .catch(() => { /* no-op */ });
      setDiscover((all || []).filter((g: any) => !myIds.has(g.id) && !g.is_member));
    } catch (e: any) {
      notify(e?.message || 'Could not load groups');
    } finally {
      loadedOnce.current = true;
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
    if (declinedGroupIds.has(g.id)) {
      if (!(await confirmAction(`You previously declined an invite to "${g.name || 'this group'}". Join anyway?`))) return;
    }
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
  const cardMemberIds = useMemo(() => [...myGroups.map((g: any) => g.id), ...discover.map((g: any) => g.id)], [myGroups, discover]);
  const cardMembers = useGroupCardMembers(cardMemberIds, !!user?.id);
  const openGroupDetail = (id: string) => {
    if (!id) return;
    try { navigation.navigate('WebGroupInfo' as any, { id, groupId: id }); } catch { /* no-op */ }
  };

  const answerInvite = async (inv: MyInviteRow, accept: boolean) => {
    setAnswering(inv.id);
    try {
      const r = await respondToGroupInvite(inv.id, accept);
      notify(accept ? `You joined "${inv.group_name}"` : 'Invite declined');
      if (accept) { try { navigation.navigate('WebMessages' as any, { groupId: r.groupId || inv.group_id }); } catch { /* no-op */ } }
      await load();
    } catch (e) { notify(friendlyInviteError(e)); await load(); } finally { setAnswering(null); }
  };
  const answerSuggestion = async (sg: SuggestionRow, approve: boolean) => {
    setAnswering(sg.id);
    try {
      await respondToSuggestion(sg.id, approve);
      notify(approve ? `Invite sent to ${sg.invitee_name}` : 'Suggestion declined');
      await load();
    } catch (e) { notify(friendlyInviteError(e)); await load(); } finally { setAnswering(null); }
  };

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
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: isNarrow ? 16 : 32 }}>
        <View style={s.headerRow}>
          <View style={{ flexShrink: 1, minWidth: 0 }}>
            <Text style={s.h1}>My groups</Text>
            <Sub>Browse listings and plan together</Sub>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Button label="Swipe groups" variant="outline" onPress={() => navigation.navigate('WebGroupSwipe' as any)} />
            <Button label="Search & filters" variant="outline" onPress={() => navigation.navigate('WebOpenGroups' as any)} />
            <Button label="+ Create group" onPress={onCreate} />
          </View>
        </View>

        {primaryGroup ? <PrimaryGroupCard group={primaryGroup} onManage={onManagePrimary} onOpen={() => openGroupDetail(primaryGroup.id)} previewMembers={cardMembers[primaryGroup.id]} /> : (
          <Card style={{ marginBottom: 32, padding: 32, alignItems: 'center' }}>
            <H3 style={{ marginBottom: 8 }}>You're not in a group yet</H3>
            <Sub style={{ marginBottom: 18, textAlign: 'center', maxWidth: 420 }}>Create your own group and invite roommates, or browse open groups below and join one.</Sub>
            <Button label="+ Create your group" onPress={onCreate} />
          </Card>
        )}

        {invites.length > 0 ? (
          <View style={{ marginBottom: 28 }} testID="groups-pending-invites">
            <H3 style={{ marginBottom: 12 }}>Group invites</H3>
            {invites.map((inv) => (
              <InviteRowCard key={inv.id} inv={inv} viewerId={user?.id || ''} busy={answering === inv.id}
                onJoin={() => answerInvite(inv, true)} onDecline={() => answerInvite(inv, false)} />
            ))}
          </View>
        ) : null}

        {suggestions.length > 0 ? (
          <View style={{ marginBottom: 28 }} testID="groups-pending-suggestions">
            <H3 style={{ marginBottom: 12 }}>Member suggestions to review</H3>
            {suggestions.map((sg) => (
              <Card key={sg.id} style={{ marginBottom: 10 }}>
                <View testID={`suggestion-${sg.id}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <Text style={{ flex: 1, color: C.ink, minWidth: 220 }}>
                    {`${sg.suggester_name} suggested adding ${sg.invitee_name} to "${sg.group_name}"`}
                  </Text>
                  <Pressable testID="suggestion-approve" disabled={answering === sg.id} onPress={() => answerSuggestion(sg, true)} style={[s.smallBtn, { backgroundColor: C.primary, borderColor: C.primary }]}>
                    <Text style={{ color: C.onPrimary, fontWeight: '700' }}>Approve</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="Decline suggestion" testID="suggestion-decline" disabled={answering === sg.id} onPress={() => answerSuggestion(sg, false)} style={s.smallBtn}>
                    <Text style={{ color: C.ink, fontWeight: '700' }}>Decline</Text>
                  </Pressable>
                </View>
              </Card>
            ))}
          </View>
        ) : null}

        {myGroups.length > 1 ? (
          <View style={{ marginBottom: 32 }} testID="groups-other-mine">
            <H3 style={{ marginBottom: 12 }}>Other groups you're in</H3>
            <View style={[s.suggestRow, { flexWrap: 'wrap' }]}>
              {myGroups.slice(1).map((g: any) => (
                <DiscoverCard narrow={isNarrow} key={g.id} group={g} members={cardMembers[g.id]} onOpen={() => openGroupDetail(g.id)} onAction={() => { try { navigation.navigate('WebMyGroup' as any, { groupId: g.id }); } catch { /* no-op */ } }} actionLabel="Open" />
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
          <View style={[s.suggestRow, isNarrow ? { flexDirection: 'column' } : null]}>
            {filteredDiscover.slice(0, 6).map((g: any) => (
              <DiscoverCard
                narrow={isNarrow}
                key={g.id}
                group={g}
                members={cardMembers[g.id]}
                onOpen={() => openGroupDetail(g.id)}
                viewerId={user?.id}
                showFit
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
  const d = parseLocalDate(v);
  if (!d) return 'TBD';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function PrimaryGroupCard({ group, onManage, onOpen, previewMembers }: { group: any; onManage: () => void; onOpen?: () => void; previewMembers?: GroupCardMember[] }) {
  const members = group.members || [];
  const budgetMin = group.budget_min;
  const budgetMax = group.budget_max;
  const combined = formatGroupBudget({ budget_min: budgetMin, budget_max: budgetMax });
  const moveIn = fmtDate(group.move_in_date);

  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`View ${group.name || 'group'} and its members`}
      testID={`group-card-${group.id}`}
      style={({ pressed, hovered }: any) => [pointerCursor, hovered ? { opacity: 0.96 } : null, pressed ? { opacity: 0.9 } : null, { marginBottom: 32 }]}
    >
    <Card elevated>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <View style={{ flex: 1, minWidth: 200 }}>
          <View style={{ marginBottom: 8 }}>
            <Badge variant={group.is_archived ? 'neutral' : 'success'}>{group.is_archived ? 'Archived' : 'Active'}</Badge>
          </View>
          <H2 style={{ marginBottom: 4 }}>{group.name}</H2>
          <GroupMemberStack members={previewMembers ?? members.map((m: any) => ({ id: m.user_id, name: displayNameOf(m.user, '') || displayNameOf(m, '') || 'Member', photo: m.user?.avatar_url || null }))} />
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
        ) : orderedMembers(members).slice(0, 4).map((m: any, i: number) => {
          const name = displayNameOf(m.user, '') || displayNameOf(m, '') || 'Member';
          return (
          <View key={m.user_id || i} style={s.memberTile}>
            <Avatar initials={initialsOf(name)} size={56} gradient={AV_GRADIENTS[i % AV_GRADIENTS.length]} />
            <Text style={{ fontWeight: '600', color: C.ink, marginTop: 12 }} numberOfLines={1}>{name}</Text>
            <Text style={{ fontSize: 13, color: C.ink3, marginTop: 2 }}>{m.role === 'admin' || m.role === 'leader' ? 'Admin' : 'Member'}</Text>
          </View>
          );
        })}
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
    </Pressable>
  );
}

function InviteRowCard({ inv, viewerId, busy, onJoin, onDecline }: { inv: MyInviteRow; viewerId: string; busy: boolean; onJoin: () => void; onDecline: () => void }) {
  const [card, setCard] = useState<GroupCard | null>(null);
  const [fit, setFit] = useState<GroupFit | null>(null);
  useEffect(() => {
    let live = true;
    getGroupCard(inv.group_id).then((c) => {
      if (!live) return;
      setCard(c);
      if (c && viewerId) getGroupFit(viewerId, c.members.map((m) => m.id)).then((f) => { if (live) setFit(f); }).catch(() => {});
    });
    return () => { live = false; };
  }, [inv.group_id, viewerId]);
  return (
    <Card style={{ marginBottom: 10 }}>
      <View testID={`pending-invite-${inv.id}`} style={{ gap: 6 }}>
        <Text style={{ fontWeight: '800', color: C.ink, fontSize: 15 }}>{inv.group_name}</Text>
        <Sub>{`Invited by ${inv.inviter_name} · expires ${new Date(inv.expires_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`}</Sub>
        <GroupFacts card={card} fit={fit} />
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
          <Pressable testID="pending-invite-join" disabled={busy} onPress={onJoin} style={[s.smallBtn, { backgroundColor: C.primary, borderColor: C.primary }]}>
            <Text style={{ color: C.onPrimary, fontWeight: '700' }}>{busy ? 'Working…' : 'Join'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Decline invite" testID="pending-invite-decline" disabled={busy} onPress={onDecline} style={s.smallBtn}>
            <Text style={{ color: C.ink, fontWeight: '700' }}>Decline</Text>
          </Pressable>
        </View>
      </View>
    </Card>
  );
}

/** Overall match with the viewer for a group they're not in, plus a dealbreaker note so a high average can't hide a bad pair. */
function DiscoverFit({ groupId, viewerId }: { groupId: string; viewerId?: string }) {
  const [fit, setFit] = useState<GroupFit | null>(null);
  useEffect(() => {
    let live = true;
    if (!viewerId) return;
    getGroupCard(groupId).then((c) => {
      if (live && c && c.members.length) getGroupFit(viewerId, c.members.map((m) => m.id)).then((f) => { if (live) setFit(f); }).catch(() => {});
    });
    return () => { live = false; };
  }, [groupId, viewerId]);
  if (!fit || fit.overall == null) return null;
  const note = dealbreakerNote(fit.dealbreakers);
  return (
    <View style={{ marginBottom: 4 }}>
      <Text testID="discover-group-score" style={{ color: '#16A34A', fontWeight: '800', fontSize: 13 }}>{`${fit.overall}% match with you`}</Text>
      {note ? <Text testID="group-dealbreaker-note" style={{ color: '#B45309', fontWeight: '700', fontSize: 12 }}>{note}</Text> : null}
    </View>
  );
}

function DiscoverCard({ narrow, group, onAction, actionLabel, viewerId, showFit, members: previewMembers, onOpen }: { group: any; onAction: () => void; actionLabel: string; viewerId?: string; showFit?: boolean; members?: GroupCardMember[]; onOpen?: () => void; narrow?: boolean }) {
  const count = group.member_count ?? (group.members || []).length;
  const max = group.max_members || 4;
  const moveIn = fmtDate(group.move_in_date);
  const budget = (group.budget_min != null && group.budget_max != null)
    ? `$${Number(group.budget_min).toLocaleString()} - $${Number(group.budget_max).toLocaleString()}`
    : 'Budget TBD';

  const stop = (e: any) => { try { e?.stopPropagation?.(); } catch { /* no-op */ } };
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`View ${group.name || 'group'} and the people in it`}
      testID={`group-card-${group.id}`}
      style={({ pressed, hovered }: any) => [narrow ? { width: '100%' } : { flex: 1 }, pointerCursor, hovered ? { transform: [{ translateY: -2 }] } : null, pressed ? { opacity: 0.9 } : null]}
    >
    <Card style={[{ flex: 1 }, { minWidth: 220 }]}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
        <Text style={{ fontWeight: '700', color: C.ink, fontSize: 15, flex: 1 }}>{group.name}</Text>
        <Badge variant={count < max ? 'success' : 'neutral'}>{count}/{max}</Badge>
      </View>
      <Row icon="map-pin" text={[group.city, group.state].filter(Boolean).join(', ') || 'Location TBD'} />
      <Row icon="dollar-sign" text={budget} />
      <Row icon="calendar" text={`Move in ${moveIn}`} />
      <GroupMemberStack members={previewMembers} loaded={previewMembers !== undefined} />
      {showFit && group?.id ? <DiscoverFit groupId={group.id} viewerId={viewerId} /> : null}
      <View style={{ height: 14 }} />
      <View onStartShouldSetResponder={() => true}>
        <Button label={actionLabel} variant="outline" size="sm" full onPress={(...a: any[]) => { stop(a[0]); onAction(); }} />
      </View>
      <Text style={{ marginTop: 8, textAlign: 'center', color: C.ink3, fontSize: 12 }}>Tap to see who's in this group</Text>
    </Card>
    </Pressable>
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
  smallBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  search: { marginBottom: 16, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, fontSize: 14, color: C.ink, backgroundColor: C.bg },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 12 },
  h1: { fontSize: 26, fontWeight: '800', color: C.ink, letterSpacing: -0.5 },
  membersRow: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 16, padding: 16, backgroundColor: C.bg2,
    borderRadius: R.md, marginBottom: 20, justifyContent: 'space-around',
  },
  memberTile: { alignItems: 'center', flexGrow: 1, minWidth: 72 },
  kpiRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 8 },
  kpiCard: {
    flexGrow: 1, flexBasis: 0, minWidth: 130, padding: 14, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: C.line, borderRadius: R.md, backgroundColor: C.bg,
  },
  suggestRow: { flexDirection: 'row', gap: 16, flexWrap: 'wrap' },
  tabsBar: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 999, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line },
  tabBtn: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999 },
  tabBtnActive: { backgroundColor: C.primary },
  tabBtnText: { fontSize: 13, color: C.ink3, fontWeight: '600' },
  tabBtnTextActive: { color: C.onPrimary, fontWeight: '700' },
});
