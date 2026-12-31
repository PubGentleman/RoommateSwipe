import { SuperStarIcon } from '../superMessage/SuperStarIcon';
import { SUPER_BORDER_COLOR, SUPER_SENT_BG, SUPER_EXPLAINER } from '../../constants/boostVsSuperCopy';
import { HostRenterGender, HostGroupGenderList } from '../../components/HostRenterGender';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  ScrollView,
  Modal,
  ActivityIndicator,
  Animated,
  PanResponder,
  useWindowDimensions,
  Platform,
} from 'react-native';
import { PrivateRNImage as Image } from '../PrivateImage';
import { Feather } from '@expo/vector-icons';
import { SuperMessageComposerModal } from '../superMessage/SuperMessageComposerModal';
import { listMySentSuperMessages } from '../../services/superMessageService';
import { SUPER_MESSAGE_COPY } from '../../constants/superMessageCopy';
import { useMonetizationFlags } from '../../hooks/useMonetizationFlags';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { likeHostGroup, loadHostGroupLikes, type StoredHostGroupLike } from '../../services/hostGroupLikeService';
import { loadHostGroupScores, hostGroupScoreLabel, type HostGroupScore } from '../../services/hostGroupScoreService';
import { loadHostGroupMemberScores, hostMemberScoreLabel, type HostMemberScore } from '../../services/hostGroupMemberScoreService';
import { HostScorePill } from './HostScorePill';
import { getMyListings } from '../../services/listingService';
import { getOpenGroupsPublic } from '../../services/groupService';
import { getGroupCard } from '../../services/groupInviteService';
import { budgetFigures } from '../../utils/groupG1';
import { HOST_D3, formatHostSafeName } from '../../utils/hostTabsD3';
import {
  filterAndOrderGroupsForDeck,
  formatGroupFitLine,
  hostGroupLikeKey,
  pluralRooms,
  resolveGroupLikeTarget,
  type HostActiveListing,
  type HostGroupMemberSafe,
  type HostSwipeGroup,
} from '../../utils/hostGroupSwipeD3';

