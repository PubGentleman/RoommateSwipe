import { filterGroups as b5FilterGroups, parseMoney as b5Money, parseDateInput as b5Date, DEFAULT_GROUP_FILTERS as B5_DEFAULT_FILTERS } from '../../utils/groupBrowse';
import { B5Field, B5Input, B5Link } from '../../components/groups/batch5/Batch5UI';
import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { getMyGroups, getOpenGroupsPublic, joinGroup } from '../../services/groupService';
import { notify, confirmAction, withTimeout } from './_actions';
import {
  listMyGroupInvites, listMyDeclinedInviteGroupIds, listGroupSuggestions, respondToGroupInvite, respondToSuggestion,
  type MyInviteRow, type SuggestionRow,
} from '../../services/groupInviteService';
import { friendlyInviteError } from '../../utils/groupInvite';
import { formatGroupBudget } from '../../utils/groupBudget';
import { ReportBlockModal } from '../../components/ReportBlockModal';
import { reportGroup } from '../../services/moderationService';
import { GroupCard } from '../../components/deck/UnifiedCards';
import { b5GroupSummary, b5Initials } from '../../components/groups/batch5/groupSummary';
import { B5Page, B5CardGrid, B5TwoCol } from '../../components/groups/batch5/Batch5Page';
import {
  B5, B5Avatar, B5Badge, B5Button, B5ButtonRow, B5Card, B5Chip, B5Chips, B5Flex, B5H1, B5H3, B5Muted, B5RowBetween, B5RowStart,
  B5SectionLabel, B5Strong, useB5Desktop,
} from '../../components/groups/batch5/Batch5UI';

type GroupRow = any;
type ChipKey = 'all' | 'brooklyn' | 'queens' | 'manhattan' | 'open';
const CHIPS: { key: ChipKey; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'brooklyn', label: 'Brooklyn' },
  { key: 'queens', label: 'Queens' },
  { key: 'manhattan', label: 'Manhattan' },
  { key: 'open', label: 'Open spots' },
];

function inBorough(g: any, borough: string): boolean {
  const desc = typeof g?.description === 'string' ? g.description : '';
  const hay = [g?.city, g?.state, ...(Array.isArray(g?.preferred_neighborhoods) ? g.preferred_neighborhoods : []), ...(Array.isArray(g?.neighborhoods) ? g.neighborhoods : []), desc]
    .filter(Boolean).join(' ').toLowerCase();
  if (hay.includes(borough)) return true;
  // Neighborhood → borough fallback for the three borough chips in the Batch 5 render.
  const hoods: Record<string, string[]> = {
    brooklyn: ['williamsburg', 'bushwick', 'bed-stuy', 'bedford', 'greenpoint', 'park slope', 'crown heights', 'fort greene', 'clinton hill', 'prospect', 'flatbush', 'dumbo', 'cobble hill', 'gowanus', 'sunset park', 'bay ridge', 'bushwick'],
    queens: ['astoria', 'sunnyside', 'long island city', 'lic', 'jackson heights', 'flushing', 'ridgewood', 'forest hills', 'woodside', 'elmhurst'],
    manhattan: ['harlem', 'east village', 'west village', 'lower east side', 'chelsea', 'soho', 'midtown', 'upper west', 'upper east', 'washington heights', 'inwood', 'hells kitchen', "hell's kitchen", 'financial district', 'murray hill', 'gramercy', 'chinatown', 'tribeca'],
  };
  return (hoods[borough] || []).some((h) => hay.includes(h));
}

