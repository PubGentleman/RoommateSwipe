import { SuperStarIcon } from '../superMessage/SuperStarIcon';
import { SUPER_BORDER_COLOR, SUPER_SENT_BG, SUPER_EXPLAINER } from '../../constants/boostVsSuperCopy';
import { HostRenterGender } from '../../components/HostRenterGender';
import { BoostedBadge } from '../boost/BoostKit';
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
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { acceptsAgentOffers } from '../../utils/agentOffers';
import { getMyListings } from '../../services/listingService';
import { getReceivedInterestCards, recordSwipeAction } from '../../services/discoverService';
import { sendInvite } from '../../services/inviteToApplyService';
import { getHostRecommendations } from '../../services/piMatchingService';
import { reorderWithPiFirst } from '../../utils/piReorder';
import { fetchLiveProfileBoostUserIds, fetchLiveProfileBoostExpiries, boostMsLeft } from '../../services/profileBoostService';
import { placeBoostedFairly } from '../../utils/boostRotation';
import { getShortlistedRenterIds, addToShortlist, removeFromShortlist } from '../../services/agentMatchmakerService';
import { useVerificationStatuses } from '../../hooks/useVerificationStatuses';
import { isVerifiedStatus } from '../../utils/verificationBadges';
import { HOST_PI_RANKING_ENABLED } from '../../constants/noLicenseFlags';
import { SuperMessageComposerModal } from '../superMessage/SuperMessageComposerModal';
import { listMySentSuperMessages } from '../../services/superMessageService';
import {
  canOfferSuperToRenter,
  emptyHostDeckMessagePrefs,
  fetchHostDeckMessagePrefs,
  showsOpenToHostLabel,
  type HostDeckMessagePrefs,
} from '../../services/hostDeckMessagePrefs';
import { SUPER_MESSAGE_COPY } from '../../constants/superMessageCopy';
import { useMonetizationFlags } from '../../hooks/useMonetizationFlags';
import { filterHostDeckCandidateIds } from '../../services/liveInHostGenderService';
import { isEligibleSharedHomeListing, LISTING_TYPE_ROOM_IN_HOST_HOME } from '../../constants/sharedLivingGenderPref';
import { TextInput } from 'react-native';
import {
  HOST_D3,
  buildHostSafeRenterCard,
  isRenterMutualLike,
  type HostSafeRenterCard,
} from '../../utils/hostTabsD3';

