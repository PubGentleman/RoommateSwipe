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
import { pointerCursor } from '../../components/groups/GroupMemberStack';
import { LiveG1Card, G1Grid } from '../../components/groups/LiveG1Card';
import { G1, fromGroupRow } from '../../utils/groupG1';
import { ReportBlockModal } from '../../components/ReportBlockModal';
import { reportGroup } from '../../services/moderationService';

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
  [palette.coral, '#FFA500'], ['#15803D', '#166534'], ['#15803D', '#3ECF8E'],
  [palette.amber, palette.coral], ['#374151', palette.amber], ['#FFA500', palette.coral],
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
  const [reportTarget, setReportTarget] = useState<any | null>(null);
  const openGroupDetail = (id: string) => {
    if (!id) return;
    try { navigation.navigate('WebRoommateGroupDetail' as any, { id, groupId: id }); } catch { /* no-op */ }
  };
  const openGroupInfo = (id: string) => {
    if (!id) return;
    try { navigation.navigate('WebGroupInfo' as any, { id, groupId: id }); } catch { /* no-op */ }
  };
  const openChat = (id: string) => { try { navigation.navigate('WebMessages' as any, { groupId: id }); } catch { /* no-op */ } };
  const wide = width >= 1100;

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
      <ScrollView style={{ flex: 1, backgroundColor: G1.canvas }} contentContainerStyle={{ padding: isNarrow ? 16 : 32, width: '100%', maxWidth: 1320, alignSelf: 'center' }}>
        <View style={s.headerRow}>
          <View style={{ flexShrink: 1, minWidth: 0 }}>
            <Text style={s.h1}>My groups</Text>
            <Sub>Browse listings and plan together</Sub>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', maxWidth: '100%', flexShrink: 1 }}>
            <Button label="Swipe groups" variant="outline" onPress={() => navigation.navigate('WebGroupSwipe' as any)} />
            <Button label="Search & filters" variant="outline" onPress={() => navigation.navigate('WebOpenGroups' as any)} />
            <Button label="+ Create group" onPress={onCreate} />
          </View>
        </View>

        <View style={wide && primaryGroup ? { flexDirection: 'row', gap: 20, alignItems: 'flex-start' } : null}>
        <View style={wide && primaryGroup ? { width: 440 } : null}>
        {primaryGroup ? <PrimaryGroupCard group={primaryGroup} viewerId={user?.id} onManage={onManagePrimary} onChat={() => openChat(primaryGroup.id)} onInfo={() => openGroupInfo(primaryGroup.id)} onOpen={() => openGroupDetail(primaryGroup.id)} /> : (
          <Card style={{ marginBottom: 32, padding: 32, alignItems: 'center' }}>
            <H3 style={{ marginBottom: 8 }}>You're not in a group yet</H3>
            <Sub style={{ marginBottom: 18, textAlign: 'center', maxWidth: 420 }}>Create your own group and invite roommates, or browse open groups below and join one.</Sub>
            <Button label="+ Create your group" onPress={onCreate} />
          </Card>
        )}

        </View>
        <View style={wide && primaryGroup ? { flex: 1, minWidth: 0 } : null}>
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
            <G1Grid max={2}>
              {myGroups.slice(1).map((g: any) => (
                <PrimaryGroupCard key={g.id} group={g} viewerId={user?.id} onChat={() => openChat(g.id)} onInfo={() => openGroupInfo(g.id)} onOpen={() => openGroupDetail(g.id)} onManage={() => { try { navigation.navigate('WebMyGroup' as any, { groupId: g.id }); } catch { /* no-op */ } }} />
              ))}
            </G1Grid>
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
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
          <G1Grid max={wide && primaryGroup ? 2 : 3}>
            {filteredDiscover.slice(0, 6).map((g: any) => (
              <DiscoverCard
                key={g.id}
                group={g}
                onOpen={() => openGroupDetail(g.id)}
                onReport={() => setReportTarget(g)}
                onAction={() => { if ((g.member_count ?? 0) >= (g.max_members || 4)) openGroupDetail(g.id); else onJoin(g); }}
                actionLabel={(g.member_count ?? 0) >= (g.max_members || 4) ? 'Full · View' : joining === g.id ? 'Joining…' : 'Join group'}
              />
            ))}
          </G1Grid>
        )}
        {filteredDiscover.length > 6 ? (
          <View style={{ alignItems: 'center', marginTop: 8 }}>
            <Button label={`See all open groups (${filteredDiscover.length})`} variant="outline" onPress={() => { try { navigation.navigate('WebOpenGroups' as any); } catch { /* no-op */ } }} />
          </View>
        ) : null}
        </View>
        </View>
      </ScrollView>
      <ReportBlockModal
        visible={!!reportTarget}
        onClose={() => setReportTarget(null)}
        userName={reportTarget?.name || 'Group'}
        type="group"
        onReport={async (reason: string) => { if (!(reportTarget && user)) throw new Error('Sign in and pick what you are reporting, then try again.'); await reportGroup(user.id, reportTarget.id, reason); }}
      />
    </WebPage>
  );
}

