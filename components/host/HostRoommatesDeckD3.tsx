import { DeckFit, DeckScrollView } from '../deck/DeckFit';
import { DeckToast, DeckToastMessage } from '../deck/DeckToast';
import { HostDeckControls, DeckPageHeader, DeckKeyboardHint } from '../deck/DeckHeader';
import { RoommateCard, SharedFitStrip, DeckHelperLine } from '../deck/UnifiedCards';
import { useDeckProfileMenu, DeckChooseListing, listingRoomCount, pluralRooms } from '../deck/DeckMenus';
import { deckPanelStyles } from '../deck/DeckPanels';
import { DECK_PROFILE_BUTTON_SIZE } from '../deck/SharedDeckCard';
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
  AccessibilityInfo,
} from 'react-native';
import { PrivateRNImage as Image } from '../PrivateImage';
import { Feather } from '@expo/vector-icons';
import { DeckActionRow, DeckBookmark, DeckCardShell, DeckPhotoArrow, DeckProfileHeader, DeckViewFullProfile, DeckViewerDetailsView, type DeckSuperState } from '../deck/SharedDeckCard';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { acceptsAgentOffers } from '../../utils/agentOffers';
import { getMyListings } from '../../services/listingService';
import { getReceivedInterestCards, recordSwipeAction, undoLastAction } from '../../services/discoverService';
import { sendInvite } from '../../services/inviteToApplyService';
import { getHostRecommendations } from '../../services/piMatchingService';
import { reorderWithPiFirst } from '../../utils/piReorder';
import { fetchLiveProfileBoostUserIds } from '../../services/profileBoostService';
import { placeBoostedFairly } from '../../utils/boostRotation';
import { getShortlistedRenterIds, addToShortlist, removeFromShortlist } from '../../services/agentMatchmakerService';
import { useVerificationStatuses } from '../../hooks/useVerificationStatuses';
import { HOST_PI_RANKING_ENABLED } from '../../constants/noLicenseFlags';
import { SuperMessageComposerModal } from '../superMessage/SuperMessageComposerModal';
import { listMySentSuperMessages, type SentSuperMessageItem } from '../../services/superMessageService';
import {
  getSuperOfferState,
  type SuperOfferState,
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

const ALL_LISTINGS = '__all_my_listings__';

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
  openRooms?: number;
  genderListing?: Record<string, any>;
}

interface DeckUndo {
  card: HostSafeRenterCard;
  action: 'like' | 'pass';
  userId: string;
  saved?: Promise<{ ok: boolean; data?: any }>;
  settled?: Promise<void>;
  mutual?: boolean;
}

type HostSuperState = SuperOfferState | 'sent';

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