const DISPLAY_FONT = Platform.OS === 'web'
  ? ({ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" } as any)
  : {};
const BODY_FONT = Platform.OS === 'web'
  ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any)
  : {};

/** Host-safe column select: strictly omits age, birthday, occupation, zodiac, and gender. */
const HOST_DECK_SELECT = [
  'id, role, display_name, first_name, avatar_url, bio, accept_agent_offers, account_restricted, neighborhood, city, preferred_neighborhoods, move_in_timeline',
  'profile:profiles(budget_min, budget_max, move_in_date, cleanliness, sleep_schedule, pets, has_pets, smoking, photos, preferred_neighborhoods, interests)',
].join(', ');

interface HostListingOption {
  id: string;
  title: string;
  neighborhood: string;
  rent: number;
  photo: string | null;
  listingType?: string | null;
  liveInAttested?: boolean;
  hostLivesIn?: boolean;
  liveInPrefSuspended?: boolean;
  sharedHomeGenderPref?: string | null;
}

interface PendingLikeUndo {
  card: HostSafeRenterCard;
  listing: HostListingOption | null;
  startedAt: number;
}

interface MutualMatchState {
  card: HostSafeRenterCard;
  listing: HostListingOption | null;
  matchId: string | null;
}

interface DeckFilters {
  maxBudget: number | null;
  nonSmokerOnly: boolean;
  petFriendlyOnly: boolean;
  verifiedOnly: boolean;
  search: string;
}

function computeHostSafeMatchScore(card: HostSafeRenterCard, listing: HostListingOption | null): number {
  let score = 78;
  if (listing) {
    if (card.budgetMax && listing.rent > 0) {
      if (card.budgetMax >= listing.rent) score += 12;
      else if (card.budgetMax >= listing.rent * 0.85) score += 6;
      else score -= 8;
    }
    const lh = (listing.neighborhood || '').toLowerCase();
    const ch = (card.neighborhood || '').toLowerCase();
    if (lh && ch && (lh.includes(ch) || ch.includes(lh))) score += 7;
  }
  if (card.photos.length > 0) score += 2;
  if (card.bio.length > 15) score += 1;
  return Math.max(55, Math.min(99, score));
}

export function HostRoommatesDeckD3({ useWebRoutes = false }: { useWebRoutes?: boolean }) {
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' && width >= 1024;

  const [loading, setLoading] = useState(true);
  const [listings, setListings] = useState<HostListingOption[]>([]);
  const [selectedListingId, setSelectedListingId] = useState<string | null>(null);
  const [listingPickerOpen, setListingPickerOpen] = useState(false);

  const [allCards, setAllCards] = useState<HostSafeRenterCard[]>([]);
  const [hostDeckAllowedIds, setHostDeckAllowedIds] = useState<Set<string> | null>(null);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const [likedCards, setLikedCards] = useState<HostSafeRenterCard[]>([]);
  const [matchedCards, setMatchedCards] = useState<Array<{ card: HostSafeRenterCard; matchId: string | null }>>([]);

  // Preloaded sets to detect mutual likes without waiting for a separate DB roundtrip
  const [incomingLikeSenderIds, setIncomingLikeSenderIds] = useState<Set<string>>(new Set());
  const monFlags = useMonetizationFlags();
  const [superTarget, setSuperTarget] = useState<HostSafeRenterCard | null>(null);
  const [sentSuperIds, setSentSuperIds] = useState<Set<string>>(new Set());
  const [messagePrefs, setMessagePrefs] = useState<HostDeckMessagePrefs>(() => emptyHostDeckMessagePrefs(false));
  useEffect(() => {
    if (!user?.id) return;
    listMySentSuperMessages().then((rows) => {
      const s = new Set<string>();
      for (const r of rows) {
        if (r.recipientUserId && (r.status === 'delivered' || r.status === 'ignored')) s.add(r.recipientUserId);
      }
      setSentSuperIds(s);
    }).catch(() => undefined);
  }, [user?.id]);
  const allCardIdsKey = allCards.map((x) => x.id).join(',');
  useEffect(() => {
    let cancelled = false;
    if (!allCardIdsKey) {
      setMessagePrefs(emptyHostDeckMessagePrefs(false));
      return;
    }
    fetchHostDeckMessagePrefs(allCardIdsKey.split(',')).then((prefs) => {
      if (!cancelled) setMessagePrefs(prefs);
    });
    return () => { cancelled = true; };
  }, [allCardIdsKey]);
  const [existingMatchedUserIds, setExistingMatchedUserIds] = useState<Set<string>>(new Set());

  // Card photo carousel index
  const [photoIdx, setPhotoIdx] = useState(0);

  // Modals & states
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const [filters, setFilters] = useState<DeckFilters>({ maxBudget: null, nonSmokerOnly: false, petFriendlyOnly: false, verifiedOnly: false, search: '' });
  const [piActive, setPiActive] = useState(false);
  const [piOrder, setPiOrder] = useState<string[]>([]);
  const [piLoading, setPiLoading] = useState(false);
  const [shortlisted, setShortlisted] = useState<Set<string>>(new Set());
  const [deckNotice, setDeckNotice] = useState<string | null>(null);
  const [profileCard, setProfileCard] = useState<HostSafeRenterCard | null>(null);
  const [mutualMatch, setMutualMatch] = useState<MutualMatchState | null>(null);

  // 5-second private Like Undo toast
  const [pendingUndo, setPendingUndo] = useState<PendingLikeUndo | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingUndoRef = useRef<PendingLikeUndo | null>(null);
  const undoProgress = useRef(new Animated.Value(1)).current;

  // Pan gesture for horizontal swipe
  const panX = useRef(new Animated.Value(0)).current;

  const selectedListing = useMemo(
    () => listings.find((l) => l.id === selectedListingId) || listings[0] || null,
    [listings, selectedListingId]
  );

  const loadDeck = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [rawListings, incomingCards, sentCardsRes, matchesRes, rentersRes] = await Promise.all([
        getMyListings(user.id).catch(() => []),
        getReceivedInterestCards(user.id).catch(() => []),
        supabase
          .from('interest_cards')
          .select('recipient_id, action')
          .eq('sender_id', user.id),
        supabase
          .from('matches')
          .select('id, user_id_1, user_id_2')
          .or(`user_id_1.eq.${user.id},user_id_2.eq.${user.id}`),
        supabase
          .from('users')
          .select(HOST_DECK_SELECT)
          .eq('role', 'renter')
          .eq('accept_agent_offers', true)
          .or('account_restricted.is.null,account_restricted.eq.false')
          .neq('id', user.id)
          .limit(60),
      ]);

      const listingOpts: HostListingOption[] = (Array.isArray(rawListings) ? rawListings : [])
        .filter((l: any) => !l.is_archived && !l.is_rented)
        .map((l: any) => {
          const photos = Array.isArray(l.photos) ? l.photos : [];
          const firstPhoto = photos[0] ? (typeof photos[0] === 'string' ? photos[0] : photos[0]?.url || photos[0]?.uri) : null;
          return {
            id: String(l.id),
            title: String(l.title || 'Private room'),
            neighborhood: String(l.neighborhood || l.city || 'NYC'),
            rent: Number(l.rent ?? l.price ?? 0) || 0,
            photo: firstPhoto,
            listingType: l.listing_type ?? null,
            liveInAttested: l.live_in_attested === true,
            hostLivesIn: l.host_lives_in === true,
            liveInPrefSuspended: l.live_in_pref_suspended === true,
            sharedHomeGenderPref: isEligibleSharedHomeListing(l) && l.preferred_tenant_gender && l.preferred_tenant_gender !== 'any' ? String(l.preferred_tenant_gender) : null,
          };
        });
      setListings(listingOpts);
      const activeListing = listingOpts[0] || null;
      if (activeListing) setSelectedListingId((cur) => cur || activeListing.id);

      const incomingSet = new Set<string>();
      for (const c of Array.isArray(incomingCards) ? incomingCards : []) {
        if (c.action === 'like' || c.action === 'super_interest' || c.action === 'super_like') {
          if (c.sender_id) incomingSet.add(String(c.sender_id));
        }
      }
      setIncomingLikeSenderIds(incomingSet);

      const matchMap = new Map<string, string>();
      const matchUserSet = new Set<string>();
      for (const m of (matchesRes.data || []) as any[]) {
        const otherId = String(m.user_id_1) === user.id ? String(m.user_id_2) : String(m.user_id_1);
        matchUserSet.add(otherId);
        matchMap.set(otherId, String(m.id));
      }
      setExistingMatchedUserIds(matchUserSet);

      const alreadySentLikeIds = new Set<string>();
      const alreadyPassedIds = new Set<string>();
      for (const s of (sentCardsRes.data || []) as any[]) {
        if (s.action === 'like' || s.action === 'super_interest') alreadySentLikeIds.add(String(s.recipient_id));
        else if (s.action === 'pass') alreadyPassedIds.add(String(s.recipient_id));
      }

      // Renters who already liked this host remain visible even if they did not opt in to general browsing.
      let rawRenters = ((rentersRes.data || []) as any[]).filter((u: any) => acceptsAgentOffers(u.accept_agent_offers) && !u.account_restricted);
      const missingIncoming = Array.from(incomingSet).filter((id) => !rawRenters.some((u: any) => String(u.id) === id));
      if (missingIncoming.length > 0) {
        const { data: interested } = await supabase
          .from('users')
          .select(HOST_DECK_SELECT)
          .eq('role', 'renter')
          .in('id', missingIncoming)
          .neq('id', user!.id);
        rawRenters = [...rawRenters, ...((interested || []) as any[]).filter((u: any) => !u.account_restricted)];
      }
      const mapped = rawRenters
        .map((r) => {
          const base = buildHostSafeRenterCard(r);
          const score = computeHostSafeMatchScore(base, activeListing);
          return { ...base, matchScore: score };
        })
        .filter((c) => Boolean(c.id));

      // Sort: renters with photos and higher match scores first
      mapped.sort((a, b) => {
        const pa = a.photos.length > 0 ? 1 : 0;
        const pb = b.photos.length > 0 ? 1 : 0;
        if (pb !== pa) return pb - pa;
        return (b.matchScore ?? 0) - (a.matchScore ?? 0);
      });

      const initialLikes = mapped.filter((c) => alreadySentLikeIds.has(c.id) && !matchUserSet.has(c.id));
      const initialMatches = mapped
        .filter((c) => matchUserSet.has(c.id))
        .map((c) => ({ card: c, matchId: matchMap.get(c.id) || null }));

      setAllCards(mapped);
      setLikedCards(initialLikes);
      setMatchedCards(initialMatches);
      setDismissedIds(new Set([...alreadySentLikeIds, ...alreadyPassedIds, ...matchUserSet]));
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void loadDeck();
  }, [loadDeck]);

  // Filtered deck of unseen cards
  const verificationStatuses = useVerificationStatuses(allCards.map((c) => c.id));

  useEffect(() => {
    if (!user?.id) return;
    getShortlistedRenterIds(user.id).then((ids) => setShortlisted(new Set(ids || []))).catch(() => undefined);
  }, [user?.id]);

  const togglePi = async () => {
    if (piActive) { setPiActive(false); return; }
    if (!selectedListing || !user?.id) {
      setDeckNotice('Pick one of your listings first to use Pi order.');
      return;
    }
    setPiLoading(true);
    try {
      const recs = await getHostRecommendations(user.id, selectedListing.id);
      const raw: any[] = Array.isArray(recs) ? recs : ((recs as any)?.recommendations || []);
      const ids = raw.filter((r: any) => !r.type || r.type === 'renter').map((r: any) => r.target_id || r.renterId || r.renter_id || r.id).filter(Boolean) as string[];
      setPiOrder(ids);
      setPiActive(true);
      setDeckNotice(ids.length ? 'Pi order is on. Suggested renters are first; nobody is removed.' : 'Pi has no suggestions yet. Your full renter list is unchanged.');
    } catch {
      setDeckNotice('Pi order is unavailable right now. Your full renter list is unchanged.');
    } finally {
      setPiLoading(false);
    }
  };

  const toggleShortlist = async (card: HostSafeRenterCard) => {
    if (!user?.id) return;
    const on = shortlisted.has(card.id);
    const next = new Set(shortlisted);
    if (on) next.delete(card.id); else next.add(card.id);
    setShortlisted(next);
    try {
      if (on) await removeFromShortlist(user.id, card.id);
      else await addToShortlist(user.id, card.id, selectedListing?.id);
      setDeckNotice(on ? 'Removed ' + card.displayName + ' from shortlist' : 'Added ' + card.displayName + ' to shortlist');
    } catch {
      setShortlisted(shortlisted);
      setDeckNotice('Could not update shortlist');
    }
  };

  useEffect(() => {
    let cancelled = false;
    const isSharedHomeWithPref =
      selectedListing &&
      (selectedListing.listingType === LISTING_TYPE_ROOM_IN_HOST_HOME || selectedListing.listingType === 'room') &&
      selectedListing.liveInAttested === true &&
      selectedListing.hostLivesIn === true &&
      selectedListing.liveInPrefSuspended !== true &&
      !!selectedListing.sharedHomeGenderPref &&
      selectedListing.sharedHomeGenderPref !== 'any';
    if (!isSharedHomeWithPref || allCards.length === 0) {
      setHostDeckAllowedIds(null);
      return;
    }
    filterHostDeckCandidateIds(selectedListing.id, allCards.map((c) => c.id)).then((allowed) => {
      if (!cancelled) setHostDeckAllowedIds(allowed);
    });
    return () => { cancelled = true; };
  }, [selectedListing?.id, selectedListing?.listingType, selectedListing?.liveInAttested, selectedListing?.hostLivesIn, selectedListing?.liveInPrefSuspended, selectedListing?.sharedHomeGenderPref, allCards]);
  // CTO-66: live renter profile boosts (server-filtered: is_active AND expires_at > now()).
  const [liveBoostIds, setLiveBoostIds] = useState<Set<string>>(new Set());
  const [liveBoostEnds, setLiveBoostEnds] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    let alive = true;
    fetchLiveProfileBoostExpiries().then((m) => { if (alive) { setLiveBoostEnds(m); setLiveBoostIds(new Set(m.keys())); } }).catch(() => {});
    return () => { alive = false; };
  }, [allCards]);

  const visibleDeck = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    let list = allCards
      .filter((c) => !dismissedIds.has(c.id))
      .filter((c) => !hostDeckAllowedIds || hostDeckAllowedIds.has(c.id))
      .filter((c) => {
        if (filters.maxBudget && c.budgetMax && c.budgetMax < filters.maxBudget * 0.7) return false;
        if (filters.nonSmokerOnly && c.smoking && /yes|smoker|regular/i.test(c.smoking) && !/non|no/i.test(c.smoking)) return false;
        if (filters.petFriendlyOnly && c.pets && /no pets/i.test(c.pets)) return false;
        if (filters.verifiedOnly && !isVerifiedStatus(verificationStatuses[c.id])) return false;
        if (q && !(c.displayName + ' ' + c.neighborhood + ' ' + (c.lifestyleTags || []).join(' ')).toLowerCase().includes(q)) return false;
        return true;
      })
      .map((c) => ({
        ...c,
        matchScore: computeHostSafeMatchScore(c, selectedListing),
      }));
    if (piActive && HOST_PI_RANKING_ENABLED) list = reorderWithPiFirst(list, piOrder);
    // CTO-66: after filters and Pi order; boosted renters capped at ~1 in 3 slots. Scores unchanged.
    list = placeBoostedFairly(list, (c) => liveBoostIds.has(String(c.id)), user?.id ?? '');
    return list;
  }, [allCards, dismissedIds, hostDeckAllowedIds, filters, selectedListing, verificationStatuses, piActive, piOrder, liveBoostIds, user?.id]);

  const currentCard = visibleDeck[0] || null;

  useEffect(() => {
    setPhotoIdx(0);
    panX.setValue(0);
  }, [currentCard?.id, panX]);

  const commitPrivateLike = useCallback(async (pending: PendingLikeUndo) => {
    if (!user?.id) return;
    try {
      await recordSwipeAction(
        user.id,
        pending.card.id,
        'like',
        pending.card.matchScore ?? undefined,
        pending.listing?.id ?? null
      );
      // Check if a mutual match was created server-side (e.g. renter liked while host was browsing)
      const { data: m } = await supabase
        .from('matches')
        .select('id')
        .or(`and(user_id_1.eq.${user.id},user_id_2.eq.${pending.card.id}),and(user_id_1.eq.${pending.card.id},user_id_2.eq.${user.id})`)
        .maybeSingle();
      if ((m as any)?.id) {
        const matchId = String((m as any).id);
        if (pending.listing?.id) {
          sendInvite(pending.card.id, pending.listing.id).catch(() => undefined);
        }
        setLikedCards((prev) => prev.filter((x) => x.id !== pending.card.id));
        setMatchedCards((prev) =>
          prev.some((x) => x.card.id === pending.card.id) ? prev : [{ card: pending.card, matchId }, ...prev]
        );
        setMutualMatch({ card: pending.card, listing: pending.listing, matchId });
      }
    } catch { /* keep optimistic state on transient error */ }
  }, [user?.id]);

  const flushPendingUndo = useCallback(() => {
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    const cur = pendingUndoRef.current;
    if (cur) {
      pendingUndoRef.current = null;
      setPendingUndo(null);
      void commitPrivateLike(cur);
    }
  }, [commitPrivateLike]);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
      if (pendingUndoRef.current) {
        void commitPrivateLike(pendingUndoRef.current);
        pendingUndoRef.current = null;
      }
    };
  }, [commitPrivateLike]);

  const handlePass = useCallback((card: HostSafeRenterCard | null) => {
    if (!card || !user?.id) return;
    flushPendingUndo();
    setProfileCard(null);
    setDismissedIds((prev) => new Set(prev).add(card.id));
    recordSwipeAction(user.id, card.id, 'pass', card.matchScore ?? undefined, selectedListing?.id ?? null).catch(() => undefined);
  }, [user?.id, flushPendingUndo, selectedListing?.id]);

  const handleLike = useCallback(async (card: HostSafeRenterCard | null) => {
    if (!card || !user?.id) return;
    flushPendingUndo();
    setProfileCard(null);
    setDismissedIds((prev) => new Set(prev).add(card.id));

    const isMutual = isRenterMutualLike(card.id, incomingLikeSenderIds, existingMatchedUserIds);
    if (isMutual) {
      let matchId: string | null = null;
      try {
        await recordSwipeAction(user.id, card.id, 'like', card.matchScore ?? undefined, selectedListing?.id ?? null);
        const { data: m } = await supabase
          .from('matches')
          .select('id')
          .or(`and(user_id_1.eq.${user.id},user_id_2.eq.${card.id}),and(user_id_1.eq.${card.id},user_id_2.eq.${user.id})`)
          .maybeSingle();
        if ((m as any)?.id) matchId = String((m as any).id);
        if (selectedListing?.id) {
          await sendInvite(card.id, selectedListing.id).catch(() => undefined);
        }
      } catch { /* still show match celebration if mutual */ }

      setMatchedCards((prev) =>
        prev.some((x) => x.card.id === card.id) ? prev : [{ card, matchId }, ...prev]
      );
      setMutualMatch({ card, listing: selectedListing, matchId });
      return;
    }

    // Private Like: renter is NOT notified and NO invite is sent. Show 5s "Liked · Undo" toast.
    const nextPending: PendingLikeUndo = { card, listing: selectedListing, startedAt: Date.now() };
    pendingUndoRef.current = nextPending;
    setPendingUndo(nextPending);
    setLikedCards((prev) => (prev.some((x) => x.id === card.id) ? prev : [card, ...prev]));

    undoProgress.setValue(1);
    Animated.timing(undoProgress, {
      toValue: 0,
      duration: 5000,
      useNativeDriver: false,
    }).start();

    undoTimerRef.current = setTimeout(() => {
      undoTimerRef.current = null;
      const cur = pendingUndoRef.current;
      if (cur && cur.card.id === card.id) {
        pendingUndoRef.current = null;
        setPendingUndo(null);
        void commitPrivateLike(cur);
      }
    }, 5000);
  }, [user?.id, flushPendingUndo, incomingLikeSenderIds, existingMatchedUserIds, selectedListing, undoProgress, commitPrivateLike]);

  const handleUndo = useCallback(() => {
    const cur = pendingUndoRef.current;
    if (!cur) return;
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    pendingUndoRef.current = null;
    setPendingUndo(null);
    setLikedCards((prev) => prev.filter((x) => x.id !== cur.card.id));
    setDismissedIds((prev) => {
      const next = new Set(prev);
      next.delete(cur.card.id);
      return next;
    });
  }, []);

  // Desktop keyboard shortcuts: ← Pass · → Like · ↑ / Enter Profile · Z Undo
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || mutualMatch) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePass(currentCard);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        void handleLike(currentCard);
      } else if (e.key === 'ArrowUp' || e.key === 'Enter') {
        if (currentCard && !profileCard) {
          e.preventDefault();
          setProfileCard(currentCard);
        }
      } else if (e.key === 'z' || e.key === 'Z') {
        if (pendingUndoRef.current) {
          e.preventDefault();
          handleUndo();
        }
      } else if (e.key === 'Escape') {
        setProfileCard(null);
        setFilterModalOpen(false);
        setListingPickerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentCard, mutualMatch, profileCard, handlePass, handleLike, handleUndo]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_evt, g) => Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderMove: (_evt, g) => {
          panX.setValue(g.dx);
        },
        onPanResponderRelease: (_evt, g) => {
          if (g.dx > 90) {
            Animated.timing(panX, { toValue: 400, duration: 160, useNativeDriver: false }).start(() => {
              panX.setValue(0);
              void handleLike(currentCard);
            });
          } else if (g.dx < -90) {
            Animated.timing(panX, { toValue: -400, duration: 160, useNativeDriver: false }).start(() => {
              panX.setValue(0);
              handlePass(currentCard);
            });
          } else {
            Animated.spring(panX, { toValue: 0, useNativeDriver: false }).start();
          }
        },
      }),
    [panX, handleLike, handlePass, currentCard]
  );

  const openMessages = (matchId?: string | null, renterId?: string) => {
    setMutualMatch(null);
    try {
      if (useWebRoutes) {
        navigation.navigate('WebMessages' as any, { matchId: matchId || undefined, participantId: renterId });
      } else if (matchId) {
        navigation.navigate('Messages' as any, { screen: 'Chat', params: { matchId } } as any);
      } else {
        navigation.navigate('Messages' as any, { screen: 'MessagesList' } as any);
      }
    } catch { /* no-op */ }
  };

  const activeFilterCount = (filters.maxBudget ? 1 : 0) + (filters.nonSmokerOnly ? 1 : 0) + (filters.petFriendlyOnly ? 1 : 0) + (filters.verifiedOnly ? 1 : 0);

  if (loading) {
    return (
      <View style={st.loadingWrap}>
        <ActivityIndicator size="large" color={HOST_D3.coral} />
      </View>
    );
  }

  // Mutual Like — "It's a match" full-screen moment
  if (mutualMatch) {
    const mCard = mutualMatch.card;
    const mListing = mutualMatch.listing;
    return (
      <ScrollView style={st.page} contentContainerStyle={st.matchScreenContent} testID="host-mutual-match-screen">
        <View style={st.matchCard}>
          <View style={st.matchPhotosRow}>
            <View style={st.matchPhotoCol}>
              {mCard.photos[0] ? (
                <Image source={{ uri: mCard.photos[0] }} style={st.matchThumb} resizeMode="cover" />
              ) : (
                <View style={[st.matchThumb, st.matchThumbFallback]}>
                  <Text style={st.matchThumbInitials}>{mCard.initials}</Text>
                </View>
              )}
              <Text style={st.matchPhotoLabel} numberOfLines={1}>{mCard.displayName}</Text>
            </View>

            <View style={st.matchHeartBadge}>
              <Feather name="heart" size={20} color={HOST_D3.inkOnCoral} />
            </View>

            <View style={st.matchPhotoCol}>
              {mListing?.photo ? (
                <Image source={{ uri: mListing.photo }} style={st.matchThumb} resizeMode="cover" />
              ) : (
                <View style={[st.matchThumb, st.matchThumbFallback]}>
                  <Feather name="home" size={28} color={HOST_D3.ink} />
                </View>
              )}
              <Text style={st.matchPhotoLabel} numberOfLines={1}>Your listing</Text>
            </View>
          </View>

          <Text style={st.matchHeadline} testID="host-match-headline">It's a match</Text>
          <Text style={st.matchSubline} testID="host-match-subline">
            Invite to apply sent to {mCard.displayName}.
          </Text>
          <Text style={st.matchExplainer}>
            You both liked each other: you liked {mCard.firstName}, and {mCard.firstName} liked {mListing?.title || 'your listing'}.
          </Text>

          <Pressable
            onPress={() => openMessages(mutualMatch.matchId, mCard.id)}
            accessibilityRole="button"
            accessibilityLabel={'Message ' + mCard.firstName}
            testID="host-match-message-btn"
            style={st.matchPrimaryBtn}
          >
            <Feather name="message-circle" size={18} color={HOST_D3.inkOnCoral} />
            <Text style={st.matchPrimaryBtnText}>Message {mCard.firstName}</Text>
          </Pressable>

          <Pressable
            onPress={() => setMutualMatch(null)}
            accessibilityRole="button"
            accessibilityLabel="Keep browsing"
            testID="host-match-keep-browsing"
            style={st.matchOutlineBtn}
          >
            <Text style={st.matchOutlineBtnText}>Keep browsing</Text>
          </Pressable>
        </View>
      </ScrollView>
    );
  }

  const deckColumn = (
    <View style={[st.deckCol, isDesktop && st.deckColDesktop]}>
      {/* Listing selector + filter icon button (no chip row) */}
      <View style={st.selectorRow}>
        <Pressable
          onPress={() => setListingPickerOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Select listing"
          testID="host-roommates-listing-selector"
          style={st.listingPill}
        >
          {selectedListing?.photo ? (
            <Image source={{ uri: selectedListing.photo }} style={st.listingPillThumb} resizeMode="cover" />
          ) : (
            <View style={[st.listingPillThumb, { backgroundColor: HOST_D3.tint, alignItems: 'center', justifyContent: 'center' }]}>
              <Feather name="home" size={14} color={HOST_D3.ink} />
            </View>
          )}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={st.listingPillOverline}>For listing</Text>
            <Text style={st.listingPillTitle} numberOfLines={1}>
              {selectedListing?.title || 'All active listings'}
            </Text>
          </View>
          <Feather name="chevron-down" size={18} color={HOST_D3.secondary} />
        </Pressable>

        <Pressable
          onPress={() => setFilterModalOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={activeFilterCount > 0 ? `Filters, ${activeFilterCount} active` : 'Filters'}
          testID="host-roommates-filter-btn"
          style={[st.filterBtn, activeFilterCount > 0 && st.filterBtnActive]}
        >
          <Feather name="sliders" size={18} color={HOST_D3.ink} />
          {activeFilterCount > 0 ? (
            <View style={st.filterCountDot}>
              <Text style={st.filterCountText}>{activeFilterCount}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      <View style={st.parityTools} testID="host-roommates-parity-tools">
        <View style={st.searchBox}>
          <Feather name="search" size={16} color={HOST_D3.secondary} />
          <TextInput
            value={filters.search}
            onChangeText={(t) => setFilters((f) => ({ ...f, search: t }))}
            placeholder="Search renters"
            placeholderTextColor={HOST_D3.secondary}
            accessibilityLabel="Search renters"
            testID="host-roommates-search"
            style={st.searchInput}
          />
        </View>
        {HOST_PI_RANKING_ENABLED ? (
          <Pressable
            onPress={() => void togglePi()}
            accessibilityRole="button"
            accessibilityLabel={piActive ? 'Pi order on, tap for default order' : 'Pi order'}
            testID="host-roommates-pi-order"
            style={[st.parityChip, piActive && st.parityChipOn]}
          >
            <Text style={[st.parityChipText, piActive && st.parityChipTextOn]}>{piLoading ? 'Pi…' : piActive ? 'Pi order: ON' : 'Pi order'}</Text>
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => setFilters((f) => ({ ...f, verifiedOnly: !f.verifiedOnly }))}
          accessibilityRole="button"
          accessibilityLabel="Verified renters only"
          testID="host-roommates-verified-only"
          style={[st.parityChip, filters.verifiedOnly && st.parityChipOn]}
        >
          <Text style={[st.parityChipText, filters.verifiedOnly && st.parityChipTextOn]}>Verified only</Text>
        </Pressable>
      </View>
      {deckNotice ? <Text style={st.deckNotice} testID="host-roommates-notice">{deckNotice}</Text> : null}
      {piActive ? <Text style={st.deckNotice}>Pi suggestions first, all renters shown</Text> : null}

      {/* R1 Swipe Card */}
      {currentCard ? (
        <Animated.View
          {...panResponder.panHandlers}
          style={[
            st.r1Card,
            {
              transform: [
                { translateX: panX },
                {
                  rotate: panX.interpolate({
                    inputRange: [-250, 0, 250],
                    outputRange: ['-6deg', '0deg', '6deg'],
                  }),
                },
              ],
            },
          ]}
          testID="host-roommate-r1-card"
        >
          {/* Full-bleed photo with carousel arrows & counter */}
          <View style={st.photoWrap}>
            {currentCard.photos.length > 0 ? (
              <Image
                source={{ uri: currentCard.photos[Math.min(photoIdx, currentCard.photos.length - 1)] }}
                style={st.cardPhoto}
                resizeMode="cover"
              />
            ) : (
              <View style={[st.cardPhoto, st.cardPhotoFallback]}>
                <View style={st.cardPhotoInitialsCircle}>
                  <Text style={st.cardPhotoInitials}>{currentCard.initials}</Text>
                </View>
              </View>
            )}

            {/* Top badges: ROOMMATE + neighborhood + match score */}
            <View style={st.photoTopBar}>
              <View style={st.photoTagsLeft}>
                <View style={st.tagPillWhite}>
                  <Text style={st.tagPillWhiteText}>ROOMMATE</Text>
                </View>
                {/* Spec 4: under 340px hide the neighborhood chip on the photo (it is repeated in the card body). */}
                {width < 340 ? null : (
                <View style={st.tagPillWhite}>
                  <Text style={st.tagPillWhiteText} numberOfLines={1}>{currentCard.neighborhood}</Text>
                </View>
                )}
              </View>
              {currentCard.matchScore !== null ? (
                <View style={st.matchPillCoral}>
                  <Text style={st.matchPillCoralText}>{currentCard.matchScore}% match</Text>
                </View>
              ) : null}
            </View>

            {/* CTO-66: Boosted badge, bottom-left on host cards (spec 4). */}
            {liveBoostIds.has(String(currentCard.id)) ? (
              <View style={{ position: 'absolute', bottom: 12, left: 12, zIndex: 3 }} pointerEvents="none">
                <BoostedBadge msLeft={boostMsLeft(liveBoostEnds.get(String(currentCard.id)))} />
              </View>
            ) : null}

            {/* Carousel controls */}
            {currentCard.photos.length > 1 ? (
              <>
                <Pressable
                  onPress={() => setPhotoIdx((i) => (i > 0 ? i - 1 : currentCard.photos.length - 1))}
                  accessibilityRole="button"
                  accessibilityLabel="Previous photo"
                  style={[st.carouselArrow, { left: 10 }]}
                >
                  <Feather name="chevron-left" size={18} color={HOST_D3.ink} />
                </Pressable>
                <Pressable
                  onPress={() => setPhotoIdx((i) => (i + 1) % currentCard.photos.length)}
                  accessibilityRole="button"
                  accessibilityLabel="Next photo"
                  style={[st.carouselArrow, { right: 10 }]}
                >
                  <Feather name="chevron-right" size={18} color={HOST_D3.ink} />
                </Pressable>
                <View style={st.photoCounter}>
                  <Text style={st.photoCounterText}>
                    {Math.min(photoIdx + 1, currentCard.photos.length)}/{currentCard.photos.length}
                  </Text>
                </View>
              </>
            ) : null}
          </View>

          {/* Host-safe info block: name, budget, neighborhood, move-in, bio, lifestyle tags */}
          <View style={st.cardBody}>
            <View style={st.cardTitleRow}>
              <Text style={st.cardName} numberOfLines={1} testID="host-card-name">{currentCard.displayName}</Text>
              <Text style={st.cardBudget} numberOfLines={1}>{currentCard.budgetLabel}</Text>
            </View>
            <HostRenterGender renterId={currentCard.id} />
            <View style={st.cardMetaRow}>
              <View style={st.metaItem}>
                <Feather name="map-pin" size={14} color={HOST_D3.secondary} />
                <Text style={st.metaText}>{currentCard.neighborhood}</Text>
              </View>
              <View style={st.metaItem}>
                <Feather name="calendar" size={14} color={HOST_D3.secondary} />
                <Text style={st.metaText}>Move-in: {currentCard.moveInLabel}</Text>
              </View>
            </View>
            {incomingLikeSenderIds.has(currentCard.id) ? (
              <Text style={{ fontSize: 13, color: '#5F6368', marginBottom: 4 }} testID="host-eligibility-tag">{SUPER_MESSAGE_COPY.hostTagInterested}</Text>
            ) : showsOpenToHostLabel(messagePrefs, currentCard.id) ? (
              <Text style={{ fontSize: 13, color: '#5F6368', marginBottom: 4 }} testID="host-eligibility-tag">{SUPER_MESSAGE_COPY.hostTagOpenToHost}</Text>
            ) : null}
            {currentCard.bio ? (
              <Text style={st.cardBio} numberOfLines={3}>{currentCard.bio}</Text>
            ) : null}
            {currentCard.lifestyleTags.length > 0 ? (
              <View style={st.tagsWrap}>
                {currentCard.lifestyleTags.map((tag) => (
                  <View key={tag} style={st.lifeTag}>
                    <Text style={st.lifeTagText}>{tag}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        </Animated.View>
      ) : (
        <View style={st.emptyDeckCard} testID="host-roommates-empty">
          <View style={st.emptyIconWrap}>
            <Feather name="users" size={26} color={HOST_D3.ink} />
          </View>
          <Text style={st.emptyDeckTitle}>You've seen everyone for now</Text>
          <Text style={st.emptyDeckSub}>
            Check back soon for new renters, or adjust your filters to see more people.
          </Text>
          {activeFilterCount > 0 ? (
            <Pressable
              onPress={() => setFilters({ maxBudget: null, nonSmokerOnly: false, petFriendlyOnly: false, verifiedOnly: false, search: '' })}
              accessibilityRole="button"
              style={st.resetBtn}
            >
              <Text style={st.resetBtnText}>Clear filters</Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={() => {
                setDismissedIds(new Set());
              }}
              accessibilityRole="button"
              style={st.resetBtn}
            >
              <Text style={st.resetBtnText}>Review passed renters</Text>
            </Pressable>
          )}
        </View>
      )}

      {/* 5-second "Liked · Undo" toast */}
      {pendingUndo ? (
        <View style={st.undoToast} testID="host-like-undo-toast">
          <View style={st.undoToastTop}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
              <Feather name="heart" size={16} color={HOST_D3.coral} />
              <Text style={st.undoToastText} numberOfLines={1}>
                Liked {pendingUndo.card.displayName}
              </Text>
            </View>
            <Pressable
              onPress={handleUndo}
              accessibilityRole="button"
              accessibilityLabel="Undo like"
              testID="host-like-undo-btn"
              style={st.undoActionBtn}
            >
              <Text style={st.undoActionText}>Undo</Text>
            </Pressable>
          </View>
          <View style={st.undoBarTrack}>
            <Animated.View
              style={[
                st.undoBarFill,
                {
                  width: undoProgress.interpolate({
                    inputRange: [0, 1],
                    outputRange: ['0%', '100%'],
                  }),
                },
              ]}
            />
          </View>
        </View>
      ) : null}

      {/* 3 labeled action buttons: Pass · Profile · Like */}
      {currentCard ? (
        <>
          <View style={st.actionsRow} testID="host-roommates-actions">
            <View style={st.actionCol}>
              <Pressable
                onPress={() => handlePass(currentCard)}
                accessibilityRole="button"
                accessibilityLabel={'Pass on ' + currentCard.displayName}
                testID="host-deck-pass-btn"
                style={st.passCircle}
              >
                <Feather name="x" size={24} color={HOST_D3.ink} />
              </Pressable>
              <Text style={st.actionLabel}>Pass</Text>
            </View>

            <View style={st.actionCol}>
              <Pressable
                onPress={() => void toggleShortlist(currentCard)}
                accessibilityRole="button"
                accessibilityLabel={(shortlisted.has(currentCard.id) ? 'Remove ' : 'Shortlist ') + currentCard.displayName}
                testID="host-deck-shortlist-btn"
                style={st.profileCircle}
              >
                <Feather name="bookmark" size={20} color={shortlisted.has(currentCard.id) ? HOST_D3.coral : HOST_D3.ink} />
              </Pressable>
              <Text style={st.actionLabel}>{shortlisted.has(currentCard.id) ? 'Saved' : 'Shortlist'}</Text>
            </View>

            <View style={st.actionCol}>
              <Pressable
                onPress={() => setProfileCard(currentCard)}
                accessibilityRole="button"
                accessibilityLabel={'View profile of ' + currentCard.displayName}
                testID="host-deck-profile-btn"
                style={st.profileCircle}
              >
                <Feather name="user" size={20} color={HOST_D3.ink} />
              </Pressable>
              <Text style={st.actionLabel}>Profile</Text>
            </View>

            {monFlags.superMessageEnabled &&
              canOfferSuperToRenter(messagePrefs, currentCard.id, incomingLikeSenderIds.has(currentCard.id)) ? (
              <View style={st.actionCol}>
                <Pressable
                  onPress={() => { if (!sentSuperIds.has(currentCard.id)) setSuperTarget(currentCard); }}
                  disabled={sentSuperIds.has(currentCard.id)}
                  accessibilityRole="button"
                  accessibilityLabel={sentSuperIds.has(currentCard.id) ? 'Super sent to ' + currentCard.displayName : 'Super message ' + currentCard.displayName}
                  testID="host-deck-super-btn"
                  style={[st.profileCircle, { borderColor: SUPER_BORDER_COLOR }, sentSuperIds.has(currentCard.id) ? { backgroundColor: SUPER_SENT_BG } : null]}
                >
                  <SuperStarIcon size={20} filled={sentSuperIds.has(currentCard.id)} />
                </Pressable>
                <Text style={st.actionLabel}>{sentSuperIds.has(currentCard.id) ? 'Super sent' : 'Super'}</Text>
              </View>
            ) : null}

            <View style={st.actionCol}>
              <Pressable
                onPress={() => void handleLike(currentCard)}
                accessibilityRole="button"
                accessibilityLabel={'Like ' + currentCard.displayName}
                testID="host-deck-like-btn"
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
            <Text style={st.helperText}>Renters only see a like if it's mutual</Text>
          </View>

          {isDesktop ? (
            <Text style={st.kbdHint}>← Pass · → Like · ↑ Profile · Z Undo</Text>
          ) : null}
        </>
      ) : null}
    </View>
  );

  const rightRail = isDesktop ? (
    <View style={st.rightRail} testID="host-roommates-right-rail">
      <View style={st.railCard}>
        <Text style={st.railTitle}>Your likes ({likedCards.length})</Text>
        <Text style={st.railSub}>Private until a renter likes your listing too.</Text>
        {likedCards.length === 0 ? (
          <Text style={st.railEmpty}>No private likes yet.</Text>
        ) : (
          <View style={{ gap: 10, marginTop: 10 }}>
            {likedCards.slice(0, 5).map((c) => (
              <Pressable key={c.id} onPress={() => setProfileCard(c)} style={st.railRow}>
                {c.photos[0] ? (
                  <Image source={{ uri: c.photos[0] }} style={st.railAvatar} />
                ) : (
                  <View style={[st.railAvatar, st.railAvatarFallback]}>
                    <Text style={st.railAvatarText}>{c.initials}</Text>
                  </View>
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.railName} numberOfLines={1}>{c.displayName}</Text>
                  <HostRenterGender renterId={c.id} />
                  <Text style={st.railMeta} numberOfLines={1}>{c.neighborhood} · {c.budgetLabel}</Text>
                </View>
              </Pressable>
            ))}
          </View>
        )}
      </View>

      <View style={st.railCard}>
        <Text style={st.railTitle}>Matches ({matchedCards.length})</Text>
        {matchedCards.length === 0 ? (
          <Text style={st.railEmpty}>Mutual likes appear here with an invite sent.</Text>
        ) : (
          <View style={{ gap: 10, marginTop: 10 }}>
            {matchedCards.slice(0, 5).map(({ card, matchId }) => (
              <View key={card.id} style={st.railRow}>
                {card.photos[0] ? (
                  <Image source={{ uri: card.photos[0] }} style={st.railAvatar} />
                ) : (
                  <View style={[st.railAvatar, st.railAvatarFallback]}>
                    <Text style={st.railAvatarText}>{card.initials}</Text>
                  </View>
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.railName} numberOfLines={1}>{card.displayName}</Text>
                  <HostRenterGender renterId={card.id} />
                  <Text style={st.railMeta} numberOfLines={1}>{card.neighborhood}</Text>
                </View>
                <Pressable
                  onPress={() => openMessages(matchId, card.id)}
                  accessibilityRole="button"
                  accessibilityLabel={'Message ' + card.firstName}
                  style={st.railMsgBtn}
                >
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
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[st.pageContent, isDesktop && st.pageContentDesktop]}
      >
        {isDesktop ? (
          <Text style={st.desktopTitle} accessibilityRole="header">Roommates</Text>
        ) : null}

        <View style={isDesktop ? st.desktopSplit : undefined}>
          <View style={isDesktop ? { flex: 1, alignItems: 'center' } : undefined}>
            {deckColumn}
          </View>
          {rightRail}
        </View>
      </ScrollView>

      {/* Listing Picker Modal */}
      <Modal visible={listingPickerOpen} transparent animationType="fade" onRequestClose={() => setListingPickerOpen(false)}>
        <Pressable style={st.modalBackdrop} onPress={() => setListingPickerOpen(false)}>
          <Pressable style={st.modalSheet} onPress={() => undefined}>
            <Text style={st.modalTitle}>Choose listing</Text>
            {listings.length === 0 ? (
              <Text style={st.railEmpty}>No active listings yet.</Text>
            ) : (
              listings.map((l) => {
                const active = l.id === selectedListing?.id;
                return (
                  <Pressable
                    key={l.id}
                    onPress={() => { setSelectedListingId(l.id); setListingPickerOpen(false); }}
                    style={[st.pickerOption, active && st.pickerOptionActive]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={st.pickerTitle}>{l.title}</Text>
                      <Text style={st.pickerMeta}>{l.neighborhood} · {l.rent > 0 ? `$${l.rent.toLocaleString()}/mo` : 'Price not set'}</Text>
                    </View>
                    {active ? <Feather name="check" size={18} color={HOST_D3.deepCoral} /> : null}
                  </Pressable>
                );
              })
            )}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Host-Safe Filter Modal (NO gender/age/occupation/zodiac) */}
      <Modal visible={filterModalOpen} transparent animationType="fade" onRequestClose={() => setFilterModalOpen(false)}>
        <Pressable style={st.modalBackdrop} onPress={() => setFilterModalOpen(false)}>
          <Pressable style={st.modalSheet} onPress={() => undefined}>
            <Text style={st.modalTitle}>Filter renters</Text>
            <Text style={st.filterSectionLabel}>Minimum budget</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
              {[
                { label: 'Any', value: null },
                { label: '$1,200+', value: 1200 },
                { label: '$1,500+', value: 1500 },
                { label: '$2,000+', value: 2000 },
              ].map((opt) => {
                const on = filters.maxBudget === opt.value;
                return (
                  <Pressable
                    key={opt.label}
                    onPress={() => setFilters((f) => ({ ...f, maxBudget: opt.value }))}
                    style={[st.filterChip, on && st.filterChipOn]}
                  >
                    <Text style={[st.filterChipText, on && st.filterChipTextOn]}>{opt.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Pressable
              onPress={() => setFilters((f) => ({ ...f, nonSmokerOnly: !f.nonSmokerOnly }))}
              style={st.toggleRow}
            >
              <Text style={st.toggleLabel}>Non-smoking preference</Text>
              <Feather name={filters.nonSmokerOnly ? 'check-square' : 'square'} size={20} color={HOST_D3.ink} />
            </Pressable>
            <Pressable
              onPress={() => setFilters((f) => ({ ...f, petFriendlyOnly: !f.petFriendlyOnly }))}
              style={st.toggleRow}
            >
              <Text style={st.toggleLabel}>Open to pets</Text>
              <Feather name={filters.petFriendlyOnly ? 'check-square' : 'square'} size={20} color={HOST_D3.ink} />
            </Pressable>
            <Pressable
              onPress={() => setFilters((f) => ({ ...f, verifiedOnly: !f.verifiedOnly }))}
              style={st.toggleRow}
            >
              <Text style={st.toggleLabel}>Verified renters only</Text>
              <Feather name={filters.verifiedOnly ? 'check-square' : 'square'} size={20} color={HOST_D3.ink} />
            </Pressable>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
              <Pressable
                onPress={() => setFilters({ maxBudget: null, nonSmokerOnly: false, petFriendlyOnly: false, verifiedOnly: false, search: '' })}
                style={[st.matchOutlineBtn, { flex: 1, marginTop: 0 }]}
              >
                <Text style={st.matchOutlineBtnText}>Reset</Text>
              </Pressable>
              <Pressable
                onPress={() => setFilterModalOpen(false)}
                style={[st.matchPrimaryBtn, { flex: 1, marginTop: 0 }]}
              >
                <Text style={st.matchPrimaryBtnText}>Apply</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Host-Safe Renter Profile Detail Modal */}
      <Modal visible={!!profileCard} transparent animationType="fade" onRequestClose={() => setProfileCard(null)}>
        <Pressable style={st.modalBackdrop} onPress={() => setProfileCard(null)}>
          <Pressable style={st.modalSheet} onPress={() => undefined} testID="host-renter-profile-modal">
            {profileCard ? (
              <ScrollView style={{ maxHeight: 520 }}>
                <View style={st.modalHeadRow}>
                  <Text style={st.modalTitle}>{profileCard.displayName}</Text>
                  <Pressable onPress={() => setProfileCard(null)} style={st.modalCloseBtn} accessibilityLabel="Close profile">
                    <Feather name="x" size={18} color={HOST_D3.ink} />
                  </Pressable>
                </View>
                <HostRenterGender renterId={profileCard.id} />
                <Text style={st.pickerMeta}>
                  {profileCard.neighborhood} · {profileCard.budgetLabel} · Move-in {profileCard.moveInLabel}
                </Text>
                {profileCard.bio ? <Text style={[st.cardBio, { marginTop: 12 }]}>{profileCard.bio}</Text> : null}
                {profileCard.lifestyleTags.length > 0 ? (
                  <View style={[st.tagsWrap, { marginTop: 12 }]}>
                    {profileCard.lifestyleTags.map((t) => (
                      <View key={t} style={st.lifeTag}>
                        <Text style={st.lifeTagText}>{t}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
                {currentCard?.id === profileCard.id ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 18 }}>
                    <Pressable onPress={() => handlePass(profileCard)} style={[st.matchOutlineBtn, { flex: 1, marginTop: 0 }]}>
                      <Text style={st.matchOutlineBtnText}>Pass</Text>
                    </Pressable>
                    <Pressable onPress={() => void handleLike(profileCard)} style={[st.matchPrimaryBtn, { flex: 1, marginTop: 0 }]}>
                      <Text style={st.matchPrimaryBtnText}>Like</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => void toggleShortlist(profileCard)}
                      testID="host-profile-shortlist-btn"
                      style={[st.matchOutlineBtn, { flex: 1, marginTop: 0 }]}
                    >
                      <Text style={st.matchOutlineBtnText}>{shortlisted.has(profileCard.id) ? 'Shortlisted' : 'Shortlist'}</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        if (!selectedListing?.id) { setDeckNotice('Pick one of your listings first to invite this renter.'); return; }
                        void sendInvite(profileCard.id, selectedListing.id)
                          .then(() => setDeckNotice('Invite to apply sent to ' + profileCard.displayName + '.'))
                          .catch(() => setDeckNotice('Could not send invite to apply.'));
                      }}
                      testID="host-profile-invite-btn"
                      style={[st.matchOutlineBtn, { flex: 1, marginTop: 0 }]}
                    >
                      <Text style={st.matchOutlineBtnText}>Invite to apply</Text>
                    </Pressable>
                  </View>
                ) : null}
              </ScrollView>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    
      <SuperMessageComposerModal
        visible={Boolean(superTarget)}
        onClose={() => setSuperTarget(null)}
        recipientUserId={superTarget?.id ?? null}
        recipientName={superTarget?.displayName ?? ''}
        recipientAvatar={superTarget?.photos?.[0] ?? null}
        isHostSender
        hostListings={listings.map((l) => ({ id: l.id, title: l.title, rent: l.rent, neighborhood: l.neighborhood, photo: l.photo }))}
        initialListingId={selectedListingId}
        chargingEnabled={monFlags.superMessageChargingEnabled}
        onSent={(res) => {
          if (!superTarget) return;
          if (res.delivered) {
            setSentSuperIds((prev) => { const n = new Set(prev); n.add(superTarget.id); return n; });
            setDeckNotice(SUPER_MESSAGE_COPY.sentToast(res.dailyRemaining ?? 0, res.dailyLimit ?? 5));
            handlePass(superTarget);
          } else {
            setDeckNotice(SUPER_MESSAGE_COPY.undeliveredReturned);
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
  parityTools: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 10 },
  searchBox: { flexGrow: 1, flexBasis: 160, minHeight: 40, borderRadius: 12, borderWidth: 1, borderColor: HOST_D3.border, backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10 },
  searchInput: { flex: 1, minHeight: 40, fontSize: 14, color: HOST_D3.ink },
  parityChip: { minHeight: 40, borderRadius: 20, borderWidth: 1, borderColor: HOST_D3.border, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  parityChipOn: { backgroundColor: HOST_D3.ink, borderColor: HOST_D3.ink },
  parityChipText: { fontSize: 13, fontWeight: '700', color: HOST_D3.ink },
  parityChipTextOn: { color: '#FFFFFF' },
  deckNotice: { fontSize: 13, color: HOST_D3.secondary, marginBottom: 8 },

  page: { flex: 1, backgroundColor: HOST_D3.canvas },
  pageContent: { padding: 14, paddingBottom: 96 },
  pageContentDesktop: { padding: 0, paddingBottom: 40 },
  loadingWrap: { flex: 1, backgroundColor: HOST_D3.canvas, alignItems: 'center', justifyContent: 'center', minHeight: 320 },
  desktopTitle: { ...DISPLAY_FONT, fontSize: 28, fontWeight: '800', color: HOST_D3.ink, marginBottom: 16 },
  desktopSplit: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  deckCol: { width: '100%' },
  deckColDesktop: { maxWidth: 480, width: '100%' },
  selectorRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  listingPill: {
    flex: 1,
    minHeight: 48,
    backgroundColor: HOST_D3.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: HOST_D3.border,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  listingPillThumb: { width: 32, height: 32, borderRadius: 8 },
  listingPillOverline: { fontSize: 12, fontWeight: '600', color: HOST_D3.secondary },
  listingPillTitle: { fontSize: 14, fontWeight: '700', color: HOST_D3.ink },
  filterBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: HOST_D3.card,
    borderWidth: 1,
    borderColor: HOST_D3.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBtnActive: { backgroundColor: HOST_D3.tint, borderColor: HOST_D3.coral },
  filterCountDot: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: HOST_D3.coral,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  filterCountText: { fontSize: 12, fontWeight: '700', color: HOST_D3.inkOnCoral },
  r1Card: {
    backgroundColor: HOST_D3.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: HOST_D3.border,
    overflow: 'hidden',
    ...CARD_SHADOW,
  },
  photoWrap: { width: '100%', height: 320, backgroundColor: HOST_D3.canvas, position: 'relative' },
  cardPhoto: { width: '100%', height: '100%' },
  cardPhotoFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: HOST_D3.tint },
  cardPhotoInitialsCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: HOST_D3.card,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: HOST_D3.coral,
  },
  cardPhotoInitials: { ...DISPLAY_FONT, fontSize: 32, fontWeight: '800', color: HOST_D3.ink },
  photoTopBar: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  photoTagsLeft: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  tagPillWhite: {
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  tagPillWhiteText: { fontSize: 12, fontWeight: '700', color: HOST_D3.ink },
  matchPillCoral: {
    backgroundColor: HOST_D3.coral,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  matchPillCoralText: { fontSize: 14, fontWeight: '800', color: HOST_D3.inkOnCoral },
  carouselArrow: {
    position: 'absolute',
    top: '50%',
    marginTop: -22,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoCounter: {
    position: 'absolute',
    bottom: 10,
    right: 12,
    backgroundColor: 'rgba(17,17,17,0.78)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  photoCounterText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  cardBody: { padding: 16, gap: 8 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  cardName: { ...DISPLAY_FONT, fontSize: 22, fontWeight: '800', color: HOST_D3.ink, flexShrink: 1 },
  cardBudget: { fontSize: 15, fontWeight: '700', color: HOST_D3.ink },
  cardMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaText: { ...BODY_FONT, fontSize: 14, color: HOST_D3.secondary },
  cardBio: { ...BODY_FONT, fontSize: 15, lineHeight: 21, color: HOST_D3.ink },
  tagsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  lifeTag: {
    backgroundColor: HOST_D3.canvas,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: HOST_D3.border,
  },
  lifeTagText: { fontSize: 14, fontWeight: '500', color: HOST_D3.ink },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 28,
    marginTop: 16,
  },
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
  profileCircle: {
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
  helperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
  },
  helperText: { ...BODY_FONT, fontSize: 14, color: HOST_D3.secondary },
  kbdHint: { fontSize: 14, color: HOST_D3.secondary, textAlign: 'center', marginTop: 8 },
  undoToast: {
    marginTop: 12,
    backgroundColor: HOST_D3.ink,
    borderRadius: 14,
    overflow: 'hidden',
  },
  undoToastTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  undoToastText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  undoActionBtn: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: HOST_D3.coral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  undoActionText: { fontSize: 14, fontWeight: '800', color: HOST_D3.inkOnCoral },
  undoBarTrack: { height: 4, backgroundColor: 'rgba(255,255,255,0.2)' },
  undoBarFill: { height: '100%', backgroundColor: HOST_D3.coral },
  emptyDeckCard: {
    backgroundColor: HOST_D3.card,
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: HOST_D3.border,
    ...CARD_SHADOW,
  },
  emptyIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: HOST_D3.tint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyDeckTitle: { ...DISPLAY_FONT, fontSize: 19, fontWeight: '800', color: HOST_D3.ink, textAlign: 'center' },
  emptyDeckSub: { fontSize: 14, lineHeight: 20, color: HOST_D3.secondary, textAlign: 'center' },
  resetBtn: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 999,
    backgroundColor: HOST_D3.coral,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  resetBtnText: { fontSize: 14, fontWeight: '700', color: HOST_D3.inkOnCoral },
  // Mutual match screen
  matchScreenContent: {
    flexGrow: 1,
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  matchCard: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: HOST_D3.card,
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
    borderColor: HOST_D3.border,
    alignItems: 'center',
    ...CARD_SHADOW,
  },
  matchPhotosRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    marginBottom: 20,
  },
  matchPhotoCol: { alignItems: 'center', gap: 6, width: 120 },
  matchThumb: { width: 104, height: 104, borderRadius: 16, backgroundColor: HOST_D3.canvas },
  matchThumbFallback: { backgroundColor: HOST_D3.tint, alignItems: 'center', justifyContent: 'center' },
  matchThumbInitials: { ...DISPLAY_FONT, fontSize: 28, fontWeight: '800', color: HOST_D3.ink },
  matchPhotoLabel: { fontSize: 14, fontWeight: '700', color: HOST_D3.ink },
  matchHeartBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: HOST_D3.coral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  matchHeadline: { ...DISPLAY_FONT, fontSize: 28, fontWeight: '800', color: HOST_D3.ink, textAlign: 'center' },
  matchSubline: { fontSize: 16, fontWeight: '700', color: HOST_D3.deepCoral, textAlign: 'center', marginTop: 6 },
  matchExplainer: { fontSize: 15, lineHeight: 22, color: HOST_D3.secondary, textAlign: 'center', marginTop: 8, marginBottom: 20 },
  matchPrimaryBtn: {
    width: '100%',
    minHeight: 48,
    borderRadius: 999,
    backgroundColor: HOST_D3.coral,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  matchPrimaryBtnText: { fontSize: 15, fontWeight: '800', color: HOST_D3.inkOnCoral },
  matchOutlineBtn: {
    width: '100%',
    minHeight: 48,
    borderRadius: 999,
    backgroundColor: HOST_D3.card,
    borderWidth: 1,
    borderColor: HOST_D3.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  matchOutlineBtnText: { fontSize: 15, fontWeight: '700', color: HOST_D3.ink },
  // Desktop right rail
  rightRail: { width: 310, gap: 14 },
  railCard: {
    backgroundColor: HOST_D3.card,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: HOST_D3.border,
    ...CARD_SHADOW,
  },
  railTitle: { ...DISPLAY_FONT, fontSize: 17, fontWeight: '800', color: HOST_D3.ink },
  railSub: { fontSize: 14, color: HOST_D3.secondary, marginTop: 4 },
  railEmpty: { fontSize: 14, color: HOST_D3.secondary, marginTop: 10 },
  railRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  railAvatar: { width: 40, height: 40, borderRadius: 20 },
  railAvatarFallback: { backgroundColor: HOST_D3.tint, alignItems: 'center', justifyContent: 'center' },
  railAvatarText: { fontSize: 14, fontWeight: '800', color: HOST_D3.ink },
  railName: { fontSize: 14, fontWeight: '700', color: HOST_D3.ink },
  railMeta: { fontSize: 14, color: HOST_D3.secondary },
  railMsgBtn: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: HOST_D3.coral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  railMsgBtnText: { fontSize: 14, fontWeight: '700', color: HOST_D3.inkOnCoral },
  // Modals
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  modalSheet: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: HOST_D3.card,
    borderRadius: 18,
    padding: 20,
    borderWidth: 1,
    borderColor: HOST_D3.border,
  },
  modalHeadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  modalCloseBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: HOST_D3.canvas },
  modalTitle: { ...DISPLAY_FONT, fontSize: 19, fontWeight: '800', color: HOST_D3.ink, marginBottom: 8 },
  pickerOption: {
    minHeight: 52,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  pickerOptionActive: { backgroundColor: HOST_D3.tint, borderColor: HOST_D3.coral },
  pickerTitle: { fontSize: 15, fontWeight: '700', color: HOST_D3.ink },
  pickerMeta: { fontSize: 14, color: HOST_D3.secondary },
  filterSectionLabel: { fontSize: 14, fontWeight: '700', color: HOST_D3.ink, marginBottom: 8 },
  filterChip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: HOST_D3.border,
    backgroundColor: HOST_D3.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipOn: { backgroundColor: HOST_D3.coral, borderColor: HOST_D3.coral },
  filterChipText: { fontSize: 14, fontWeight: '600', color: HOST_D3.ink },
  filterChipTextOn: { color: HOST_D3.inkOnCoral, fontWeight: '800' },
  toggleRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: HOST_D3.hairline,
  },
  toggleLabel: { fontSize: 15, fontWeight: '600', color: HOST_D3.ink },
});