function fmtDate(v: any): string {
  const d = parseLocalDate(v);
  if (!d) return 'TBD';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function PrimaryGroupCard({ group, viewerId, onManage, onChat, onInfo, onOpen }: { group: any; viewerId?: string; onManage: () => void; onChat: () => void; onInfo: () => void; onOpen?: () => void }) {
  const model = useMemo(() => {
    const members = orderedMembers(group.members || []);
    const g = fromGroupRow({ ...group, members, member_count: members.length || group.member_count });
    const me = members.find((m: any) => m.user_id === viewerId);
    return { ...g, isAdmin: !!viewerId && (group.created_by === viewerId || me?.role === 'admin' || me?.role === 'leader'), roomsNeeded: members.length || null };
  }, [group, viewerId]);
  return (
    <View testID={`group-card-${group.id}`} style={[pointerCursor, { marginBottom: 24 }]}>
      <LiveG1Card
        group={model}
        variant="mine"
        onOpen={onOpen}
        statuses={group.listing ? [{ key: 'linked', label: 'Property linked', icon: 'home' }] : []}
        actions={[
          { key: 'chat', label: 'Chat', icon: 'message-circle', kind: 'primary', onPress: onChat },
          { key: 'manage', label: 'Manage', onPress: onManage },
          { key: 'info', icon: 'info', a11y: 'Group info', onPress: onInfo },
        ]}
      />
    </View>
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

function DiscoverCard({ group, onAction, actionLabel, onOpen, onReport }: { group: any; onAction: () => void; actionLabel: string; onOpen?: () => void; onReport?: () => void }) {
  const model = useMemo(() => fromGroupRow(group), [group]);
  const full = (group.member_count ?? 0) >= (group.max_members || 4);
  return (
    <View testID={`group-card-${group.id}`} style={pointerCursor}>
      <LiveG1Card
        group={model}
        variant="open"
        onOpen={onOpen}
        actions={[
          { key: 'join', label: actionLabel, kind: 'primary', onPress: onAction, disabled: actionLabel === 'Joining…' },
          ...(full || !onOpen ? [] : [{ key: 'view', label: 'View group', onPress: onOpen }]),
          ...(onReport ? [{ key: 'report', icon: 'flag', a11y: 'Report group', onPress: onReport }] : []),
        ]}
      />
    </View>
  );
}

const s = StyleSheet.create({
  smallBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  search: { marginBottom: 16, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, minHeight: 44, color: C.ink, backgroundColor: C.bg },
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
  tabBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999 },
  tabBtnActive: { backgroundColor: C.primary },
  tabBtnText: { fontSize: 14, color: C.ink3, fontWeight: '600' },
  tabBtnTextActive: { color: '#111111', fontWeight: '700' },
});