const DISPLAY_FONT = Platform.OS === 'web'
  ? ({ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" } as any)
  : {};
const BODY_FONT = Platform.OS === 'web'
  ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any)
  : {};

interface PendingGroupAction {
  kind: 'like' | 'pass';
  group: HostSwipeGroup;
  listing: HostActiveListing | null;
}

interface MutualGroupMatchState {
  group: HostSwipeGroup;
  listing: HostActiveListing;
  inviteSent: boolean;
}

function shortListingName(title: string, neighborhood: string): string {
  const clean = (title || '').trim();
  if (clean.length > 0 && clean.length <= 28) return clean;
  if (neighborhood) return neighborhood;
  return clean.slice(0, 26) || 'Your listing';
}

function parseOpenRooms(l: any): number {
  const explicit = Number(l?.open_rooms ?? l?.available_rooms ?? l?.rooms_available ?? 0);
  if (explicit > 0) return explicit;
  const beds = Number(l?.bedrooms ?? l?.total_bedrooms ?? l?.rooms ?? 0);
  if (beds > 0) return beds;
  return 1;
}

function formatMoveIn(raw: any): string {
  if (!raw) return 'Flexible';
  const s = String(raw).trim();
  if (!s) return 'Flexible';
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const d = day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(s);
  if (!Number.isNaN(d.getTime())) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${months[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
  }
  return s.slice(0, 24);
}

export function HostGroupsDeckD3({ useWebRoutes = false }: { useWebRoutes?: boolean }) {
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' && width >= 1024;

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [activeListings, setActiveListings] = useState<HostActiveListing[]>([]);
  const [scopeListingId, setScopeListingId] = useState<string | 'all'>('all');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [showAllGroups, setShowAllGroups] = useState(false);
  const [fitExpanded, setFitExpanded] = useState(false);

  const [groups, setGroups] = useState<HostSwipeGroup[]>([]);
  const [likedEntries, setLikedEntries] = useState<StoredHostGroupLike[]>([]);
  const [matchedEntries, setMatchedEntries] = useState<Array<{ group: HostSwipeGroup; listing: HostActiveListing }>>([]);
  const [passedGroupIds, setPassedGroupIds] = useState<Set<string>>(new Set());
  const [groupLikedListingPairs, setGroupLikedListingPairs] = useState<Set<string>>(new Set());
  const [likeError, setLikeError] = useState<string | null>(null);
  // Display-only server scores for the badge. Never used for ordering.
  const [groupScores, setGroupScores] = useState<Map<string, HostGroupScore>>(new Map());
  const [groupScoresLoading, setGroupScoresLoading] = useState(false);
  // Display-only per-member scores for the open group detail. Never used for ordering.
  const [memberScores, setMemberScores] = useState<Map<string, HostMemberScore>>(new Map());
  const [memberScoresLoading, setMemberScoresLoading] = useState(false);

  const monFlags = useMonetizationFlags();
  const [superGroupTarget, setSuperGroupTarget] = useState<HostSwipeGroup | null>(null);
  const [sentSuperGroupIds, setSentSuperGroupIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    listMySentSuperMessages().then((rows) => {
      if (cancelled) return;
      setSentSuperGroupIds(new Set(rows
        .filter((r) => r.recipientGroupId && (r.status === 'delivered' || r.status === 'ignored'))
        .map((r) => r.recipientGroupId as string)));
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [user?.id]);

  // Modals
  const [viewGroup, setViewGroup] = useState<HostSwipeGroup | null>(null);
  const [chooseModal, setChooseModal] = useState<{
    group: HostSwipeGroup;
    options: HostActiveListing[];
    selectedId: string;
    mismatchNote: string | null;
  } | null>(null);
  const [mutualMatch, setMutualMatch] = useState<MutualGroupMatchState | null>(null);

  // 5-second Undo toast (holds mutual match & invite until timer ends!)
  const [pendingAction, setPendingAction] = useState<PendingGroupAction | null>(null);
  const pendingRef = useRef<PendingGroupAction | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const undoProgress = useRef(new Animated.Value(1)).current;
  const panX = useRef(new Animated.Value(0)).current;

  const likedPairs = useMemo(
    () => new Set(likedEntries.map((e) => hostGroupLikeKey(e.groupId, e.listingId))),
    [likedEntries]
  );

  const loadData = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(false);
    try {
      const [rawListings, rawGroupsRes] = await Promise.all([
        getMyListings(user.id).catch(() => []),
        // Hosts cannot read other people's groups or member rows directly; use the same public RPCs as the existing group browser.
        getOpenGroupsPublic().then((rows) => ({ data: rows.filter((g: any) => ((g.type as string) || 'roommate') === 'roommate') })),
      ]);

      const actives: HostActiveListing[] = (Array.isArray(rawListings) ? rawListings : [])
        .filter((l: any) => !l.is_archived && !l.is_draft && !l.is_rented && !l.rented_date && !l.is_paused && l.is_active !== false)
        .map((l: any) => {
          const photos = Array.isArray(l.photos) ? l.photos : [];
          const photo = photos[0] ? (typeof photos[0] === 'string' ? photos[0] : photos[0]?.url || photos[0]?.uri) : null;
          const hood = String(l.neighborhood || l.borough || l.city || 'NYC');
          const title = String(l.title || 'Listing');
          return {
            id: String(l.id),
            title,
            shortName: shortListingName(title, hood),
            neighborhood: hood,
            rent: Number(l.rent ?? l.price ?? 0) || 0,
            openRooms: parseOpenRooms(l),
            photo,
            isActive: true,
          };
        });

      setActiveListings(actives);
      setScopeListingId((prev) => {
        if (actives.length === 0) return 'all';
        if (actives.length === 1) return actives[0].id;
        if (prev !== 'all' && actives.some((a) => a.id === prev)) return prev;
        return 'all';
      });

      const likeState = await loadHostGroupLikes(user.id, actives);
      const savedLikes = likeState.likes;
      setGroupLikedListingPairs(likeState.groupLikedPairs);

      const rawGroups: any[] = (rawGroupsRes.data || []) as any[];
      const groupIds = rawGroups.map((g) => String(g.id)).filter(Boolean);

      // Group cards expose first names and portraits only after mapping; never request host-forbidden fields.
      const membersByGroup = new Map<string, HostGroupMemberSafe[]>();
      const cardsByGroup = new Map<string, any>();
      const queue = groupIds.slice();
      await Promise.all(Array.from({ length: Math.min(6, queue.length) }, async () => {
        while (queue.length) {
          const gid = queue.shift()!;
          const card: any = await getGroupCard(gid).catch(() => null);
          if (!card) continue;
          cardsByGroup.set(gid, card);
          const members: any[] = Array.isArray(card.members) ? card.members : [];
          membersByGroup.set(gid, members.map((m, i) => {
            const { firstName, initials } = formatHostSafeName({ display_name: m.name }, 'Member');
            return { id: String(m.id || gid + '-' + i), firstName, initials, photo: m.photo || null };
          }));
        }
      }));

      const mappedGroups: HostSwipeGroup[] = rawGroups
        .filter((g) => g.is_active !== false)
        .map((g, idx) => {
          const gid = String(g.id);
          const members = membersByGroup.get(gid) || [];
          const card = cardsByGroup.get(gid);
          const memberCount = Math.max(0, Number(card?.member_count ?? g.member_count ?? members.length) || 0);
          const targetSize = Math.max(memberCount, Number(g.max_members ?? g.target_size ?? memberCount + 1) || memberCount);
          const openSpots = Math.max(0, targetSize - memberCount);
          const bMax = Number(card?.budget_max ?? g.budget_max ?? card?.budget_min ?? g.budget_min ?? 0) || 0;
          // Same per-person budget convention as the existing G1 group cards.
          const budget = budgetFigures({
            budgetMin: Number(card?.budget_min ?? g.budget_min ?? 0),
            budgetMax: bMax,
            maxMembers: targetSize,
            memberCount,
          });
          const combined = budget ? `$${Math.round(budget.combined).toLocaleString()}/mo` : 'Budget flexible';
          const perPerson = budget ? `~$${Math.round(budget.perPerson).toLocaleString()}/person` : '';
          const hoods = Array.isArray(g.preferred_neighborhoods) && g.preferred_neighborhoods.length > 0
            ? g.preferred_neighborhoods.slice(0, 3).join(', ')
            : String(g.city || 'NYC');
          const gType = (g.is_preformed || String(g.group_type || g.type || '').toLowerCase().includes('pre'))
            ? 'Pre-formed group'
            : 'Renter group';
          const rawScore = g.compatibility_score ?? g.match_score ?? g.pi_match_score;
          const score = typeof rawScore === 'number' && Number.isFinite(rawScore) ? Math.max(0, Math.min(100, Math.round(rawScore))) : 0;
          return {
            id: gid,
            name: String(g.name || 'Roommate Group'),
            groupType: gType,
            members,
            memberCount,
            targetSize,
            openSpots,
            combinedBudgetLabel: combined,
            perPersonBudgetLabel: perPerson,
            moveInLabel: formatMoveIn(card?.move_in_date ?? g.move_in_date),
            searchedAreas: hoods,
            description: String(g.description || '').trim(),
            piMatchScore: score,
            lifestyleChips: [],
          };
        });

      const gNameMap = new Map(mappedGroups.map((g) => [g.id, g.name]));
      setLikedEntries(savedLikes.map((s) => ({ ...s, groupName: gNameMap.get(s.groupId) || s.groupName })));
      setGroups(mappedGroups);
      const restoredMatches: Array<{ group: HostSwipeGroup; listing: HostActiveListing }> = [];
      for (const liked of savedLikes) {
        if (!likeState.mutualPairs.has(hostGroupLikeKey(liked.groupId, liked.listingId))) continue;
        const group = mappedGroups.find((g) => g.id === liked.groupId);
        const listing = actives.find((l) => l.id === liked.listingId);
        if (group && listing) restoredMatches.push({ group, listing });
      }
      setMatchedEntries(restoredMatches);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const deck = useMemo(
    () =>
      filterAndOrderGroupsForDeck(
        groups,
        activeListings,
        scopeListingId,
        showAllGroups,
        likedPairs,
        passedGroupIds
      ),
    [groups, activeListings, scopeListingId, showAllGroups, likedPairs, passedGroupIds]
  );

  const currentGroup = deck[0] || null;

  useEffect(() => {
    let cancelled = false;
    if (!user?.id || activeListings.length === 0) {
      setGroupScores(new Map());
      return;
    }
    setGroupScoresLoading(true);
    loadHostGroupScores(scopeListingId === 'all' ? null : scopeListingId).then((m) => {
      if (!cancelled) { setGroupScores(m); setGroupScoresLoading(false); }
    });
    return () => { cancelled = true; };
  }, [user?.id, scopeListingId, activeListings, groups]);

  const currentScore = currentGroup ? groupScores.get(currentGroup.id) || null : null;
  const currentScoreLabel = hostGroupScoreLabel(
    currentScore,
    scopeListingId === 'all' && activeListings.length > 1,
    currentScore ? activeListings.find((l) => l.id === currentScore.listingId)?.shortName || null : null,
  );
  const viewGroupId = viewGroup?.id || null;
  useEffect(() => {
    let cancelled = false;
    if (!viewGroupId || !user?.id || activeListings.length === 0) {
      setMemberScores(new Map());
      return;
    }
    setMemberScores(new Map());
    setMemberScoresLoading(true);
    loadHostGroupMemberScores(viewGroupId, scopeListingId === 'all' ? null : scopeListingId).then((m) => {
      if (!cancelled) { setMemberScores(m); setMemberScoresLoading(false); }
    });
    return () => { cancelled = true; };
  }, [viewGroupId, user?.id, scopeListingId, activeListings.length]);

  const currentFit = useMemo(
    () => (currentGroup ? formatGroupFitLine(currentGroup, activeListings, scopeListingId) : null),
    [currentGroup, activeListings, scopeListingId]
  );

  useEffect(() => {
    setFitExpanded(false);
    panX.setValue(0);
  }, [currentGroup?.id, scopeListingId, panX]);

  const groupLikedRef = useRef(groupLikedListingPairs);
  groupLikedRef.current = groupLikedListingPairs;

  const persistLike = useCallback(async (group: HostSwipeGroup, listing: HostActiveListing) => {
    if (!user?.id) return;
    const entry: StoredHostGroupLike = {
      groupId: group.id,
      listingId: listing.id,
      listingShortName: listing.shortName,
      groupName: group.name,
      createdAt: new Date().toISOString(),
    };
    setLikeError(null);
    try {
      const result = await likeHostGroup(user.id, entry, groupLikedRef.current);
      setLikedEntries((prev) =>
        prev.some((e) => e.groupId === group.id && e.listingId === listing.id) ? prev : [entry, ...prev]
      );
      // Server response is authoritative; before migration the same rule can only
      // be evaluated from data already available on this device.
      if (result.mutual) {
        setMatchedEntries((prev) =>
          prev.some((m) => m.group.id === group.id && m.listing.id === listing.id)
            ? prev
            : [{ group, listing }, ...prev]
        );
        setMutualMatch({ group, listing, inviteSent: result.inviteSent });
      }
    } catch (e: any) {
      setLikedEntries((prev) => prev.filter((x) => !(x.groupId === group.id && x.listingId === listing.id)));
      setLikeError(String(e?.message || 'Could not save your like. Please try again.'));
    }
  }, [user?.id]);

  const flushPending = useCallback(() => {
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    const cur = pendingRef.current;
    if (cur) {
      pendingRef.current = null;
      setPendingAction(null);
      if (cur.kind === 'like' && cur.listing) {
        void persistLike(cur.group, cur.listing);
      }
    }
  }, [persistLike]);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
      if (pendingRef.current?.kind === 'like' && pendingRef.current.listing) {
        void persistLike(pendingRef.current.group, pendingRef.current.listing);
      }
    };
  }, [persistLike]);

  const startLikeWithUndo = useCallback((group: HostSwipeGroup, listing: HostActiveListing) => {
    flushPending();
    setChooseModal(null);
    setViewGroup(null);

    const optimisticEntry: StoredHostGroupLike = {
      groupId: group.id,
      listingId: listing.id,
      listingShortName: listing.shortName,
      groupName: group.name,
      createdAt: new Date().toISOString(),
    };
    setLikedEntries((prev) =>
      prev.some((e) => e.groupId === group.id && e.listingId === listing.id) ? prev : [optimisticEntry, ...prev]
    );

    const action: PendingGroupAction = { kind: 'like', group, listing };
    pendingRef.current = action;
    setPendingAction(action);

    undoProgress.setValue(1);
    Animated.timing(undoProgress, { toValue: 0, duration: 5000, useNativeDriver: false }).start();

    undoTimerRef.current = setTimeout(() => {
      undoTimerRef.current = null;
      const cur = pendingRef.current;
      if (cur && cur.kind === 'like' && cur.group.id === group.id && cur.listing) {
        pendingRef.current = null;
        setPendingAction(null);
        void persistLike(cur.group, cur.listing);
      }
    }, 5000);
  }, [flushPending, undoProgress, persistLike]);

  const handleLikeTap = useCallback((group: HostSwipeGroup | null) => {
    if (!group || chooseModal || pickerOpen) return;
    const res = resolveGroupLikeTarget(group, activeListings, scopeListingId);
    if (res.kind === 'none') return;
    if (res.kind === 'direct') {
      startLikeWithUndo(group, res.listing);
      return;
    }
    setChooseModal({
      group,
      options: res.listings,
      selectedId: res.listings[0].id,
      mismatchNote: res.mismatchNote,
    });
  }, [chooseModal, pickerOpen, activeListings, scopeListingId, startLikeWithUndo]);

  const handlePassTap = useCallback((group: HostSwipeGroup | null) => {
    if (!group || chooseModal || pickerOpen) return;
    flushPending();
    setViewGroup(null);
    setPassedGroupIds((prev) => new Set(prev).add(group.id));

    const action: PendingGroupAction = { kind: 'pass', group, listing: null };
    pendingRef.current = action;
    setPendingAction(action);

    undoProgress.setValue(1);
    Animated.timing(undoProgress, { toValue: 0, duration: 5000, useNativeDriver: false }).start();

    undoTimerRef.current = setTimeout(() => {
      undoTimerRef.current = null;
      if (pendingRef.current?.group.id === group.id) {
        pendingRef.current = null;
        setPendingAction(null);
      }
    }, 5000);
  }, [chooseModal, pickerOpen, flushPending, undoProgress]);

  const handleUndo = useCallback(() => {
    const cur = pendingRef.current;
    if (!cur) return;
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    pendingRef.current = null;
    setPendingAction(null);

    if (cur.kind === 'like' && cur.listing) {
      const lid = cur.listing.id;
      setLikedEntries((prev) => prev.filter((e) => !(e.groupId === cur.group.id && e.listingId === lid)));
    } else if (cur.kind === 'pass') {
      setPassedGroupIds((prev) => {
        const next = new Set(prev);
        next.delete(cur.group.id);
        return next;
      });
    }
  }, []);

  // Desktop keyboard: ← Pass · → Like · ↑ View group · Z Undo · Escape closes modals
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || mutualMatch) return;
      if (e.key === 'Escape') {
        setChooseModal(null);
        setPickerOpen(false);
        setViewGroup(null);
        return;
      }
      if (chooseModal || pickerOpen) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); handlePassTap(currentGroup); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); handleLikeTap(currentGroup); }
      else if (e.key === 'ArrowUp') { if (currentGroup) { e.preventDefault(); setViewGroup(currentGroup); } }
      else if (e.key === 'z' || e.key === 'Z') { if (pendingRef.current) { e.preventDefault(); handleUndo(); } }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentGroup, mutualMatch, chooseModal, pickerOpen, handlePassTap, handleLikeTap, handleUndo]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_evt, g) =>
          !chooseModal && !pickerOpen && Math.abs(g.dx) > 16 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
        onPanResponderMove: (_evt, g) => { panX.setValue(g.dx); },
        onPanResponderRelease: (_evt, g) => {
          if (g.dx > 90) {
            panX.setValue(0);
            handleLikeTap(currentGroup);
          } else if (g.dx < -90) {
            panX.setValue(0);
            handlePassTap(currentGroup);
          } else {
            Animated.spring(panX, { toValue: 0, useNativeDriver: false }).start();
          }
        },
      }),
    [chooseModal, pickerOpen, panX, handleLikeTap, handlePassTap, currentGroup]
  );

  const openMessages = (groupId?: string) => {
    setMutualMatch(null);
    try {
      if (useWebRoutes) navigation.navigate('WebMessages' as any, groupId ? { groupId } : undefined);
      else navigation.navigate('Messages' as any, { screen: 'MessagesList' } as any);
    } catch { /* no-op */ }
  };

  const openCreateListing = () => {
    try {
      if (useWebRoutes) navigation.navigate('WebCreateListing' as any);
      else navigation.navigate('Dashboard' as any, { screen: 'CreateEditListing' } as any);
    } catch { /* no-op */ }
  };

  if (loading) {
    return (
      <View style={st.loadingWrap}>
        <ActivityIndicator size="large" color={HOST_D3.coral} />
      </View>
    );
  }

  // 0 active listings empty state
  if (activeListings.length === 0) {
    return (
      <ScrollView style={st.page} contentContainerStyle={st.emptyCenter}>
        <View style={st.emptyCard} testID="host-groups-no-listings">
          <View style={st.emptyIconCircle}>
            <Feather name="home" size={26} color={HOST_D3.ink} />
          </View>
          <Text style={st.emptyTitle}>Add an active listing to match with groups</Text>
          <Text style={st.emptySub}>
            Room-fit matching compares each group's current members to your open rooms. Publish or reactivate a listing to start browsing groups.
          </Text>
          <Pressable onPress={openCreateListing} accessibilityRole="button" style={st.coralBtn}>
            <Text style={st.coralBtnText}>Post a room</Text>
          </Pressable>
        </View>
      </ScrollView>
    );
  }

  // Mutual Like screen
  if (mutualMatch) {
    const mg = mutualMatch.group;
    const ml = mutualMatch.listing;
    return (
      <ScrollView style={st.page} contentContainerStyle={st.emptyCenter} testID="host-groups-match-screen">
        <View style={st.matchCard}>
          <View style={st.matchMediaRow}>
            <View style={st.matchCol}>
              <View style={st.matchMiniMosaic}>
                {mg.members.slice(0, 2).map((m) =>
                  m.photo ? (
                    <Image key={m.id} source={{ uri: m.photo }} style={{ flex: 1, height: '100%' }} resizeMode="cover" />
                  ) : (
                    <View key={m.id} style={st.matchMiniInitials}>
                      <Text style={st.matchMiniInitialsText}>{m.initials}</Text>
                    </View>
                  )
                )}
              </View>
              <Text style={st.matchPhotoLabel} numberOfLines={1}>{mg.name}</Text>
            </View>
            <View style={st.matchHeartBadge}>
              <Feather name="heart" size={20} color={HOST_D3.inkOnCoral} />
            </View>
            <View style={st.matchCol}>
              {ml.photo ? (
                <Image source={{ uri: ml.photo }} style={st.matchThumb} resizeMode="cover" />
              ) : (
                <View style={[st.matchThumb, { backgroundColor: HOST_D3.tint, alignItems: 'center', justifyContent: 'center' }]}>
                  <Feather name="home" size={26} color={HOST_D3.ink} />
                </View>
              )}
              <Text style={st.matchPhotoLabel} numberOfLines={1}>{ml.shortName}</Text>
            </View>
          </View>

          <Text style={st.matchHeadline}>It's a match</Text>
          <Text style={st.matchSubline}>{mutualMatch.inviteSent ? 'Invite to apply sent to ' + mg.name + '.' : 'You and ' + mg.name + ' can now message each other.'}</Text>
          <Text style={st.matchExplainer}>
            You liked {mg.name} for {ml.shortName}, and they liked {ml.shortName} too.
          </Text>

          <Pressable onPress={() => openMessages(mg.id)} accessibilityRole="button" style={st.coralBtnFull} testID="host-group-match-message">
            <Feather name="message-circle" size={18} color={HOST_D3.inkOnCoral} />
            <Text style={st.coralBtnText}>Message group</Text>
          </Pressable>
          <Pressable onPress={() => setMutualMatch(null)} accessibilityRole="button" style={st.outlineBtnFull} testID="host-group-match-keep">
            <Text style={st.outlineBtnText}>Keep browsing</Text>
          </Pressable>
        </View>
      </ScrollView>
    );
  }

  const selectedListing = scopeListingId !== 'all' ? activeListings.find((l) => l.id === scopeListingId) || null : null;
  const pickerLabel = activeListings.length === 1
    ? `For listing: ${activeListings[0].shortName} · ${pluralRooms(activeListings[0].openRooms)} open`
    : selectedListing
      ? `For listing: ${selectedListing.shortName} · ${pluralRooms(selectedListing.openRooms)} open`
      : 'For: All my listings';

  const deckColumn = (
    <View style={[st.deckCol, isDesktop && st.deckColDesktop]}>
      {/* Scope bar + Show all groups quiet toggle */}
      <View style={st.topControls}>
        {activeListings.length >= 2 ? (
          <Pressable
            onPress={() => setPickerOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={pickerLabel}
            testID="host-groups-listing-picker"
            style={st.scopePill}
          >
            <Text style={st.scopePillText} numberOfLines={1}>{pickerLabel}</Text>
            <Feather name="chevron-down" size={16} color={HOST_D3.secondary} />
          </Pressable>
        ) : (
          <View style={st.scopeStatic} testID="host-groups-single-listing-label">
            <Text style={st.scopePillText} numberOfLines={2}>{pickerLabel}</Text>
          </View>
        )}

        <Pressable
          onPress={() => setShowAllGroups((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={showAllGroups ? 'Show fitting groups' : 'Show all groups'}
          testID="host-groups-show-all-toggle"
          style={st.showAllBtn}
        >
          <Text style={st.showAllText}>{showAllGroups ? 'Show fitting groups' : 'Show all groups'}</Text>
        </Pressable>
      </View>

      {/* One G1 Group Card at a time */}
      {currentGroup && currentFit ? (
        <Animated.View
          {...panResponder.panHandlers}
          style={[st.g1Card, { transform: [{ translateX: panX }] }]}
          testID="host-group-g1-card"
        >
          {/* Portrait mosaic + open spot coral tile */}
          <View style={st.mosaicWrap}>
            {currentGroup.members.slice(0, 2).map((m) => (
              <View key={m.id} style={st.mosaicTile}>
                {m.photo ? (
                  <Image source={{ uri: m.photo }} style={[st.mosaicImg, Platform.OS === 'web' ? ({ objectPosition: 'center 20%' } as any) : null]} resizeMode="cover" />
                ) : (
                  <View style={[st.mosaicImg, st.mosaicFallback]}>
                    <Text style={st.mosaicInitials}>{m.initials}</Text>
                  </View>
                )}
                <View style={st.nameplate}>
                  <Text style={st.nameplateText} numberOfLines={1}>{m.firstName}</Text>
                </View>
              </View>
            ))}
            {currentGroup.openSpots > 0 ? (
              <View style={st.openSpotTile}>
                <View pointerEvents="none" style={st.openSpotInset} />
                <View style={st.openSpotDash}>
                  <Feather name="plus" size={18} color={HOST_D3.deepCoral} />
                </View>
                <Text style={st.openSpotTileText}>
                  {currentGroup.openSpots === 1 ? '1 spot open' : `${currentGroup.openSpots} spots open`}
                </Text>
              </View>
            ) : null}

            {/* Top pills: group type + coral Pi Match badge */}
            <View style={[st.mosaicTopBar, width < 340 ? st.mosaicTopBarNarrow : null]}>
              <View style={[st.whitePill, st.oChip]}>
                {width < 340 ? null : <Feather name="users" size={15} color={HOST_D3.ink} />}
                <Text style={[st.whitePillText, st.oChipText]}>{currentGroup.groupType}</Text>
              </View>
              {currentScoreLabel ? (
                <HostScorePill label={currentScoreLabel} testID="host-group-score-badge" />
              ) : groupScoresLoading ? (
                <HostScorePill loading testID="host-group-score-badge" />
              ) : null}
            </View>
          </View>

          <View style={st.g1Body}>
            <View style={st.g1HeadRow}>
              <Text style={st.g1Name} numberOfLines={2}>{currentGroup.name}</Text>
            </View>

            <HostGroupGenderList members={currentGroup.members} />

            {/* Fact rows */}
            <View style={st.factList}>
              <View style={st.factRow}>
                <Feather name="dollar-sign" size={15} color={HOST_D3.secondary} />
                <Text style={st.factLabel}>Combined budget</Text>
                <Text style={st.factValue}>
                  {currentGroup.combinedBudgetLabel}{currentGroup.perPersonBudgetLabel ? ` · ${currentGroup.perPersonBudgetLabel}` : ''}
                </Text>
              </View>
              <View style={st.factRow}>
                <Feather name="calendar" size={15} color={HOST_D3.secondary} />
                <Text style={st.factLabel}>Move-in</Text>
                <Text style={st.factValue}>{currentGroup.moveInLabel}</Text>
              </View>
              <View style={st.factRow}>
                <Feather name="map-pin" size={15} color={HOST_D3.secondary} />
                <Text style={st.factLabel}>Searching in</Text>
                <Text style={st.factValue} numberOfLines={1}>{currentGroup.searchedAreas}</Text>
              </View>
            </View>

            {/* Room-fit line (between fact rows and roster) */}
            <Pressable
              onPress={() => { if (currentFit.expandable) setFitExpanded((e) => !e); }}
              disabled={!currentFit.expandable}
              accessibilityRole={currentFit.expandable ? 'button' : 'text'}
              testID="host-group-fit-badge"
              style={st.fitLine}
            >
              <Feather
                name={currentFit.fits ? 'check-circle' : 'alert-circle'}
                size={16}
                color={HOST_D3.ink}
              />
              <Text style={st.fitLineText}>{currentFit.label}</Text>
              {currentFit.expandable ? (
                <Feather name={fitExpanded ? 'chevron-up' : 'chevron-down'} size={16} color={HOST_D3.secondary} />
              ) : null}
            </Pressable>

            {fitExpanded && currentFit.fittingListings.length >= 2 ? (
              <View style={st.fitExpandedBox} testID="host-group-fit-expanded">
                {currentFit.fittingListings.map((fl) => (
                  <Text key={fl.id} style={st.fitExpandedItem}>
                    • {fl.shortName} · {pluralRooms(fl.openRooms)} open · {fl.rent > 0 ? `$${fl.rent.toLocaleString()}/mo` : ''}
                  </Text>
                ))}
              </View>
            ) : null}

            {/* Roster footer (opens View group without changing deck) */}
            <Pressable
              onPress={() => setViewGroup(currentGroup)}
              accessibilityRole="button"
              accessibilityLabel={'View ' + currentGroup.name + ' roster'}
              testID="host-group-roster-footer"
              style={st.rosterFooter}
            >
              <Text style={st.rosterText}>
                {currentGroup.memberCount} {currentGroup.memberCount === 1 ? 'member' : 'members'}
                {currentGroup.members.length > 0 ? ` · ${currentGroup.members.map((m) => m.firstName).join(', ')}` : ''}
              </Text>
              <Feather name="chevron-right" size={16} color={HOST_D3.secondary} />
            </Pressable>
          </View>
        </Animated.View>
      ) : (
        <View style={st.emptyCard} testID="host-groups-empty">
          <View style={st.emptyIconCircle}>
            <Feather name="users" size={26} color={HOST_D3.ink} />
          </View>
          <Text style={st.emptyTitle}>{loadError ? "Could not load groups" : "No fitting groups right now"}</Text>
          {loadError ? (
            <Pressable onPress={() => void loadData()} accessibilityRole="button" style={st.coralBtn}>
              <Text style={st.coralBtnText}>Try again</Text>
            </Pressable>
          ) : null}
          <Text style={st.emptySub}>
            {selectedListing
              ? `No remaining groups fit ${selectedListing.shortName} (${pluralRooms(selectedListing.openRooms)} open).`
              : 'No remaining groups fit your active listings right now.'}
          </Text>
          {!showAllGroups ? (
            <Pressable
              onPress={() => setShowAllGroups(true)}
              accessibilityRole="button"
              testID="host-groups-empty-show-all"
              style={st.coralBtn}
            >
              <Text style={st.coralBtnText}>Show all groups</Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={() => setPassedGroupIds(new Set())}
              accessibilityRole="button"
              style={st.outlineBtn}
            >
              <Text style={st.outlineBtnText}>Review passed groups</Text>
            </Pressable>
          )}
        </View>
      )}

      {/* 5-second Undo toast */}
      {pendingAction ? (
        <View style={st.undoToast} testID="host-group-undo-toast">
          <View style={st.undoTop}>
            <Text style={st.undoText} numberOfLines={1}>
              {pendingAction.kind === 'like'
                ? `Liked for ${pendingAction.listing?.shortName || 'listing'}`
                : `Passed on ${pendingAction.group.name}`}
            </Text>
            <Pressable onPress={handleUndo} accessibilityRole="button" testID="host-group-undo-btn" style={st.undoBtn}>
              <Text style={st.undoBtnText}>Undo</Text>
            </Pressable>
          </View>
          <View style={st.undoTrack}>
            <Animated.View
              style={[
                st.undoFill,
                { width: undoProgress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) },
              ]}
            />
          </View>
        </View>
      ) : null}

      {/* 3 labeled action buttons */}
      {currentGroup ? (
        <>
          <View style={st.actionsRow} testID="host-groups-actions">
            <View style={st.actionCol}>
              <Pressable
                onPress={() => handlePassTap(currentGroup)}
                accessibilityRole="button"
                accessibilityLabel={'Pass on ' + currentGroup.name}
                testID="host-groups-pass-btn"
                style={st.passCircle}
              >
                <Feather name="x" size={24} color={HOST_D3.ink} />
              </Pressable>
              <Text style={st.actionLabel}>Pass</Text>
            </View>
            <View style={st.actionCol}>
              <Pressable
                onPress={() => setViewGroup(currentGroup)}
                accessibilityRole="button"
                accessibilityLabel={'View ' + currentGroup.name}
                testID="host-groups-view-btn"
                style={st.viewCircle}
              >
                <Feather name="users" size={20} color={HOST_D3.ink} />
              </Pressable>
              <Text style={st.actionLabel}>View group</Text>
            </View>
            {monFlags.superMessageEnabled ? (
              <View style={st.actionCol}>
                <Pressable
                  onPress={() => { if (!sentSuperGroupIds.has(currentGroup.id)) setSuperGroupTarget(currentGroup); }}
                  disabled={sentSuperGroupIds.has(currentGroup.id)}
                  accessibilityRole="button"
                  accessibilityLabel={sentSuperGroupIds.has(currentGroup.id) ? 'Super sent to ' + currentGroup.name : 'Super message ' + currentGroup.name}
                  testID="host-groups-super-btn"
                  style={[st.viewCircle, { borderColor: SUPER_BORDER_COLOR }, sentSuperGroupIds.has(currentGroup.id) ? { backgroundColor: SUPER_SENT_BG } : null]}
                >
                  <SuperStarIcon size={20} filled={sentSuperGroupIds.has(currentGroup.id)} />
                </Pressable>
                <Text style={st.actionLabel}>{sentSuperGroupIds.has(currentGroup.id) ? 'Super sent' : 'Super'}</Text>
              </View>
            ) : null}
            <View style={st.actionCol}>
              <Pressable
                onPress={() => handleLikeTap(currentGroup)}
                accessibilityRole="button"
                accessibilityLabel={'Like ' + currentGroup.name}
                testID="host-groups-like-btn"
                style={st.likeCircle}
              >
                <Feather name="heart" size={24} color={HOST_D3.inkOnCoral} />
              </Pressable>
              <Text style={st.actionLabel}>Like</Text>
            </View>
          </View>
          <Text testID="super-explainer" style={{ fontSize: 14, lineHeight: 20, color: '#4B5563', textAlign: 'center', marginTop: 8, paddingHorizontal: 16 }}>{SUPER_EXPLAINER}</Text>

          <View style={st.helperRow}>
            <Feather name="lock" size={14} color={HOST_D3.secondary} />
            <Text style={st.helperText}>Groups only see a like if it's mutual.</Text>
          </View>

          {isDesktop ? (
            <Text style={st.kbdHint}>← Pass · → Like · ↑ View group · Z Undo</Text>
          ) : null}
        </>
      ) : null}
    </View>
  );

  const rightRail = isDesktop ? (
    <View style={st.rightRail} testID="host-groups-right-rail">
      <View style={st.railCard}>
        <Text style={st.railTitle}>Liked groups ({likedEntries.length})</Text>
        <Text style={st.railSub}>Private until the group likes the same listing.</Text>
        {likedEntries.length === 0 ? (
          <Text style={st.railEmpty}>No liked groups yet.</Text>
        ) : (
          <View style={{ gap: 10, marginTop: 10 }}>
            {likedEntries.slice(0, 6).map((e) => (
              <View key={`${e.groupId}::${e.listingId}`} style={st.railRow}>
                <View style={st.railBadge}><Feather name="heart" size={14} color={HOST_D3.ink} /></View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.railName} numberOfLines={1}>{e.groupName}</Text>
                  <Text style={st.railMeta} numberOfLines={1}>For {e.listingShortName}</Text>
                </View>
              </View>
            ))}
          </View>
        )}
      </View>

      <View style={st.railCard}>
        <Text style={st.railTitle}>Matches ({matchedEntries.length})</Text>
        {matchedEntries.length === 0 ? (
          <Text style={st.railEmpty}>Mutual group likes appear here.</Text>
        ) : (
          <View style={{ gap: 10, marginTop: 10 }}>
            {matchedEntries.map(({ group, listing }) => (
              <View key={`${group.id}::${listing.id}`} style={st.railRow}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.railName} numberOfLines={1}>{group.name}</Text>
                  <Text style={st.railMeta} numberOfLines={1}>{listing.shortName}</Text>
                </View>
                <Pressable onPress={() => openMessages(group.id)} style={st.railMsgBtn}>
                  <Text style={st.railMsgBtnText}>Message</Text>
                </Pressable>
              </View>
            ))}
          </View>
        )}
      </View>
    </View>
  ) : null;

  return (
    <View style={st.page}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={[st.pageContent, isDesktop && st.pageContentDesktop]}>
          {likeError ? (
            <View accessibilityRole="alert" testID="host-groups-like-error" style={{ paddingHorizontal: 16, paddingTop: 12 }}>
              <Text style={{ fontSize: 14, color: '#B83229' }}>{likeError}</Text>
            </View>
          ) : null}
        {isDesktop ? <Text style={st.desktopTitle} accessibilityRole="header">Groups</Text> : null}
        <View style={isDesktop ? st.desktopSplit : undefined}>
          <View style={isDesktop ? { flex: 1, alignItems: 'center' } : undefined}>
            {deckColumn}
          </View>
          {rightRail}
        </View>
      </ScrollView>

      {/* Listing Picker Modal (2+ active listings) */}
      <Modal visible={pickerOpen} transparent animationType="fade" onRequestClose={() => setPickerOpen(false)}>
        <Pressable style={st.modalBackdrop} onPress={() => setPickerOpen(false)}>
          <Pressable style={st.modalSheet} onPress={() => undefined} testID="host-groups-picker-modal">
            <Text style={st.modalTitle}>Show groups for</Text>
            <Pressable
              onPress={() => { setScopeListingId('all'); setPickerOpen(false); }}
              style={[st.pickerOption, scopeListingId === 'all' && st.pickerOptionOn]}
            >
              <View style={{ flex: 1 }}>
                <Text style={st.pickerTitle}>All my listings</Text>
                <Text style={st.pickerMeta}>{activeListings.length} active listings</Text>
              </View>
              {scopeListingId === 'all' ? <Feather name="check" size={18} color={HOST_D3.deepCoral} /> : null}
            </Pressable>
            {activeListings.map((l) => {
              const on = scopeListingId === l.id;
              return (
                <Pressable
                  key={l.id}
                  onPress={() => { setScopeListingId(l.id); setPickerOpen(false); }}
                  style={[st.pickerOption, on && st.pickerOptionOn]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={st.pickerTitle}>{l.shortName}</Text>
                    <Text style={st.pickerMeta}>
                      {pluralRooms(l.openRooms)} open{l.rent > 0 ? ` · $${l.rent.toLocaleString()}/mo` : ''}
                    </Text>
                  </View>
                  {on ? <Feather name="check" size={18} color={HOST_D3.deepCoral} /> : null}
                </Pressable>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Multi-listing Chooser: "Which listing is this like for?" */}
      <Modal visible={!!chooseModal} transparent animationType="fade" onRequestClose={() => setChooseModal(null)}>
        <Pressable style={[st.modalBackdrop, !isDesktop && { justifyContent: 'flex-end', padding: 0 }]} onPress={() => setChooseModal(null)}>
          <Pressable style={[st.modalSheet, !isDesktop && { maxWidth: '100%', borderBottomLeftRadius: 0, borderBottomRightRadius: 0, paddingBottom: 28 }]} onPress={() => undefined} testID="host-groups-choose-listing-modal">
            {chooseModal ? (
              <>
                <Text style={st.modalTitle}>Which listing is this like for?</Text>
                {chooseModal.mismatchNote ? (
                  <View style={st.mismatchBox}>
                    <Text style={st.mismatchText}>{chooseModal.mismatchNote}</Text>
                  </View>
                ) : null}
                <View style={{ gap: 8, marginVertical: 10 }}>
                  {chooseModal.options.map((l) => {
                    const selected = chooseModal.selectedId === l.id;
                    return (
                      <Pressable
                        key={l.id}
                        onPress={() => setChooseModal((c) => (c ? { ...c, selectedId: l.id } : null))}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        testID={'choose-listing-row-' + l.id}
                        style={[st.pickerOption, selected && st.pickerOptionOn]}
                      >
                        <View style={[st.radioOuter, selected && st.radioOuterOn]}>
                          {selected ? <View style={st.radioInner} /> : null}
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={st.pickerTitle}>{l.shortName}</Text>
                          <Text style={st.pickerMeta}>
                            {pluralRooms(l.openRooms)} open{l.rent > 0 ? ` · $${l.rent.toLocaleString()}/mo` : ''}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
                <Pressable
                  onPress={() => {
                    const picked = chooseModal.options.find((o) => o.id === chooseModal.selectedId) || chooseModal.options[0];
                    if (picked) startLikeWithUndo(chooseModal.group, picked);
                  }}
                  accessibilityRole="button"
                  testID="choose-listing-confirm"
                  style={st.coralBtnFull}
                >
                  <Text style={st.coralBtnText}>Like for this listing</Text>
                </Pressable>
                <Pressable
                  onPress={() => setChooseModal(null)}
                  accessibilityRole="button"
                  testID="choose-listing-cancel"
                  style={st.outlineBtnFull}
                >
                  <Text style={st.outlineBtnText}>Cancel</Text>
                </Pressable>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      {/* View Group Detail Modal (host-safe: first names + portraits + budget/move-in/areas only) */}
      <Modal visible={!!viewGroup} transparent animationType="fade" onRequestClose={() => setViewGroup(null)}>
        <Pressable style={st.modalBackdrop} onPress={() => setViewGroup(null)}>
          <Pressable style={st.modalSheet} onPress={() => undefined} testID="host-group-detail-modal">
            {viewGroup ? (
              <ScrollView style={{ maxHeight: 500 }}>
                <View style={st.modalHeadRow}>
                  <Text style={st.modalTitle}>{viewGroup.name}</Text>
                  <Pressable onPress={() => setViewGroup(null)} style={st.closeCircle} accessibilityLabel="Close group details">
                    <Feather name="x" size={18} color={HOST_D3.ink} />
                  </Pressable>
                </View>
                <Text style={st.pickerMeta}>
                  {viewGroup.groupType} · {viewGroup.memberCount} current {viewGroup.memberCount === 1 ? 'member' : 'members'}
                </Text>
                <Text style={[st.pickerMeta, { marginTop: 6 }]}>
                  {viewGroup.combinedBudgetLabel} · Move-in {viewGroup.moveInLabel} · {viewGroup.searchedAreas}
                </Text>
                {viewGroup.description ? <Text style={st.detailDesc}>{viewGroup.description}</Text> : null}
                {viewGroup.id === currentGroup?.id && (currentScoreLabel || groupScoresLoading) ? (
                  <View style={st.groupAvgRow} testID="host-group-detail-average">
                    <Text style={st.groupAvgLabel}>Group average</Text>
                    <HostScorePill label={currentScoreLabel} loading={!currentScoreLabel && groupScoresLoading} surface="onwhite" testID="host-group-detail-average-pill" />
                  </View>
                ) : null}
                <Text style={[st.pickerTitle, { marginTop: 14, marginBottom: 8 }]}>Members</Text>
                <View style={{ gap: 8 }} testID="host-group-detail-members">
                  {viewGroup.members.map((m) => {
                    const memberLabel = hostMemberScoreLabel(memberScores.get(m.id));
                    return (
                    <View key={m.id} style={st.memberCard} testID={'host-group-member-card-' + m.id}>
                      {m.photo ? (
                        <Image source={{ uri: m.photo }} style={st.memberPhoto} />
                      ) : (
                        <View style={[st.memberPhoto, st.memberPhotoFallback]}>
                          <Text style={st.memberInitial}>{m.initials}</Text>
                        </View>
                      )}
                      <View style={st.memberCol}>
                        <Text style={st.memberName}>{m.firstName}</Text>
                        <HostRenterGender renterId={m.id} />
                        {memberLabel ? (
                          <HostScorePill label={memberLabel} surface="onwhite" testID={'host-group-member-score-' + m.id} />
                        ) : memberScoresLoading ? (
                          <HostScorePill loading surface="onwhite" testID={'host-group-member-score-' + m.id} />
                        ) : null}
                      </View>
                    </View>
                    );
                  })}
                </View>
              </ScrollView>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    
      <SuperMessageComposerModal
        visible={Boolean(superGroupTarget)}
        onClose={() => setSuperGroupTarget(null)}
        recipientGroupId={superGroupTarget?.id ?? null}
        recipientName={superGroupTarget?.name ?? ''}
        isHostSender
        hostListings={activeListings.map((l: any) => ({ id: l.id, title: l.title, rent: l.rent, neighborhood: l.neighborhood, photo: l.photo }))}
        initialListingId={scopeListingId === 'all' ? null : scopeListingId}
        chargingEnabled={monFlags.superMessageChargingEnabled}
        onSent={(res) => {
          if (!superGroupTarget) return;
          if (res.delivered) {
            setSentSuperGroupIds((prev) => { const n = new Set(prev); n.add(superGroupTarget.id); return n; });
            handlePassTap(superGroupTarget);
          }
        }}
      />
    </View>
  );
}

const CARD_SHADOW = Platform.OS === 'web'
  ? ({ boxShadow: '0 1px 2px rgba(17,17,17,0.04), 0 6px 18px rgba(17,17,17,0.06)' } as any)
  : { shadowColor: '#111111', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.08, shadowRadius: 14, elevation: 3 };

const st = StyleSheet.create({
  page: { flex: 1, backgroundColor: HOST_D3.canvas },
  pageContent: { padding: 14, paddingBottom: 96 },
  pageContentDesktop: { padding: 0, paddingBottom: 40 },
  loadingWrap: { flex: 1, backgroundColor: HOST_D3.canvas, alignItems: 'center', justifyContent: 'center', minHeight: 320 },
  desktopTitle: { ...DISPLAY_FONT, fontSize: 28, fontWeight: '800', color: HOST_D3.ink, marginBottom: 16 },
  desktopSplit: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  deckCol: { width: '100%' },
  deckColDesktop: { maxWidth: 520, width: '100%' },
  topControls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 12, flexWrap: 'wrap' },
  scopePill: {
    flex: 1,
    minHeight: 44,
    backgroundColor: HOST_D3.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: HOST_D3.border,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  scopeStatic: {
    flex: 1,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  scopePillText: { fontSize: 14, fontWeight: '700', color: HOST_D3.ink, flexShrink: 1 },
  showAllBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 },
  showAllText: { fontSize: 14, fontWeight: '700', color: HOST_D3.deepCoral },
  g1Card: {
    backgroundColor: HOST_D3.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: HOST_D3.border,
    overflow: 'hidden',
    ...CARD_SHADOW,
  },
  mosaicWrap: { width: '100%', height: 240, flexDirection: 'row', backgroundColor: HOST_D3.canvas, position: 'relative' },
  mosaicTile: { flex: 1, height: '100%', position: 'relative', borderRightWidth: 1, borderRightColor: '#FFFFFF' },
  mosaicImg: { width: '100%', height: '100%' },
  // Designer host-score-pill-1229: no-photo tile #E6E8EC with a 56px white initials circle.
  mosaicFallback: { backgroundColor: '#E6E8EC', alignItems: 'center', justifyContent: 'center' },
  mosaicInitials: {
    ...DISPLAY_FONT, fontSize: 20, fontWeight: '800', color: '#111111', width: 56, height: 56, borderRadius: 28,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', textAlign: 'center',
    lineHeight: 54, overflow: 'hidden',
  },
  nameplate: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    maxWidth: '90%',
    height: 24,
    justifyContent: 'center',
    backgroundColor: '#111111',
    borderRadius: 999,
    paddingHorizontal: 9,
  },
  nameplateText: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: '#FFFFFF' },
  openSpotTile: {
    width: 112,
    height: '100%',
    backgroundColor: '#FFF1EF',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
    gap: 8,
  },
  openSpotInset: {
    position: 'absolute',
    top: 8,
    left: 8,
    right: 8,
    bottom: 8,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: HOST_D3.coral,
    borderRadius: 12,
  },
  openSpotDash: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: HOST_D3.deepCoral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  openSpotTileText: { fontSize: 14, lineHeight: 18, fontWeight: '600', color: HOST_D3.ink, textAlign: 'center' },
  mosaicTopBarNarrow: { top: 8, left: 8, right: 8 },
  mosaicTopBar: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    zIndex: 3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  whitePill: { backgroundColor: 'rgba(255,255,255,0.94)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  whitePillText: { fontSize: 12, fontWeight: '700', color: HOST_D3.ink },
  coralPill: { backgroundColor: HOST_D3.coral, flexShrink: 1, maxWidth: '72%', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  coralPillText: { fontSize: 12, fontWeight: '800', color: HOST_D3.inkOnCoral },
  g1Body: { padding: 16, gap: 10 },
  g1HeadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  g1Name: { ...DISPLAY_FONT, fontSize: 20, fontWeight: '800', color: HOST_D3.ink, flexShrink: 1 },
  spotPill: { backgroundColor: HOST_D3.tint, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  spotPillText: { fontSize: 12, fontWeight: '700', color: HOST_D3.ink },
  factList: { gap: 6 },
  factRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  factLabel: { fontSize: 14, color: HOST_D3.secondary, minWidth: 76 },
  factValue: { fontSize: 14, fontWeight: '600', color: HOST_D3.ink, flex: 1, marginLeft: 'auto', textAlign: 'right' },
  fitLine: {
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: HOST_D3.canvas,
    borderWidth: 1,
    borderColor: HOST_D3.border,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fitLineText: { fontSize: 14, fontWeight: '700', color: HOST_D3.ink, flex: 1 },
  fitExpandedBox: {
    backgroundColor: HOST_D3.canvas,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 4,
  },
  fitExpandedItem: { fontSize: 14, color: HOST_D3.ink },
  rosterFooter: {
    minHeight: 44,
    borderTopWidth: 1,
    borderTopColor: HOST_D3.hairline,
    paddingTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rosterText: { fontSize: 14, fontWeight: '600', color: HOST_D3.secondary, flex: 1 },
  actionsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 28, marginTop: 16 },
  actionCol: { alignItems: 'center', gap: 6 },
  passCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: HOST_D3.card,
    borderWidth: 1.5,
    borderColor: HOST_D3.border,
    alignItems: 'center',
    justifyContent: 'center',
    ...CARD_SHADOW,
  },
  viewCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: HOST_D3.card,
    borderWidth: 1,
    borderColor: HOST_D3.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  likeCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: HOST_D3.coral,
    alignItems: 'center',
    justifyContent: 'center',
    ...CARD_SHADOW,
  },
  actionLabel: { fontSize: 14, fontWeight: '700', color: HOST_D3.ink },
  helperRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 12 },
  helperText: { ...BODY_FONT, fontSize: 14, color: HOST_D3.secondary },
  kbdHint: { fontSize: 14, color: HOST_D3.secondary, textAlign: 'center', marginTop: 8 },
  undoToast: { marginTop: 12, backgroundColor: HOST_D3.ink, borderRadius: 14, overflow: 'hidden' },
  undoTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 10, gap: 10 },
  undoText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF', flex: 1 },
  undoBtn: { minHeight: 36, paddingHorizontal: 14, borderRadius: 999, backgroundColor: HOST_D3.coral, alignItems: 'center', justifyContent: 'center' },
  undoBtnText: { fontSize: 14, fontWeight: '800', color: HOST_D3.inkOnCoral },
  undoTrack: { height: 4, backgroundColor: 'rgba(255,255,255,0.2)' },
  undoFill: { height: '100%', backgroundColor: HOST_D3.coral },
  emptyCenter: { flexGrow: 1, padding: 20, alignItems: 'center', justifyContent: 'center' },
  emptyCard: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: HOST_D3.card,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: HOST_D3.border,
    ...CARD_SHADOW,
  },
  emptyIconCircle: { width: 56, height: 56, borderRadius: 28, backgroundColor: HOST_D3.tint, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { ...DISPLAY_FONT, fontSize: 19, fontWeight: '800', color: HOST_D3.ink, textAlign: 'center' },
  emptySub: { fontSize: 14, lineHeight: 20, color: HOST_D3.secondary, textAlign: 'center' },
  coralBtn: { minHeight: 44, paddingHorizontal: 18, borderRadius: 999, backgroundColor: HOST_D3.coral, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  coralBtnFull: { width: '100%', minHeight: 48, borderRadius: 999, backgroundColor: HOST_D3.coral, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 8 },
  coralBtnText: { fontSize: 15, fontWeight: '800', color: HOST_D3.inkOnCoral },
  outlineBtn: { minHeight: 44, paddingHorizontal: 18, borderRadius: 999, backgroundColor: HOST_D3.card, borderWidth: 1, borderColor: HOST_D3.border, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  outlineBtnFull: { width: '100%', minHeight: 48, borderRadius: 999, backgroundColor: HOST_D3.card, borderWidth: 1, borderColor: HOST_D3.border, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  outlineBtnText: { fontSize: 15, fontWeight: '700', color: HOST_D3.ink },
  matchCard: { width: '100%', maxWidth: 460, backgroundColor: HOST_D3.card, borderRadius: 20, padding: 24, borderWidth: 1, borderColor: HOST_D3.border, alignItems: 'center', ...CARD_SHADOW },
  matchMediaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, marginBottom: 20 },
  matchCol: { alignItems: 'center', gap: 6, width: 120 },
  matchMiniMosaic: { width: 104, height: 104, borderRadius: 16, overflow: 'hidden', flexDirection: 'row', backgroundColor: HOST_D3.tint },
  matchMiniInitials: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: HOST_D3.tint },
  matchMiniInitialsText: { fontSize: 20, fontWeight: '800', color: HOST_D3.ink },
  matchThumb: { width: 104, height: 104, borderRadius: 16 },
  matchPhotoLabel: { fontSize: 14, fontWeight: '700', color: HOST_D3.ink },
  matchHeartBadge: { width: 44, height: 44, borderRadius: 22, backgroundColor: HOST_D3.coral, alignItems: 'center', justifyContent: 'center' },
  matchHeadline: { ...DISPLAY_FONT, fontSize: 28, fontWeight: '800', color: HOST_D3.ink, textAlign: 'center' },
  matchSubline: { fontSize: 16, fontWeight: '700', color: HOST_D3.deepCoral, textAlign: 'center', marginTop: 6 },
  matchExplainer: { fontSize: 15, lineHeight: 22, color: HOST_D3.secondary, textAlign: 'center', marginTop: 8, marginBottom: 12 },
  rightRail: { width: 310, gap: 14 },
  railCard: { backgroundColor: HOST_D3.card, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: HOST_D3.border, ...CARD_SHADOW },
  railTitle: { ...DISPLAY_FONT, fontSize: 17, fontWeight: '800', color: HOST_D3.ink },
  railSub: { fontSize: 14, color: HOST_D3.secondary, marginTop: 4 },
  railEmpty: { fontSize: 14, color: HOST_D3.secondary, marginTop: 10 },
  railRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  railBadge: { width: 36, height: 36, borderRadius: 18, backgroundColor: HOST_D3.tint, alignItems: 'center', justifyContent: 'center' },
  railName: { fontSize: 14, fontWeight: '700', color: HOST_D3.ink },
  railMeta: { fontSize: 14, color: HOST_D3.secondary },
  railMsgBtn: { minHeight: 36, paddingHorizontal: 12, borderRadius: 999, backgroundColor: HOST_D3.coral, alignItems: 'center', justifyContent: 'center' },
  railMsgBtnText: { fontSize: 14, fontWeight: '700', color: HOST_D3.inkOnCoral },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  modalSheet: { width: '100%', maxWidth: 420, backgroundColor: HOST_D3.card, borderRadius: 18, padding: 20, borderWidth: 1, borderColor: HOST_D3.border },
  modalHeadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  closeCircle: { width: 44, height: 44, borderRadius: 22, backgroundColor: HOST_D3.canvas, alignItems: 'center', justifyContent: 'center' },
  modalTitle: { ...DISPLAY_FONT, fontSize: 19, fontWeight: '800', color: HOST_D3.ink, marginBottom: 8 },
  pickerOption: { minHeight: 52, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: HOST_D3.border },
  pickerOptionOn: { backgroundColor: HOST_D3.tint, borderColor: HOST_D3.coral },
  pickerTitle: { fontSize: 15, fontWeight: '700', color: HOST_D3.ink },
  pickerMeta: { fontSize: 14, color: HOST_D3.secondary },
  radioOuter: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: HOST_D3.secondary, alignItems: 'center', justifyContent: 'center' },
  radioOuterOn: { borderColor: HOST_D3.coral },
  radioInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: HOST_D3.coral },
  mismatchBox: { backgroundColor: HOST_D3.canvas, borderRadius: 10, padding: 12, borderWidth: 1, borderColor: HOST_D3.border },
  mismatchText: { fontSize: 14, lineHeight: 20, color: HOST_D3.ink },
  detailDesc: { fontSize: 15, lineHeight: 22, color: HOST_D3.ink, marginTop: 10 },
  detailAvatar: { width: 40, height: 40, borderRadius: 20 },
  // Designer host-score-pill-1229 (.ochip, .gavg, .mcard)
  oChip: {
    flexDirection: 'row', alignItems: 'center', gap: 5, height: 28, paddingHorizontal: 10, paddingVertical: 0,
    backgroundColor: '#FFFFFF', borderWidth: Platform.OS === 'ios' ? 0.5 : 1, borderColor: 'rgba(17,17,17,0.08)',
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 2px 8px rgba(17,17,17,0.18)' } as any) : {}),
  },
  oChipText: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
  groupAvgRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 10 },
  groupAvgLabel: { fontSize: 14, fontWeight: '600', color: HOST_D3.secondary },
  memberCard: {
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: HOST_D3.border, borderRadius: 16,
    padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 80,
  },
  memberPhoto: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#E6E8EC' },
  memberPhotoFallback: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)' },
  memberInitial: { ...DISPLAY_FONT, fontSize: 18, fontWeight: '800', color: HOST_D3.ink },
  memberCol: { flex: 1, minWidth: 0, flexDirection: 'column', gap: 6, alignItems: 'flex-start' },
  memberName: { fontSize: 16, lineHeight: 20, fontWeight: '700', color: HOST_D3.ink },
});