/** R05 — Groups list (Batch 5). */
export default function WebGroupsScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const desktop = useB5Desktop();
  const [myGroups, setMyGroups] = useState<GroupRow[]>([]);
  const [discover, setDiscover] = useState<GroupRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [joining, setJoining] = useState<string | null>(null);
  const [chip, setChip] = useState<ChipKey>('all');
  const [invites, setInvites] = useState<MyInviteRow[]>([]);
  const [declinedGroupIds, setDeclinedGroupIds] = useState<Set<string>>(new Set());
  const [suggestions, setSuggestions] = useState<SuggestionRow[]>([]);
  const [answering, setAnswering] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<any | null>(null);

  const loadedOnce = React.useRef(false);
  const load = useCallback(async () => {
    if (!loadedOnce.current) setLoading(true);
    try {
      const [mine, all] = await withTimeout(Promise.all([
        user ? getMyGroups(user.id) : Promise.resolve([]),
        getOpenGroupsPublic(),
      ]), 10000, 'groups');
      setMyGroups(mine || []);
      const myIds = new Set((mine || []).map((g: any) => g.id));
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
      setLoadError(false);
    } catch {
      setLoadError(true);
    } finally {
      loadedOnce.current = true;
      setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [minBudget, setMinBudget] = useState('');
  const [maxBudget, setMaxBudget] = useState('');
  const [moveInBy, setMoveInBy] = useState('');
  const [filterSize, setFilterSize] = useState('');
  const filteredDiscover = useMemo(() => {
    const base = chip === 'open'
      ? discover.filter((g: any) => (g.member_count ?? 0) < (g.max_members || 4))
      : chip === 'all' ? discover : discover.filter((g: any) => inBorough(g, chip));
    const active = !!(b5Money(minBudget) || b5Money(maxBudget) || b5Date(moveInBy) || Number(filterSize));
    if (!active) return base;
    return b5FilterGroups(base, {
      ...B5_DEFAULT_FILTERS,
      minBudget: b5Money(minBudget),
      maxBudget: b5Money(maxBudget),
      moveInBy: b5Date(moveInBy),
      size: Number(filterSize) || null,
      minOpenSpots: 0,
    });
  }, [discover, chip, minBudget, maxBudget, moveInBy, filterSize]);

  const go = (route: string, params?: any) => { try { navigation.navigate(route as any, params); } catch { /* no-op */ } };
  const onCreate = () => go('WebGroupSetup');
  const openGroupDetail = (id: string) => { if (id) go('WebRoommateGroupDetail', { id, groupId: id }); };
  const openMyGroup = (id: string) => { if (id) go('WebMyGroup', { groupId: id }); };
  const openInvite = (id: string) => go('WebGroupInvite', id ? { groupId: id } : undefined);
  // Group chat opens the shared Messages thread (Batch 4 shared chat thread entry point).
  const openChat = (id: string) => go('WebMessages', { groupId: id });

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

  const answerInvite = async (inv: MyInviteRow, accept: boolean) => {
    setAnswering(inv.id);
    try {
      const r = await respondToGroupInvite(inv.id, accept);
      notify(accept ? `You joined "${inv.group_name}"` : 'Invite declined');
      if (accept) go('WebMessages', { groupId: r.groupId || inv.group_id });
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

  const primaryGroup = myGroups[0];

  const header = desktop ? (
    <View style={{ marginBottom: 18 }}>
      <B5H1 style={{ marginBottom: 18 }}>Groups</B5H1>
      <B5RowBetween style={{ flexWrap: 'wrap' }}>
        <B5Muted>Browse open groups, manage your active group, and respond to invites.</B5Muted>
        <B5Button label="+ Create group" onPress={onCreate} testID="groups-create" />
      </B5RowBetween>
    </View>
  ) : (
    <B5RowBetween>
      <View style={{ flexShrink: 1, minWidth: 0 }}>
        <B5H1>Groups</B5H1>
        <B5Muted>Browse listings and plan together</B5Muted>
      </View>
      <B5Button label="+ Create" onPress={onCreate} testID="groups-create" accessibilityLabel="Create group" />
    </B5RowBetween>
  );

  if (loading) {
    return (
      <B5Page testID="groups-loading">
        {header}
        {[0, 1].map((i) => (
          <View key={i} style={{ backgroundColor: B5.card, borderRadius: 16, borderWidth: 1, borderColor: B5.line, padding: 16, gap: 10 }}>
            <View style={{ height: 20, width: '55%', borderRadius: 6, backgroundColor: B5.bg }} />
            <View style={{ height: 14, width: '40%', borderRadius: 6, backgroundColor: B5.bg }} />
            <View style={{ height: 36, width: '70%', borderRadius: 999, backgroundColor: B5.bg }} />
          </View>
        ))}
        <ActivityIndicator color={B5.coral} />
      </B5Page>
    );
  }

  const errorBanner = loadError ? (
    <B5Card testID="groups-error">
      <B5RowBetween>
        <B5Strong style={{ flex: 1 }}>Couldn't load groups</B5Strong>
        <B5Button label="Try again" variant="outline" onPress={() => { loadedOnce.current = false; load(); }} />
      </B5RowBetween>
    </B5Card>
  ) : null;

  const invitesCard = invites.length > 0 ? (
    <View style={{ gap: 14 }} testID="groups-pending-invites">
      {invites.map((inv, idx) => {
        const budget = formatGroupBudget({ budget_min: (inv as any).budget_min ?? null, budget_max: (inv as any).budget_max ?? null });
        const meta = [
          `${inv.inviter_name} invited you`,
          `${inv.member_count}/${inv.max_members} filled`,
          budget && budget !== 'Budget TBD' ? budget + '/mo' : null,
        ].filter(Boolean).join(' · ');
        return (
          <B5Card key={inv.id} testID={`pending-invite-${inv.id}`}>
            <B5RowBetween>
              <B5SectionLabel>Group invites</B5SectionLabel>
              {idx === 0 ? <B5Badge label={`${invites.length} new`} tone="coral" /> : null}
            </B5RowBetween>
            <B5RowStart>
              <B5Avatar initials={b5Initials(inv.inviter_name)} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <B5H3>{inv.group_name}</B5H3>
                <B5Muted>{meta}</B5Muted>
              </View>
            </B5RowStart>
            <B5ButtonRow>
              <B5Flex><B5Button label={answering === inv.id ? 'Working…' : 'Accept'} onPress={() => answerInvite(inv, true)} disabled={answering === inv.id} full testID="pending-invite-join" /></B5Flex>
              <B5Flex><B5Button label="Decline" variant="outline" onPress={() => answerInvite(inv, false)} disabled={answering === inv.id} full testID="pending-invite-decline" accessibilityLabel="Decline invite" /></B5Flex>
            </B5ButtonRow>
          </B5Card>
        );
      })}
    </View>
  ) : null;

  const suggestionsCard = suggestions.length > 0 ? (
    <B5Card testID="groups-pending-suggestions">
      <B5SectionLabel>Member suggestions to review</B5SectionLabel>
      {suggestions.map((sg, i) => (
        <View key={sg.id} testID={`suggestion-${sg.id}`} style={{ gap: 12, paddingTop: i ? 12 : 0, borderTopWidth: i ? 1 : 0, borderTopColor: B5.line }}>
          <B5RowStart>
            <B5Avatar initials={b5Initials(sg.invitee_name)} tone={2} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <B5H3>{sg.invitee_name}</B5H3>
              <B5Muted>{`Suggested by ${sg.suggester_name}`}</B5Muted>
            </View>
          </B5RowStart>
          <B5ButtonRow>
            <B5Flex><B5Button label="Approve" onPress={() => answerSuggestion(sg, true)} disabled={answering === sg.id} full testID="suggestion-approve" /></B5Flex>
            <B5Flex><B5Button label="Decline" variant="outline" onPress={() => answerSuggestion(sg, false)} disabled={answering === sg.id} full testID="suggestion-decline" accessibilityLabel="Decline suggestion" /></B5Flex>
          </B5ButtonRow>
        </View>
      ))}
    </B5Card>
  ) : null;

  const activeCard = (g: any, label = 'Active group') => {
    const sum = b5GroupSummary(g);
    return (
      <GroupCard
        key={g.id}
        role="renter"
        name={sum.name}
        members={[]}
        testID={`group-card-${g.id}`}
        onOpen={() => openMyGroup(g.id)}
        list={{
          subtitle: sum.subtitle,
          badge: label,
          members: sum.members,
          filledLabel: sum.filledLabel,
          chips: sum.chips,
          footerLabel: 'Open My Group',
          onFooter: () => openMyGroup(g.id),
          actions: (
            <B5ButtonRow>
              <B5Flex><B5Button label="Group chat" onPress={() => openChat(g.id)} full /></B5Flex>
              <B5Flex><B5Button label="Invite" variant="outline" onPress={() => openInvite(g.id)} full /></B5Flex>
            </B5ButtonRow>
          ),
        }}
      />
    );
  };

  const activeBlock = (
    <View style={{ gap: desktop ? 16 : 14 }}>
      <B5SectionLabel>Your active group</B5SectionLabel>
      {primaryGroup ? activeCard(primaryGroup) : (
        <B5Card testID="groups-empty" style={{ alignItems: 'center', padding: 32 }}>
          <B5H3>You're not in a group yet</B5H3>
          <B5Muted style={{ textAlign: 'center' }}>Create your own group and invite roommates, or browse open groups below and join one.</B5Muted>
          <B5ButtonRow style={{ width: '100%' }}>
            <B5Flex><B5Button label="Create group" onPress={onCreate} full /></B5Flex>
            <B5Flex><B5Button label="Browse open groups" variant="outline" onPress={() => setChip('open')} full /></B5Flex>
          </B5ButtonRow>
        </B5Card>
      )}
      {myGroups.length > 1 ? (
        <View style={{ gap: 14 }} testID="groups-other-mine">
          <B5SectionLabel>Other groups you're in</B5SectionLabel>
          {myGroups.slice(1).map((g: any) => activeCard(g))}
        </View>
      ) : null}
    </View>
  );

  const discoverBlock = (
    <View style={{ gap: desktop ? 16 : 14 }}>
      <B5SectionLabel>Discover open groups</B5SectionLabel>
      <B5Chips>
        {CHIPS.map((c) => <B5Chip key={c.key} label={c.label} active={chip === c.key} onPress={() => setChip(c.key)} testID={`groups-chip-${c.key}`} />)}
      </B5Chips>
      <B5Link label={showMoreFilters ? 'Hide filters' : 'Budget, move-in & size filters'} onPress={() => setShowMoreFilters((v) => !v)} testID="groups-more-filters" />
      {showMoreFilters ? (
        <B5Card testID="groups-filter-panel">
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <B5Field label="Budget from" style={{ flex: 1 }}><B5Input accessibilityLabel="Filter min budget" value={minBudget} onChangeText={setMinBudget} placeholder="$ min" keyboardType="numeric" /></B5Field>
            <B5Field label="Budget up to" style={{ flex: 1 }}><B5Input accessibilityLabel="Filter max budget" value={maxBudget} onChangeText={setMaxBudget} placeholder="$ max" keyboardType="numeric" /></B5Field>
          </View>
          <B5Field label="Move in by"><B5Input accessibilityLabel="Filter move in by" value={moveInBy} onChangeText={setMoveInBy} placeholder="YYYY-MM-DD" /></B5Field>
          <B5Field label="Group size"><B5Input accessibilityLabel="Filter group size" value={filterSize} onChangeText={setFilterSize} placeholder="Any size" keyboardType="numeric" /></B5Field>
          <B5Link label="Clear filters" onPress={() => { setMinBudget(''); setMaxBudget(''); setMoveInBy(''); setFilterSize(''); }} />
        </B5Card>
      ) : null}
      {filteredDiscover.length === 0 ? (
        <B5Card style={{ alignItems: 'center', padding: 32 }}>
          <B5Muted style={{ textAlign: 'center' }}>No open groups match this filter yet.</B5Muted>
        </B5Card>
      ) : (
        <B5CardGrid>
          {filteredDiscover.map((g: any) => {
            const sum = b5GroupSummary(g);
            const full = (g.member_count ?? 0) >= (g.max_members || 4);
            return (
              <GroupCard
                key={g.id}
                role="renter"
                name={sum.name}
                members={[]}
                testID={`group-card-${g.id}`}
                onOpen={() => openGroupDetail(g.id)}
                list={{
                  subtitle: sum.subtitle,
                  badge: full ? 'Full' : 'Open group',
                  members: sum.members,
                  filledLabel: sum.filledLabel,
                  chips: sum.chips,
                  footerLabel: 'View group',
                }}
              />
            );
          })}
        </B5CardGrid>
      )}
    </View>
  );

  const right = (invitesCard || suggestionsCard) ? (
    <View style={{ gap: 16 }}>{invitesCard}{suggestionsCard}</View>
  ) : null;

  return (
    <B5Page testID="groups-list">
      <View style={{ gap: desktop ? 0 : 14 }}>
        {header}
        <View style={{ gap: 14, marginTop: desktop ? 0 : 0 }}>
          {errorBanner}
          {desktop ? (
            right ? (
              <B5TwoCol
                left={<View style={{ gap: 16 }}>{activeBlock}{discoverBlock}</View>}
                right={right}
              />
            ) : (
              <View style={{ gap: 16 }}>{activeBlock}{discoverBlock}</View>
            )
          ) : (
            <View style={{ gap: 14 }}>
              {invitesCard}
              {activeBlock}
              {discoverBlock}
              {suggestionsCard}
            </View>
          )}
        </View>
      </View>
      <ReportBlockModal
        visible={!!reportTarget}
        onClose={() => setReportTarget(null)}
        userName={reportTarget?.name || 'Group'}
        type="group"
        onReport={async (reason: string) => { if (!(reportTarget && user)) throw new Error('Sign in and pick what you are reporting, then try again.'); await reportGroup(user.id, reportTarget.id, reason); }}
      />
    </B5Page>
  );
}