export function HostRoommatesDeckD3({ useWebRoutes = false, initialListingId }: { useWebRoutes?: boolean; initialListingId?: string }) {
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isDesktop = Platform.OS === 'web' && width >= 1024;

  const [loading, setLoading] = useState(true);
  const [listings, setListings] = useState<HostListingOption[]>([]);
  const [selectedListingId, setSelectedListingId] = useState<string | null>(null);
  const [listingPickerOpen, setListingPickerOpen] = useState(false);
  const [likeChoice, setLikeChoice] = useState<{ card: HostSafeRenterCard; options: HostListingOption[] } | null>(null);
  const [listingAudience, setListingAudience] = useState<Record<string, Set<string>>>({});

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
  const [savedShortlistCards, setSavedShortlistCards] = useState<HostSafeRenterCard[]>([]);
  const [shortlistOpen, setShortlistOpen] = useState(false);
  const [shortlistToast, setShortlistToast] = useState(0);
  const [shortlistToastVisible, setShortlistToastVisible] = useState(false);
  const shortlistBusyRef = useRef<Set<string>>(new Set());
  const [sentSuperMatches, setSentSuperMatches] = useState<Record<string, string | null>>({});
  const [pendingSuperView, setPendingSuperView] = useState<{ card: HostSafeRenterCard; note: string; listingId: string | null } | null>(null);
  const sentSuperDetailsRef = useRef<Record<string, { note: string; listingId: string | null }>>({});
  const [superNotice, setSuperNotice] = useState<{ id: string; text: string } | null>(null);
  const [messagePrefs, setMessagePrefs] = useState<HostDeckMessagePrefs>(() => emptyHostDeckMessagePrefs(false));
  useEffect(() => {
    if (!user?.id) return;
    listMySentSuperMessages().then((rows) => {
      const s = new Set<string>();
      const matches: Record<string, string | null> = {};
      for (const r of rows as SentSuperMessageItem[]) {
        if (r.recipientUserId && (r.status === 'delivered' || r.status === 'ignored' || r.status === 'replied')) {
          s.add(r.recipientUserId);
          if (!(r.recipientUserId in matches)) {
            matches[r.recipientUserId] = r.matchId;
            sentSuperDetailsRef.current[r.recipientUserId] = { note: r.note || '', listingId: r.listingId };
          }
        }
      }
      setSentSuperIds(s);
      setSentSuperMatches(matches);
    }).catch(() => undefined);
  }, [user?.id]);
  const allCardIdsKey = Array.from(new Set([...allCards, ...savedShortlistCards].map((x) => x.id))).join(',');
  useEffect(() => {
    let cancelled = false;
    if (!allCardIdsKey) {
      setMessagePrefs(emptyHostDeckMessagePrefs(false));
      return;
    }
    setMessagePrefs(emptyHostDeckMessagePrefs(false));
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

  // One-step undo for the last Pass or private Like in this session.
  const [lastAction, setLastAction] = useState<DeckUndo | null>(null);
  const lastActionRef = useRef<DeckUndo | null>(null);
  const [undoBusy, setUndoBusy] = useState(false);
  const undoBusyRef = useRef(false);
  const swipeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const [reducedMotion, setReducedMotion] = useState(false);
  const [restoredId, setRestoredId] = useState<string | null>(null);
  const restoreRef = useRef<{ id: string; direction: number } | null>(null);
  const restoreOpacity = useRef(new Animated.Value(1)).current;
  const [webAnnouncement, setWebAnnouncement] = useState('');

  const rememberAction = useCallback((action: DeckUndo | null) => {
    lastActionRef.current = action;
    setLastAction(action);
  }, []);

  const idleQueueRef = useRef(true);
  const enqueueSwipe = <T,>(fn: () => Promise<T>): Promise<T> => {
    let result: Promise<T>;
    if (idleQueueRef.current) {
      try { result = Promise.resolve(fn()); }
      catch (e) { result = Promise.reject(e); }
    } else {
      result = swipeQueueRef.current.then(fn, fn);
    }
    idleQueueRef.current = false;
    const tail = result.then(() => undefined, () => undefined);
    swipeQueueRef.current = tail;
    void tail.then(() => {
      if (swipeQueueRef.current === tail) idleQueueRef.current = true;
    });
    return result;
  };

  // Pan gesture for horizontal swipe
  const panX = useRef(new Animated.Value(0)).current;

  const selectedListing = useMemo(
    () => listings.find((l) => l.id === selectedListingId) || listings[0] || null,
    [listings, selectedListingId]
  );

  const allListings = selectedListingId === ALL_LISTINGS;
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
            openRooms: listingRoomCount(l),
            genderListing: {
              id: String(l.id),
              room_type: l.room_type ?? null,
              listing_type: l.listing_type ?? null,
              host_lives_in: l.host_lives_in === true,
              not_publicly_assisted_attested_at: l.not_publicly_assisted_attested_at ?? null,
            },
            sharedHomeGenderPref: isEligibleSharedHomeListing(l) && l.preferred_tenant_gender && l.preferred_tenant_gender !== 'any' ? String(l.preferred_tenant_gender) : null,
          };
        });
      setListings(listingOpts);
      const activeListing = listingOpts[0] || null;
      const requestedListing = initialListingId ? listingOpts.find((l) => l.id === String(initialListingId)) : undefined;
      if (activeListing) setSelectedListingId((cur) => cur || requestedListing?.id || (listingOpts.length > 1 ? ALL_LISTINGS : activeListing.id));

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

  useEffect(() => {
    if (!shortlistToastVisible) return;
    const timer = setTimeout(() => setShortlistToastVisible(false), 3000);
    return () => clearTimeout(timer);
  }, [shortlistToast, shortlistToastVisible]);

  const shortlistedKey = Array.from(shortlisted).sort().join(',');
  useEffect(() => {
    let cancelled = false;
    const missing = shortlistedKey
      ? shortlistedKey.split(',').filter((id) => !allCards.some((c) => c.id === id))
      : [];
    if (!user?.id || missing.length === 0 || loading) {
      setSavedShortlistCards([]);
      return;
    }
    void (async () => {
      const { data, error } = await supabase
        .from('users')
        .select(HOST_DECK_SELECT)
        .eq('role', 'renter')
        .in('id', missing);
      if (cancelled) return;
      if (error || !data) {
        setSavedShortlistCards([]);
        return;
      }
      setSavedShortlistCards(
        (data as any[])
          .filter((u) => !u.account_restricted && acceptsAgentOffers(u.accept_agent_offers))
          .map((u) => {
            const base = buildHostSafeRenterCard(u);
            return { ...base, matchScore: computeHostSafeMatchScore(base, selectedListing) };
          })
      );
    })();
    return () => { cancelled = true; };
  }, [allCards, loading, shortlistedKey, user?.id, selectedListing]);

  // Private bookmark only: does not like, pass, notify the renter, or change the current card.
  const toggleShortlist = async (card: HostSafeRenterCard) => {
    if (!user?.id || shortlistBusyRef.current.has(card.id)) return;
    shortlistBusyRef.current.add(card.id);
    const on = shortlisted.has(card.id);
    const apply = (saved: boolean) => setShortlisted((prev) => {
      const next = new Set(prev);
      if (saved) next.add(card.id); else next.delete(card.id);
      return next;
    });
    apply(!on);
    if (on) setShortlistToastVisible(false);
    try {
      if (on) {
        await removeFromShortlist(user.id, card.id);
      } else {
        const result = await addToShortlist(user.id, card.id, selectedListing?.id);
        if (result && result.success === false) throw new Error(result.error || 'Could not update shortlist');
        setShortlistToast((n) => n + 1);
        setShortlistToastVisible(true);
        if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility?.('Saved to Shortlist');
      }
      setDeckNotice((notice) => (notice === 'Could not update shortlist' ? null : notice));
    } catch {
      apply(on);
      setDeckNotice('Could not update shortlist');
    } finally {
      shortlistBusyRef.current.delete(card.id);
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
    if (allListings && allCards.length > 0 && listings.length > 0 &&
        listings.every((l) => !!l.sharedHomeGenderPref && l.sharedHomeGenderPref !== 'any')) {
      const ids = Array.from(new Set([...allCards, ...savedShortlistCards].map((c) => c.id)));
      void Promise.all(listings.map((l) => filterHostDeckCandidateIds(l.id, ids))).then((sets) => {
        if (!cancelled) setHostDeckAllowedIds(new Set(sets.flatMap((x) => Array.from(x))));
      });
      return () => { cancelled = true; };
    }
    if (allListings || !isSharedHomeWithPref || allCards.length === 0) {
      setHostDeckAllowedIds(null);
      return;
    }
    filterHostDeckCandidateIds(selectedListing.id, Array.from(new Set([...allCards, ...savedShortlistCards].map((c) => c.id)))).then((allowed) => {
      if (!cancelled) setHostDeckAllowedIds(allowed);
    });
    return () => { cancelled = true; };
  }, [allListings, listings, selectedListing?.id, selectedListing?.listingType, selectedListing?.liveInAttested, selectedListing?.hostLivesIn, selectedListing?.liveInPrefSuspended, selectedListing?.sharedHomeGenderPref, allCards, savedShortlistCards]);
  // CTO-66: live renter profile boosts (server-filtered: is_active AND expires_at > now()).
  const [liveBoostIds, setLiveBoostIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    let alive = true;
    fetchLiveProfileBoostUserIds().then((ids) => { if (alive) setLiveBoostIds(ids); }).catch(() => {});
    return () => { alive = false; };
  }, [allCards]);

  // In All my listings, retain each listing's existing audience rules.
  useEffect(() => {
    let cancelled = false;
    if (!allListings) { setListingAudience({}); return; }
    const ids = Array.from(new Set([...allCards, ...savedShortlistCards].map((c) => c.id)));
    const restricted = listings.filter((l) => !!l.sharedHomeGenderPref && l.sharedHomeGenderPref !== 'any');
    void Promise.all(restricted.map(async (l) => [l.id, await filterHostDeckCandidateIds(l.id, ids)] as const))
      .then((rows) => { if (!cancelled) setListingAudience(Object.fromEntries(rows)); });
    return () => { cancelled = true; };
  }, [allListings, listings, allCards, savedShortlistCards]);

  const fitsFor = useCallback((c: HostSafeRenterCard): HostListingOption[] => {
    const budgetFits = (l: HostListingOption) => l.rent > 0 && c.budgetMax !== null && c.budgetMax >= l.rent;
    if (!allListings) return selectedListing && budgetFits(selectedListing) ? [selectedListing] : [];
    return listings
      .filter((l) => (!l.sharedHomeGenderPref || l.sharedHomeGenderPref === 'any' || listingAudience[l.id]?.has(c.id)) && budgetFits(l))
      .map((l, i) => ({ l, i, score: computeHostSafeMatchScore(c, l) }))
      .sort((a, b) => b.score - a.score || a.i - b.i)
      .map((x) => x.l);
  }, [allListings, selectedListing, listings, listingAudience]);

  const listingFor = useCallback((c: HostSafeRenterCard): HostListingOption | null => {
    if (!allListings) return selectedListing;
    if (fitsFor(c)[0]) return fitsFor(c)[0];
    return listings.find((l) => !l.sharedHomeGenderPref || l.sharedHomeGenderPref === 'any' || listingAudience[l.id]?.has(c.id)) || selectedListing;
  }, [allListings, selectedListing, fitsFor, listings, listingAudience]);

  // Gender depends on the selected listing, or on the card's top fit in All my listings.
  const genderListingFor = (c: HostSafeRenterCard) =>
    (allListings ? fitsFor(c)[0]?.genderListing : selectedListing?.genderListing) ?? null;

  const fitLabelFor = (c: HostSafeRenterCard): string | null => {
    const f = fitsFor(c);
    if (!f.length) return null;
    if (f.length === 1) return 'Fits: ' + f[0].title + ' · ' + pluralRooms(f[0].openRooms || 1);
    const areas = Array.from(new Set(f.map((l) => l.neighborhood)));
    const joined = areas.length <= 2 ? areas.join(' & ') : areas.slice(0, 2).join(', ') + ' & more';
    return 'Fits ' + f.length + ' listings' + (joined ? ' · ' + joined : '');
  };

  const visibleDeck = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    let list = allCards
      .filter((c) => !dismissedIds.has(c.id))
      .filter((c) => !hostDeckAllowedIds || hostDeckAllowedIds.has(c.id))
      .filter((c) => {
        if (filters.maxBudget && c.budgetMax && c.budgetMax < filters.maxBudget * 0.7) return false;
        if (filters.nonSmokerOnly && c.smoking && /yes|smoker|regular/i.test(c.smoking) && !/non|no/i.test(c.smoking)) return false;
        if (filters.petFriendlyOnly && c.pets && /no pets/i.test(c.pets)) return false;
        if (filters.verifiedOnly && verificationStatuses[c.id]?.id !== true) return false;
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
    if (restoredId) {
      const restoredIndex = list.findIndex((c) => c.id === restoredId);
      if (restoredIndex > 0) return [list[restoredIndex], ...list.slice(0, restoredIndex), ...list.slice(restoredIndex + 1)];
    }
    return list;
  }, [allCards, dismissedIds, hostDeckAllowedIds, filters, selectedListing, verificationStatuses, piActive, piOrder, liveBoostIds, user?.id, restoredId]);

  const currentCard = visibleDeck[0] || null;

  const reduceMotionRef = useRef(false);
  useEffect(() => {
    setPhotoIdx(0);
    const restore = restoreRef.current;
    restoreRef.current = null;
    panX.stopAnimation();
    restoreOpacity.stopAnimation();
    if (restore && restore.id === currentCard?.id) {
      if (reduceMotionRef.current) {
        panX.setValue(0);
        restoreOpacity.setValue(0);
        Animated.timing(restoreOpacity, { toValue: 1, duration: 200, useNativeDriver: false }).start();
      } else {
        restoreOpacity.setValue(1);
        panX.setValue(restore.direction * Math.min(width, 480));
        Animated.timing(panX, { toValue: 0, duration: 200, useNativeDriver: false }).start();
      }
    } else {
      panX.setValue(0);
      restoreOpacity.setValue(1);
    }
  }, [currentCard?.id, panX, restoreOpacity]);

  useEffect(() => {
    let alive = true;
    const update = (value: boolean) => {
      if (!alive) return;
      reduceMotionRef.current = value;
      setReducedMotion(value);
    };
    if (Platform.OS === 'web') {
      if (typeof window === 'undefined' || !window.matchMedia) return;
      const media = window.matchMedia('(prefers-reduced-motion: reduce)');
      update(media.matches);
      const onChange = () => update(media.matches);
      if (media.addEventListener) media.addEventListener('change', onChange);
      else media.addListener(onChange);
      return () => {
        alive = false;
        if (media.removeEventListener) media.removeEventListener('change', onChange);
        else media.removeListener(onChange);
      };
    }
    AccessibilityInfo.isReduceMotionEnabled?.().then(update).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', update);
    return () => {
      alive = false;
      sub?.remove?.();
    };
  }, []);

  useEffect(() => {
    rememberAction(null);
    setRestoredId(null);
  }, [user?.id, rememberAction]);

  const handlePass = useCallback((card: HostSafeRenterCard | null, canUndo = true) => {
    if (!card || !user?.id || undoBusyRef.current) return;
    const listing = listingFor(card);
    const userId = user.id;
    setProfileCard(null);
    setRestoredId(null);
    setDismissedIds((prev) => new Set(prev).add(card.id));
    const entry: DeckUndo = { card, action: 'pass', userId };
    entry.saved = enqueueSwipe(() =>
      recordSwipeAction(userId, card.id, 'pass', card.matchScore ?? undefined, listing?.id ?? null)
    ).then((data) => ({ ok: true, data }), () => ({ ok: false }));
    rememberAction(canUndo ? entry : null);
  }, [user?.id, listingFor, rememberAction]);

  const handleLike = useCallback(async (card: HostSafeRenterCard | null, chosenListingId?: string) => {
    if (!card || !user?.id || undoBusyRef.current) return;
    const fitting = allListings ? fitsFor(card) : [];
    const chosen = chosenListingId ? fitting.find((l) => l.id === chosenListingId) : undefined;
    if (allListings && fitting.length > 1 && !chosen) {
      setLikeChoice({ card, options: fitting });
      return;
    }
    const listing = chosen || listingFor(card);
    setLikeChoice(null);
    const userId = user.id;
    setProfileCard(null);
    setRestoredId(null);
    setDismissedIds((prev) => new Set(prev).add(card.id));

    const isMutual = isRenterMutualLike(card.id, incomingLikeSenderIds, existingMatchedUserIds);
    const entry: DeckUndo = { card, action: 'like', userId };
    entry.saved = enqueueSwipe(() =>
      recordSwipeAction(userId, card.id, 'like', card.matchScore ?? undefined, listing?.id ?? null)
    ).then((data) => ({ ok: true, data }), () => ({ ok: false }));
    const findMatch = async () => {
      const { data: m } = await supabase
        .from('matches')
        .select('id')
        .or(`and(user_id_1.eq.${userId},user_id_2.eq.${card.id}),and(user_id_1.eq.${card.id},user_id_2.eq.${userId})`)
        .maybeSingle();
      return (m as any)?.id ? String((m as any).id) : null;
    };

    if (isMutual) {
      // Mutual matches send an invite and cannot be undone.
      rememberAction(null);
      let matchId: string | null = null;
      try {
        await entry.saved;
        matchId = await findMatch();
        if (listing?.id) {
          await sendInvite(card.id, listing.id).catch(() => undefined);
        }
      } catch { /* still show match celebration if mutual */ }

      setMatchedCards((prev) =>
        prev.some((x) => x.card.id === card.id) ? prev : [{ card, matchId }, ...prev]
      );
      setMutualMatch({ card, listing, matchId });
      return;
    }

    // Private Like: saved immediately. The renter is not notified and no invite is sent.
    setLikedCards((prev) => (prev.some((x) => x.id === card.id) ? prev : [card, ...prev]));
    rememberAction(entry);
    entry.settled = (async () => {
      const saved = await entry.saved;
      if (!saved?.ok) return;
      try {
        // The renter may have liked the host's listing while the host was browsing.
        const matchId = await findMatch();
        if (matchId) {
          entry.mutual = true;
          if (lastActionRef.current === entry) rememberAction(null);
          if (listing?.id) {
            sendInvite(card.id, listing.id).catch(() => undefined);
          }
          setLikedCards((prev) => prev.filter((x) => x.id !== card.id));
          setMatchedCards((prev) =>
            prev.some((x) => x.card.id === card.id) ? prev : [{ card, matchId }, ...prev]
          );
          setMutualMatch({ card, listing, matchId });
        }
      } catch { /* keep optimistic state on transient error */ }
    })();
  }, [user?.id, incomingLikeSenderIds, existingMatchedUserIds, allListings, fitsFor, listingFor, rememberAction]);

  const handleUndo = useCallback(async () => {
    const cur = lastActionRef.current;
    if (!cur || undoBusyRef.current || cur.userId !== user?.id) return;
    undoBusyRef.current = true;
    setUndoBusy(true);
    try {
      const saved = await cur.saved;
      await cur.settled;
      if (cur.mutual) {
        rememberAction(null);
        return;
      }
      if (saved?.ok) {
        await enqueueSwipe(async () => {
          // undo_last_swipe removes the caller's newest swipe. Make sure it is the one shown here.
          const { data: latest, error } = await supabase
            .from('interest_cards')
            .select('id, recipient_id, action')
            .eq('sender_id', cur.userId)
            .order('created_at', { ascending: false, nullsFirst: false })
            .limit(1);
          if (error) throw new Error(error.message || 'Could not check the last swipe.');
          const row = Array.isArray(latest) ? latest[0] : null;
          if (!row || String(row.recipient_id) !== cur.card.id || row.action !== cur.action ||
              (saved.data?.id && String(row.id) !== String(saved.data.id))) {
            throw new Error('The last swipe has changed.');
          }
          const undone = await undoLastAction(cur.userId);
          if (String(undone.recipient_id) !== cur.card.id) {
            throw new Error('The last swipe has changed.');
          }
        });
      }
      rememberAction(null);
      setDeckNotice((notice) => (notice?.startsWith('Could not undo') ? null : notice));
      setProfileCard(null);
      restoreRef.current = { id: cur.card.id, direction: cur.action === 'pass' ? -1 : 1 };
      setRestoredId(cur.card.id);
      if (cur.action === 'like') {
        setLikedCards((prev) => prev.filter((x) => x.id !== cur.card.id));
      }
      setDismissedIds((prev) => {
        const next = new Set(prev);
        next.delete(cur.card.id);
        return next;
      });
      const announcement = 'Restored ' + cur.card.firstName;
      if (Platform.OS === 'web') setWebAnnouncement(announcement);
      else AccessibilityInfo.announceForAccessibility?.(announcement);
    } catch (e: any) {
      const message = typeof e?.message === 'string' && e.message ? e.message : 'Please try again.';
      setDeckNotice('Could not undo. ' + message);
      if (/already matched/i.test(message)) rememberAction(null);
    } finally {
      undoBusyRef.current = false;
      setUndoBusy(false);
    }
  }, [user?.id, rememberAction]);

  const superStateFor = (card: HostSafeRenterCard | null): DeckSuperState => {
    if (!card || !monFlags.superMessageEnabled) return 'hidden';
    const state = getSuperOfferState(messagePrefs, card.id, incomingLikeSenderIds.has(card.id));
    if (state === 'hidden' || state === 'opted_out') return 'hidden';
    if (sentSuperIds.has(card.id)) return 'sent';
    return state;
  };

  const handleSuper = async (card: HostSafeRenterCard | null) => {
    if (!card || !user?.id || undoBusyRef.current) return;
    const state = superStateFor(card);
    if (state === 'hidden') return;
    if (state === 'unavailable') {
      const text = 'Super is available when a renter likes your listing or is open to host messages.';
      setSuperNotice({ id: card.id, text });
      if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility?.(text);
      return;
    }
    if (state === 'sent') {
      let matchId = matchedCards.find((m) => m.card.id === card.id)?.matchId || sentSuperMatches[card.id] || null;
      let fresh: SentSuperMessageItem | undefined;
      try {
        const rows = await listMySentSuperMessages();
        fresh = rows.find((r) => r.recipientUserId === card.id && (r.status === 'delivered' || r.status === 'ignored' || r.status === 'replied'));
        if (fresh?.matchId) matchId = fresh.matchId;
      } catch { /* use the previously loaded sent message */ }
      setProfileCard(null);
      setShortlistOpen(false);
      if (matchId || (useWebRoutes && existingMatchedUserIds.has(card.id))) {
        openMessagesForSuper(card.id, matchId);
      } else {
        const previous = sentSuperDetailsRef.current[card.id];
        setPendingSuperView({
          card,
          note: fresh?.note ?? previous?.note ?? '',
          listingId: fresh?.listingId ?? previous?.listingId ?? null,
        });
      }
      return;
    }
    setSuperNotice(null);
    setShortlistOpen(false);
    // Keep the profile open underneath the composer so iOS can present the nested sheet.
    setSuperTarget(card);
  };

  const openMessagesForSuper = (renterId: string, matchId: string | null) => {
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

  useEffect(() => {
    if (!superNotice) return;
    const timer = setTimeout(() => setSuperNotice(null), 3000);
    return () => clearTimeout(timer);
  }, [superNotice]);

  const profileMenu = useDeckProfileMenu(
    profileCard ? { id: profileCard.id, name: profileCard.firstName, kind: 'user' } : null,
    user?.id,
    (target) => {
      setDismissedIds((prev) => new Set(prev).add(target.id));
      if (lastActionRef.current?.card.id === target.id) rememberAction(null);
      setProfileCard(null);
      setShortlistOpen(false);
    },
    profileCard && currentCard?.id === profileCard.id ? [{
      key: 'invite',
      label: 'Invite to apply',
      testID: 'host-profile-invite-btn',
      onPress: () => {
        const targetListing = allListings
          ? (fitsFor(profileCard).length === 1 ? fitsFor(profileCard)[0] : null)
          : selectedListing;
        if (!targetListing?.id) {
          setDeckNotice('Pick one of your listings first to invite this renter.');
          return;
        }
        void sendInvite(profileCard.id, targetListing.id)
          .then(() => setDeckNotice('Invite to apply sent to ' + profileCard.firstName + '.'))
          .catch(() => setDeckNotice('Could not send invite to apply.'));
      },
    }] : [],
  );

  const keyboardActionsRef = useRef({ toggleShortlist, handleSuper, blocked: false, superOpen: false });
  keyboardActionsRef.current = {
    superOpen: !!superTarget || !!pendingSuperView || !!likeChoice || profileMenu.active,
    toggleShortlist,
    handleSuper,
    blocked: !!likeChoice || profileMenu.active || shortlistOpen || !!superTarget || !!pendingSuperView || filterModalOpen || listingPickerOpen,
  };

  // Desktop keyboard shortcuts: ← Pass · → Like · ↑ / Enter Profile · Z Undo · S Super · B Save
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable || mutualMatch) return;
      if (keyboardActionsRef.current.blocked) {
        if (e.key === 'Escape' && !keyboardActionsRef.current.superOpen) {
          if (profileCard) setProfileCard(null);
          else {
            setFilterModalOpen(false);
            setListingPickerOpen(false);
            setShortlistOpen(false);
          }
        }
        return;
      }
      const keyboardCard = profileCard || currentCard;
      const canChoose = !!keyboardCard && (keyboardCard.id === currentCard?.id || !dismissedIds.has(keyboardCard.id));
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (canChoose) handlePass(keyboardCard);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (canChoose) void handleLike(keyboardCard);
      } else if (e.key === 'ArrowUp' || e.key === 'Enter') {
        // Let focused photo arrows and action buttons handle their own Enter key.
        if (e.key === 'Enter' && target?.closest?.('[data-host-deck-control]')) return;
        if (currentCard && !profileCard) {
          e.preventDefault();
          setProfileCard(currentCard);
        }
      } else if (e.key === 'z' || e.key === 'Z') {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (lastActionRef.current) {
          e.preventDefault();
          void handleUndo();
        }
      } else if (e.key === 's' || e.key === 'S' || e.key === 'b' || e.key === 'B') {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        e.preventDefault();
        if (e.repeat || !keyboardCard) return;
        if (e.key === 's' || e.key === 'S') void keyboardActionsRef.current.handleSuper(keyboardCard);
        else void keyboardActionsRef.current.toggleShortlist(keyboardCard);
      } else if (e.key === 'Escape') {
        setProfileCard(null);
        setFilterModalOpen(false);
        setListingPickerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentCard, mutualMatch, profileCard, handlePass, handleLike, handleUndo, dismissedIds]);

  const panResponder = useMemo(
    () => {
      const isVerticalOpen = (g: { dx: number; dy: number }) =>
        Platform.OS !== 'web' && g.dy < 0 && Math.abs(g.dy) > Math.abs(g.dx);
      return PanResponder.create({
        onMoveShouldSetPanResponder: (_evt, g) =>
          (Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy)) ||
          (isVerticalOpen(g) && Math.abs(g.dy) > 14),
        onMoveShouldSetPanResponderCapture: (_evt, g) => isVerticalOpen(g) && Math.abs(g.dy) > 14,
        onPanResponderMove: (_evt, g) => {
          if (!isVerticalOpen(g)) panX.setValue(g.dx);
        },
        onPanResponderRelease: (_evt, g) => {
          if (isVerticalOpen(g)) {
            panX.setValue(0);
            if (currentCard && g.dy < -60) setProfileCard(currentCard);
            return;
          }
          panX.setValue(0);
          if (g.dx > 90) {
            void handleLike(currentCard);
          } else if (g.dx < -90) {
            handlePass(currentCard);
          }
        },
        onPanResponderTerminate: () => {
          panX.setValue(0);
        },
      });
    },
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

  const fitsListing = (c: HostSafeRenterCard): string | null => fitsFor(c)[0]?.title || null;

  const shortlistCards: HostSafeRenterCard[] = Array.from(shortlisted).flatMap((id) => {
    const c = allCards.find((x) => x.id === id) || savedShortlistCards.find((x) => x.id === id);
    if (!c) return [];
    if (hostDeckAllowedIds && !hostDeckAllowedIds.has(c.id)) return [];
    return [c];
  });

  const alreadyLiked = (c: HostSafeRenterCard) =>
    likedCards.some((x) => x.id === c.id) || matchedCards.some((m) => m.card.id === c.id) || existingMatchedUserIds.has(c.id);

  const likeFromShortlist = (c: HostSafeRenterCard) => {
    if (alreadyLiked(c)) return;
    setShortlistOpen(false);
    void handleLike(c);
  };

  const openShortlist = () => {
    setShortlistToastVisible(false);
    setProfileCard(null);
    setShortlistOpen(true);
  };

  const renderActions = (card: HostSafeRenterCard | null, inProfile = false) => {
    const unavailable = !card || (inProfile && card.id !== currentCard?.id && dismissedIds.has(card.id));
    return (
      <View>
        <DeckActionRow
          name={card?.displayName}
          firstName={card?.firstName}
          disabled={unavailable}
          busy={undoBusy}
          canUndo={!!lastAction && lastAction.userId === user?.id}
          onPass={() => { setShortlistOpen(false); handlePass(card); }}
          onUndo={() => { setShortlistOpen(false); void handleUndo(); }}
          onLike={() => { setShortlistOpen(false); void handleLike(card); }}
          onSuper={() => void handleSuper(card)}
          superState={superStateFor(card)}
          testIDPrefix={inProfile ? 'host-profile' : 'host-deck'}
          rowTestID={inProfile ? 'host-profile-actions' : 'host-roommates-actions'}
          buttonSize={inProfile ? DECK_PROFILE_BUTTON_SIZE : undefined}
          style={inProfile ? { marginTop: 0 } : undefined}
        />
        {card && superNotice?.id === card.id ? (
          <DeckToastMessage message={superNotice.text} testID={inProfile ? 'host-profile-super-notice' : 'host-super-notice'} />
        ) : null}
      </View>
    );
  };

  const renderShortlistAvatar = (c: HostSafeRenterCard) => c.photos[0] ? (
    <Image source={{ uri: c.photos[0] }} style={st.railAvatar} />
  ) : (
    <View style={[st.railAvatar, st.railAvatarFallback]}>
      <Text style={st.railAvatarText}>{c.initials}</Text>
    </View>
  );

  const shortlistToastElement = shortlistToastVisible ? (
    <DeckToast signature={String(shortlistToast)} dedupeKey="host-shortlist">
      <View style={st.shortlistToast} testID="host-shortlist-toast" accessibilityLiveRegion="polite">
        <Text style={st.shortlistToastText}>Saved to Shortlist · </Text>
        <Pressable
          onPress={(e) => { e?.stopPropagation?.(); openShortlist(); }}
          accessibilityRole="button"
          accessibilityLabel="View Shortlist"
          testID="host-shortlist-toast-view"
          style={st.shortlistToastView}
        >
          <Text style={[st.shortlistToastText, { color: '#C62F28', fontWeight: '600' }]}>View</Text>
        </Pressable>
      </View>
    </DeckToast>
  ) : null;

  const deckColumn = (
    <DeckFit deckRole="host" style={[st.deckCol, isDesktop && st.deckColDesktop]}>
      <DeckPageHeader title="Roommates" />
      {/* Listing selector + filter icon button (no chip row) */}
      <HostDeckControls
        title={allListings ? 'All my listings' : selectedListing?.title || 'All my listings'}
        subtitle={listings.length > 0
          ? (allListings
            ? listings.length + ' active · ' + listings.reduce((n, l) => n + (l.openRooms || 1), 0) + ' open rooms'
            : (selectedListing?.rent ? '$' + selectedListing.rent.toLocaleString() + '/mo · ' : '') + pluralRooms(selectedListing?.openRooms || 1) + ' open')
          : null}
        photo={!allListings ? selectedListing?.photo : null}
        onPickListing={() => setListingPickerOpen(true)}
        isDesktop={isDesktop}
        shortlistCount={shortlisted.size}
        onOpenShortlist={() => { setShortlistToastVisible(false); setShortlistOpen(true); }}
        activeFilterCount={activeFilterCount + (!isDesktop && filters.search.trim() ? 1 : 0)}
        onOpenFilters={() => setFilterModalOpen(true)}
        pickerTestID="host-roommates-listing-selector"
        shortlistTestID="host-shortlist-chip"
        filterTestID="host-roommates-filter-btn"
      />

      {isDesktop ? <>
      <View style={[st.parityTools, !isDesktop && { flexWrap: 'nowrap', marginBottom: height <= 600 ? 4 : 8 }]} testID="host-roommates-parity-tools">
        <View style={[st.searchBox, !isDesktop && { minWidth: 0, flexBasis: 0 }, !isDesktop && height <= 600 && { minHeight: 36 }]}>
          <Feather name="search" size={16} color={HOST_D3.secondary} />
          <TextInput
            value={filters.search}
            onChangeText={(t) => setFilters((f) => ({ ...f, search: t }))}
            placeholder="Search renters"
            placeholderTextColor={HOST_D3.secondary}
            accessibilityLabel="Search renters"
            testID="host-roommates-search"
            style={[st.searchInput, Platform.OS === 'web' && { fontSize: 16 }]}
          />
        </View>
        {isDesktop ? (<>{HOST_PI_RANKING_ENABLED ? (
          <Pressable
            onPress={() => void togglePi()}
            accessibilityRole="button"
            accessibilityLabel={piActive ? 'Pi order on, tap for default order' : 'Pi order'}
            testID="host-roommates-pi-order"
            style={[st.parityChip, piActive && st.parityChipOn]}
          >
            <Text style={[st.parityChipText, piActive && st.parityChipTextOn]}>{piLoading ? 'Pi…' : piActive ? 'Pi order: ON' : 'Pi order'}</Text>
          </Pressable>
        ) : null}</>) : null}
        {isDesktop ? (<><Pressable
          onPress={() => setFilters((f) => ({ ...f, verifiedOnly: !f.verifiedOnly }))}
          accessibilityRole="button"
          accessibilityLabel="ID checked only"
          testID="host-roommates-verified-only"
          style={[st.parityChip, filters.verifiedOnly && st.parityChipOn]}
        >
          <Text style={[st.parityChipText, filters.verifiedOnly && st.parityChipTextOn]}>ID checked only</Text>
        </Pressable></>) : null}
      </View>
      </> : null}
      {deckNotice && !profileCard ? <DeckToastMessage message={deckNotice} testID="host-roommates-notice" /> : null}
      {piActive ? <Text style={st.deckNotice}>Pi suggestions first, all renters shown</Text> : null}

      {/* R1 Swipe Card */}
      {currentCard ? (
        <Animated.View
          {...(Platform.OS === 'web' ? ({ dataSet: { hostCardWrapper: 'true' } } as any) : {})}
          {...panResponder.panHandlers}
          style={{
            opacity: restoreOpacity,
            transform: [
              { translateX: panX },
              {
                rotate: panX.interpolate({
                  inputRange: [-250, 0, 250],
                  outputRange: ['-6deg', '0deg', '6deg'],
                }),
              },
            ],
          }}
        >
        <RoommateCard
          key={currentCard.id}
          role="host"
          testID="host-roommate-r1-card"
          nameTestID="host-card-name"
          viewTestID="host-card-view-full-profile"
          onOpen={() => setProfileCard(currentCard)}
          firstName={currentCard.firstName}
          initials={currentCard.initials}
          photos={currentCard.photos}
          photoIndex={photoIdx}
          onPhotoIndexChange={setPhotoIdx}
          fit={fitLabelFor(currentCard)}
          gender={<HostRenterGender liveInGate listing={genderListingFor(currentCard)} renterId={currentCard.id} separator />}
          match={currentCard.matchScore}
          idChecked={verificationStatuses[currentCard.id]?.id === true}
          moveIn={currentCard.moveInLabel}
          location={currentCard.neighborhood}
          bio={currentCard.bio}
          tags={currentCard.lifestyleTags}
          budget={currentCard.budgetLabel}
          stacked={Math.min(2, Math.max(0, visibleDeck.length - 1))}
          swipeX={panX}
          bookmark={{
            saved: shortlisted.has(currentCard.id),
            onToggle: () => void toggleShortlist(currentCard),
            reducedMotion,
            testID: 'host-card-shortlist-btn',
          }}
          photoBadge={liveBoostIds.has(String(currentCard.id)) ? (
            <View style={{ position: 'absolute', bottom: 12, left: 12, zIndex: 3 }} pointerEvents="none"><BoostedBadge /></View>
          ) : null}
          extras={incomingLikeSenderIds.has(currentCard.id) ? (
            <Text style={{ fontSize: 14, color: '#5F6368' }} testID="host-eligibility-tag">{SUPER_MESSAGE_COPY.hostTagInterested}</Text>
          ) : showsOpenToHostLabel(messagePrefs, currentCard.id) ? (
            <Text style={{ fontSize: 14, color: '#5F6368' }} testID="host-eligibility-tag">{SUPER_MESSAGE_COPY.hostTagOpenToHost}</Text>
          ) : null}
        />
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
                rememberAction(null);
                setRestoredId(null);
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

      {currentCard || lastAction || !loading ? (
        <>
          {renderActions(currentCard)}

          <DeckHelperLine />

          {currentCard ? <DeckKeyboardHint /> : null}
        </>
      ) : null}
    </DeckFit>
  );

  const rightRail = isDesktop ? (
    <View style={st.rightRail} testID="host-roommates-right-rail">
      <View style={st.railCard} testID="host-shortlist-rail">
        <View style={st.shortlistRailHead}>
          <Text style={st.railTitle} accessibilityRole="header">Shortlist</Text>
          <Pressable onPress={openShortlist} accessibilityRole="button" accessibilityLabel="See all Shortlist"
            testID="host-shortlist-see-all" style={st.shortlistSeeAll}>
            <Text style={st.shortlistLink}>See all</Text>
          </Pressable>
        </View>
        {shortlisted.size === 0 ? (
          <Text style={st.railEmpty}>Save renters you want to come back to. Tap the bookmark on any card.</Text>
        ) : (
          <View style={{ gap: 10, marginTop: 6 }}>
            {shortlistCards.slice(0, 3).map((c) => (
              <Pressable key={c.id} onPress={() => setProfileCard(c)} style={st.shortlistMiniCard}
                accessibilityRole="button" accessibilityLabel={"Open " + c.firstName + "'s profile"}
                testID={'host-shortlist-mini-' + c.id}>
                {renderShortlistAvatar(c)}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.railName} numberOfLines={1}>{c.firstName}</Text>
                  <Text style={st.railMeta} numberOfLines={1}>{c.budgetLabel}</Text>
                  <DeckViewerDetailsView viewer="host" fitListing={fitsListing(c)} />
                </View>
              </Pressable>
            ))}
          </View>
        )}
      </View>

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
                  <HostRenterGender liveInGate listing={genderListingFor(c)} renterId={c.id} />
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
                  <HostRenterGender liveInGate listing={genderListingFor(card)} renterId={card.id} />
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

  const composerNode = (
      <SuperMessageComposerModal
        visible={Boolean(superTarget)}
        onClose={() => setSuperTarget(null)}
        recipientUserId={superTarget?.id ?? null}
        recipientName={superTarget?.displayName ?? ''}
        recipientAvatar={superTarget?.photos?.[0] ?? null}
        isHostSender
        hostListings={listings.map((l) => ({ id: l.id, title: l.title, rent: l.rent, neighborhood: l.neighborhood, photo: l.photo }))}
        initialListingId={superTarget ? listingFor(superTarget)?.id ?? null : selectedListing?.id ?? null}
        chargingEnabled={monFlags.superMessageChargingEnabled}
        openPacksWhenNoCredits
        onSent={(res) => {
          if (!superTarget) return;
          if (res.delivered) {
            setSentSuperIds((prev) => { const n = new Set(prev); n.add(superTarget.id); return n; });
            setDeckNotice(SUPER_MESSAGE_COPY.sentToast(res.dailyRemaining ?? 0, res.dailyLimit ?? 5));
            handlePass(superTarget, false);
          } else {
            setDeckNotice(SUPER_MESSAGE_COPY.undeliveredReturned);
          }
        }}
      />
  );
  const chooseListingNode = (
    <DeckChooseListing
      visible={!!likeChoice}
      name={likeChoice?.card.firstName || ''}
      options={(likeChoice?.options || []).map((l) => ({ ...l, match: likeChoice ? computeHostSafeMatchScore(likeChoice.card, l) : null }))}
      onCancel={() => setLikeChoice(null)}
      onConfirm={(id) => { if (likeChoice) void handleLike(likeChoice.card, id); }}
    />
  );

  const profileNode = (
      <Modal visible={!!profileCard} transparent animationType={reducedMotion || isDesktop ? 'fade' : 'slide'} onRequestClose={() => setProfileCard(null)}>
        <View style={[st.modalBackdrop, isDesktop ? { padding: 0, alignItems: 'flex-end', justifyContent: 'flex-start', backgroundColor: 'rgba(17,17,17,0.12)' } : { padding: 0 }]}>
          <Pressable accessibilityLabel="Close profile" onPress={() => setProfileCard(null)} style={StyleSheet.absoluteFill} />
          <View
            style={[st.modalSheet, {
              maxWidth: isDesktop ? 480 : '100%', width: isDesktop ? 480 : '100%', height: '100%', borderRadius: 0, borderWidth: 0,
              paddingTop: isDesktop ? 16 : 20 + insets.top, paddingBottom: isDesktop ? 16 : 20 + insets.bottom,
            }]}
            testID="host-renter-profile-modal"
          >
            {profileCard ? (
              <>
                <DeckProfileHeader
                  key={profileCard.id}
                  title={profileCard.firstName}
                  onClose={() => setProfileCard(null)}
                  bookmark={
                    <DeckBookmark key={profileCard.id} firstName={profileCard.firstName} saved={shortlisted.has(profileCard.id)}
                      onToggle={() => void toggleShortlist(profileCard)} reducedMotion={reducedMotion} testID="host-profile-shortlist-btn" />
                  }
                  menuTestID="host-profile-more-btn"
                  menuItems={profileMenu.menuItems}
                />
                <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 16, gap: 12 }}>
                  {profileCard.photos.length > 1 ? (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                      {profileCard.photos.map((photo, i) => (
                        <Image key={i + photo} source={{ uri: photo }} style={{ width: Math.min(width - 48, isDesktop ? 400 : 320), height: 240, borderRadius: 12 }} resizeMode="cover" />
                      ))}
                    </ScrollView>
                  ) : profileCard.photos.length === 1 ? (
                    <Image source={{ uri: profileCard.photos[0] }} style={deckPanelStyles.image} resizeMode="cover" />
                  ) : null}
                  <SharedFitStrip role="host" fit={fitLabelFor(profileCard)} />
                  <View>
                    <Text style={st.cardName}>{profileCard.firstName}</Text>
                    <Text style={st.pickerMeta}>{profileCard.budgetLabel} · Move-in {profileCard.moveInLabel}</Text>
                  </View>
                  {listingFor(profileCard) ? (
                    <View style={deckPanelStyles.insight}>
                      <Text style={deckPanelStyles.heading}>π  Profile insights</Text>
                      <Text style={deckPanelStyles.text}>
                        {(() => {
                          const l = listingFor(profileCard)!;
                          const notes: string[] = [];
                          if (profileCard.budgetMax != null && l.rent > 0) {
                            notes.push(profileCard.budgetMax >= l.rent ? 'Budget covers the rent for ' + l.title + '.' : 'Budget is below the rent for ' + l.title + '.');
                          }
                          if (profileCard.neighborhood && l.neighborhood && profileCard.neighborhood.toLowerCase() === l.neighborhood.toLowerCase()) {
                            notes.push('Both in ' + l.neighborhood + '.');
                          }
                          return notes.join(' ') || ('Compared with ' + l.title + '.');
                        })()}
                      </Text>
                    </View>
                  ) : null}
                  <View testID="host-profile-about">
                    <Text style={deckPanelStyles.heading}>About</Text>
                    <HostRenterGender liveInGate listing={genderListingFor(profileCard)} renterId={profileCard.id} />
                    {profileCard.bio ? <Text style={[deckPanelStyles.text, { marginTop: 6 }]}>{profileCard.bio}</Text> : null}
                  </View>
                  {profileCard.lifestyleTags.length > 0 ? (
                    <View>
                      <Text style={deckPanelStyles.heading}>Lifestyle & habits</Text>
                      <View style={st.tagsWrap}>
                        {profileCard.lifestyleTags.map((t) => (
                          <View key={t} style={st.lifeTag}><Text style={st.lifeTagText}>{t}</Text></View>
                        ))}
                      </View>
                    </View>
                  ) : null}
                  {profileCard.neighborhood ? (
                    <View>
                      <Text style={deckPanelStyles.heading}>Neighborhoods & commute</Text>
                      <Text style={deckPanelStyles.text}>{profileCard.neighborhood}</Text>
                    </View>
                  ) : null}
                  {matchedCards.some((m) => m.card.id === profileCard.id) || existingMatchedUserIds.has(profileCard.id) ? (
                    <Pressable accessibilityRole="button" style={st.shortlistRowButton} testID="host-profile-message-btn"
                      onPress={() => {
                        const id = matchedCards.find((m) => m.card.id === profileCard.id)?.matchId || null;
                        setProfileCard(null);
                        setShortlistOpen(false);
                        openMessages(id, profileCard.id);
                      }}>
                      <Text style={st.shortlistRowButtonText}>{'Message ' + profileCard.firstName}</Text>
                    </Pressable>
                  ) : null}
                  {superStateFor(profileCard) !== 'hidden' ? (
                    <Pressable accessibilityRole="button" style={st.shortlistRowButton} testID="host-profile-super-message"
                      onPress={() => void handleSuper(profileCard)}>
                      <Text style={st.shortlistRowButtonText}>{superStateFor(profileCard) === 'sent' ? 'Super sent' : 'Super message'}</Text>
                    </Pressable>
                  ) : null}
                  {!isDesktop && height < 667 ? <Text style={deckPanelStyles.text} testID="deck-profile-privacy">Likes stay private until they're mutual.</Text> : null}
                  {deckNotice ? <DeckToastMessage message={deckNotice} testID="host-profile-notice" /> : null}
                </ScrollView>
              </>
            ) : null}
            {profileCard ? (
              <View style={st.profileFooter} testID="host-profile-footer">
                {renderActions(profileCard, true)}
              </View>
            ) : null}
            {profileCard ? composerNode : null}
            {profileCard ? shortlistToastElement : null}
            {profileCard && likeChoice ? chooseListingNode : null}
            {profileCard ? profileMenu.overlay : null}
          </View>
        </View>
      </Modal>
  );
  const shortlistNode = (
      <Modal visible={shortlistOpen} transparent animationType={reducedMotion || isDesktop ? 'fade' : 'slide'} onRequestClose={() => setShortlistOpen(false)}>
        <Pressable style={[st.modalBackdrop, !isDesktop && { padding: 0 }]} onPress={() => setShortlistOpen(false)}>
          <Pressable
            onPress={() => undefined}
            style={[st.modalSheet, isDesktop ? { maxHeight: Math.max(320, height - 32) } : {
              maxWidth: '100%', height: '100%', borderRadius: 0, borderWidth: 0,
              paddingTop: 20 + insets.top, paddingBottom: 20 + insets.bottom,
            }]}
            testID="host-shortlist-sheet"
          >
            <View style={st.modalHeadRow}>
              <Text style={[st.modalTitle, { flex: 1 }]} accessibilityRole="header">Shortlist ({shortlisted.size})</Text>
              <Pressable onPress={() => setShortlistOpen(false)} style={st.modalCloseBtn} accessibilityRole="button" accessibilityLabel="Close Shortlist">
                <Feather name="x" size={18} color={HOST_D3.ink} />
              </Pressable>
            </View>
            <ScrollView style={!isDesktop ? { flex: 1 } : { flexShrink: 1 }}>
              {shortlisted.size === 0 ? (
                <Text style={st.railEmpty}>Save renters you want to come back to. Tap the bookmark on any card.</Text>
              ) : Array.from(shortlisted).map((id) => {
                const c = shortlistCards.find((item) => item.id === id);
                if (!c) return null;
                const liked = alreadyLiked(c);
                return (
                  <View key={c.id} style={st.shortlistRow} testID={'host-shortlist-row-' + c.id}>
                    <View style={st.railRow}>
                      {renderShortlistAvatar(c)}
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={st.railName} numberOfLines={1}>{c.firstName}</Text>
                        <Text style={st.railMeta} numberOfLines={1}>{c.budgetLabel}</Text>
                        <DeckViewerDetailsView viewer="host" fitListing={fitsListing(c)} />
                      </View>
                    </View>
                    <View style={st.shortlistRowActions}>
                      <Pressable onPress={() => setProfileCard(c)} accessibilityRole="button"
                        accessibilityLabel={"Open " + c.firstName + "'s profile"} testID={'host-shortlist-open-' + c.id}
                        style={st.shortlistRowButton}>
                        <Text style={st.shortlistRowButtonText}>Open profile</Text>
                      </Pressable>
                      <Pressable onPress={() => likeFromShortlist(c)} disabled={liked || undoBusy} accessibilityRole="button"
                        accessibilityLabel={liked ? 'Already liked ' + c.firstName : 'Like ' + c.firstName}
                        accessibilityState={{ disabled: liked || undoBusy }} testID={'host-shortlist-like-' + c.id}
                        style={[st.shortlistRowButton, liked ? st.shortlistRowDisabled : { backgroundColor: '#FF5A4A' }]}>
                        <Text style={[st.shortlistRowButtonText, liked && { color: '#5F6368' }]}>{liked ? 'Liked' : 'Like'}</Text>
                      </Pressable>
                      <Pressable onPress={() => void toggleShortlist(c)} accessibilityRole="button"
                        accessibilityLabel={'Remove ' + c.firstName + ' from Shortlist'} testID={'host-shortlist-remove-' + c.id}
                        style={st.shortlistRowButton}>
                        <Text style={st.shortlistRowButtonText}>Remove</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })}
              
            </ScrollView>
            {shortlistOpen && profileCard ? profileNode : null}
          </Pressable>
        </Pressable>
      </Modal>
  );

  return (
    <View style={st.page}>
      <DeckScrollView deckRole="host"
        style={{ flex: 1 }}
        contentContainerStyle={[st.pageContent, !isDesktop && { paddingTop: 6 }, isDesktop && st.pageContentDesktop]}
      >

        <View style={isDesktop ? st.desktopSplit : undefined}>
          <View style={isDesktop ? { flex: 1, alignItems: 'center' } : undefined}>
            {deckColumn}
          </View>
          {rightRail}
        </View>
      </DeckScrollView>

      {/* Listing Picker Modal */}
      <Modal visible={listingPickerOpen} transparent animationType="fade" onRequestClose={() => setListingPickerOpen(false)}>
        <Pressable style={st.modalBackdrop} onPress={() => setListingPickerOpen(false)}>
          <Pressable style={st.modalSheet} onPress={() => undefined}>
            <Text style={st.modalTitle}>Choose listing</Text>
          {listings.length > 1 ? (
            <Pressable
              accessibilityRole="button"
              testID="host-listing-all"
              onPress={() => { setSelectedListingId(ALL_LISTINGS); setListingPickerOpen(false); }}
              style={[st.pickerOption, allListings && st.pickerOptionActive]}
            >
              <View style={{ flex: 1 }}>
                <Text style={st.pickerTitle}>All my listings</Text>
                <Text style={st.pickerMeta}>{listings.length + ' active · ' + listings.reduce((n, l) => n + (l.openRooms || 1), 0) + ' open rooms'}</Text>
              </View>
              {allListings ? <Feather name="check" size={18} color={HOST_D3.deepCoral} /> : null}
            </Pressable>
          ) : null}
            {listings.length === 0 ? (
              <Text style={st.railEmpty}>No active listings yet.</Text>
            ) : (
              listings.map((l) => {
                const active = !allListings && l.id === selectedListing?.id;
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
            {!isDesktop ? (
              <View style={[st.searchBox, { flexGrow: 0, flexBasis: 'auto', marginBottom: 14 }]}>
                <Feather name="search" size={16} color={HOST_D3.secondary} />
                <TextInput
                  value={filters.search}
                  onChangeText={(t) => setFilters((f) => ({ ...f, search: t }))}
                  placeholder="Search renters"
                  placeholderTextColor={HOST_D3.secondary}
                  accessibilityLabel="Search renters"
                  testID="host-roommates-search"
                  style={[st.searchInput, Platform.OS === 'web' && { fontSize: 16 }]}
                />
              </View>
            ) : null}
            {!isDesktop && HOST_PI_RANKING_ENABLED ? <View style={{ flexDirection: 'row', marginBottom: 12 }}>
          <Pressable
            onPress={() => void togglePi()}
            accessibilityRole="button"
            accessibilityLabel={piActive ? 'Pi order on, tap for default order' : 'Pi order'}
            testID="host-roommates-pi-order-filter"
            style={[st.parityChip, piActive && st.parityChipOn]}
          >
            <Text style={[st.parityChipText, piActive && st.parityChipTextOn]}>{piLoading ? 'Pi…' : piActive ? 'Pi order: ON' : 'Pi order'}</Text>
          </Pressable>
        </View> : null}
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
              <Text style={st.toggleLabel}>ID checked only</Text>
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

      {shortlistNode}
      {!shortlistOpen ? profileNode : null}
      {!profileCard ? chooseListingNode : null}
      {!profileCard ? composerNode : null}
      <Modal visible={!!pendingSuperView} transparent animationType="fade" onRequestClose={() => setPendingSuperView(null)}>
        <View style={st.modalBackdrop}>
          <View style={st.modalSheet} testID="host-pending-super-message">
            {pendingSuperView ? (
              <>
                <View style={st.modalHeadRow}>
                  <Text style={[st.modalTitle, { flex: 1 }]}>Super message to {pendingSuperView.card.firstName}</Text>
                  <Pressable onPress={() => setPendingSuperView(null)} style={st.modalCloseBtn} accessibilityRole="button" accessibilityLabel="Close Super message">
                    <Feather name="x" size={18} color={HOST_D3.ink} />
                  </Pressable>
                </View>
                <Text style={[st.cardBio, { marginTop: 12 }]}>{pendingSuperView.note || 'Sent without a note'}</Text>
                {pendingSuperView.listingId ? (
                  <Text style={[st.railMeta, { marginTop: 8 }]}>{listings.find((l) => l.id === pendingSuperView.listingId)?.title || ''}</Text>
                ) : null}
                <Text style={[st.railMeta, { marginTop: 12 }]}>Waiting for a reply</Text>
              </>
            ) : null}
          </View>
        </View>
      </Modal>
      {!profileCard ? shortlistToastElement : null}

      {Platform.OS === 'web' ? (
        <Text
          aria-live="assertive"
          accessibilityLiveRegion="assertive"
          style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 }}
        >
          {webAnnouncement}
        </Text>
      ) : null}


    </View>
  );
}

const CARD_SHADOW = Platform.OS === 'web'
  ? ({ boxShadow: '0 1px 2px rgba(17,17,17,0.04), 0 6px 18px rgba(17,17,17,0.06)' } as any)
  : { shadowColor: '#111111', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.08, shadowRadius: 14, elevation: 3 };

const st = StyleSheet.create({
  shortlistChip: { minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: HOST_D3.border, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', flexShrink: 0 },
  shortlistChipText: { ...BODY_FONT, fontSize: 14, fontWeight: '500', color: '#111111' },
  shortlistRailHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  shortlistSeeAll: { minHeight: 44, minWidth: 44, alignItems: 'flex-end', justifyContent: 'center' },
  shortlistLink: { ...BODY_FONT, fontSize: 14, fontWeight: '600', color: '#C62F28' },
  shortlistMiniCard: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, padding: 8, borderRadius: 12, borderWidth: 1, borderColor: HOST_D3.border, backgroundColor: '#FFFFFF' },
  shortlistRow: { paddingVertical: 12, gap: 10, borderBottomWidth: 1, borderBottomColor: HOST_D3.border },
  shortlistRowActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  shortlistRowButton: { flexGrow: 1, minHeight: 44, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(17,17,17,0.16)', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  shortlistRowButtonText: { ...BODY_FONT, fontSize: 14, fontWeight: '500', color: '#111111' },
  shortlistRowDisabled: { backgroundColor: '#F2F3F5', borderColor: 'rgba(17,17,17,0.08)' },
  shortlistToastWrap: { ...(Platform.OS === 'web' ? ({ position: 'fixed' } as any) : { position: 'absolute' as const }), left: 16, right: 16, alignItems: 'center', zIndex: 20 },
  shortlistToast: { flexDirection: 'row', alignItems: 'center', maxWidth: '100%', paddingHorizontal: 16, minHeight: 48, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: HOST_D3.border, ...CARD_SHADOW },
  shortlistToastText: { ...BODY_FONT, fontSize: 14, fontWeight: '400', color: '#111111' },
  shortlistToastView: { minHeight: 44, minWidth: 44, alignItems: 'flex-start', justifyContent: 'center' },
  profileFooter: { flexShrink: 0, marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: HOST_D3.border, backgroundColor: '#FFFFFF' },
  superNotice: { ...BODY_FONT, fontSize: 14, lineHeight: 20, color: '#5F6368', textAlign: 'center', marginTop: 8 },

  parityTools: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 10 },
  searchBox: { flexGrow: 1, flexBasis: 160, minHeight: 40, borderRadius: 12, borderWidth: 1, borderColor: HOST_D3.border, backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10 },
  searchInput: { flex: 1, minHeight: 40, fontSize: 14, color: HOST_D3.ink },
  parityChip: { minHeight: 40, borderRadius: 20, borderWidth: 1, borderColor: HOST_D3.border, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  parityChipOn: { backgroundColor: HOST_D3.ink, borderColor: HOST_D3.ink },
  parityChipText: { fontSize: 14, fontWeight: '700', color: HOST_D3.ink },
  parityChipTextOn: { color: '#FFFFFF' },
  deckNotice: { fontSize: 14, color: HOST_D3.secondary, marginBottom: 8 },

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
    minWidth: 0,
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
    right: 64,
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
  viewFullProfileText: {
    fontFamily: Platform.OS === 'web' ? "'Inter', system-ui, sans-serif" : 'Inter',
    fontSize: 14,
    fontWeight: '600',
    color: '#C62F28',
  },
  viewFullProfileRow: {
    width: '100%',
    height: 44,
    borderTopWidth: 1,
    borderTopColor: HOST_D3.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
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
    alignItems: 'flex-end',
    justifyContent: 'center',
    columnGap: 34,
    marginTop: 16,
  },
  actionCol: { width: 64, alignItems: 'center', gap: 6 },
  actionTarget: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center' },
  passCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: 'rgba(17,17,17,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  undoCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: 'rgba(17,17,17,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  undoCircleDisabled: { backgroundColor: '#F2F3F5', borderColor: 'rgba(17,17,17,0.08)' },
  likeCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FF5A4A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: { fontFamily: Platform.OS === 'web' ? "'Inter', system-ui, sans-serif" : 'Inter', fontSize: 14, lineHeight: 20, fontWeight: '500', color: '#111111' },
  helperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
  },
  helperText: { ...BODY_FONT, fontSize: 14, color: HOST_D3.secondary },
  kbdHint: { fontSize: 14, color: HOST_D3.secondary, textAlign: 'center', marginTop: 8 },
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
