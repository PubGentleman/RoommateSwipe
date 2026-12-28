import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { getSessionHiddenListingIds, hideListingForSession, subscribeSessionHiddenListings, unhideListingForSession } from '../../utils/hiddenListingsSession';
import { listingCardWidth } from '../../utils/listingCardWidth';
import { BudgetRangeSlider } from '../../components/BudgetRangeSlider';
import { BUDGET_NO_LIMIT } from '../../utils/money';
import { View, Text, Pressable, StyleSheet, ScrollView, TextInput, useWindowDimensions, Modal, Image, ActivityIndicator, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { factChipIcon } from '../../theme/cardDesignA1R1';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { C, R, Badge, Avatar, WebPage } from './_shell';
import { MobileDiscoverFilterStrip, useMobileDiscoverSearch, setMobileDiscoverSearch, MD } from '../../components/web/MobileDiscoverChrome';
import { cityAreaForSearch, listingInCityArea, matchesNeighborhoodAlias } from '../../utils/cityAreaSearch';
import { orderBoostedFirst } from '../../supabase/functions/_shared/boosts.ts';
import { useAuth } from '../../contexts/AuthContext';
import { canAccessRoute, resolveAppRole } from '../../utils/roleAccess';
import { getMyProfile } from '../../services/profileService';
import {
  readStoredJson,
  writeStoredJson,
  STORAGE_KEYS,
  DEFAULT_ADVANCED_FILTERS,
  notify,
  promptAction,
  type ExploreAdvancedFilters,
} from './_actions';
import { useWebListings, isPetFriendly, type WebListing } from './_listings';
import WebGoogleMap from '../../components/web/WebGoogleMap';
import { placesMapToggleLabel } from '../../utils/placesMapToggle';
import { useSavedListings } from './hooks/useSavedListings';
import {
  createSavedSearch,
  generateSearchName,
  getSavedSearchById,
  type SavedSearchFilters,
} from '../../services/savedSearchService';
import { ownNameParts, safeInitials } from '../../utils/displayName';
import WebTransitRow from '../../components/web/WebTransitRow';
import { anyRoomInBudget, roomsOpenText } from '../../utils/roomsForRent';
import { UNDER_2K_LABEL, effectiveExploreMaxPrice, toggleUnder2kChip, syncQuickAfterModalApply, formatExplorePriceChip } from '../../utils/explorePriceFilter';
import WebWalkScoreRow from '../../components/web/WebWalkScoreRow';
import { useMyTransit } from '../../hooks/useMyTransit';
import { transitForCard } from '../../utils/transitFit';
import { exploreLocationLabel } from '../../utils/exploreLocationLabel';
import { FitWithHostRow } from '../../components/HostMatchScore';
import ApartmentFitRow from '../../components/ApartmentFitRow';
import MoveBasicsNudge from '../../components/MoveBasicsNudge';
import { LEASE_TERM_OPTIONS } from '../../utils/leaseTerm';
import { listingPassesLeaseFilter } from '../../supabase/functions/_shared/matching/listingFit';
import { useMyApartmentFit } from '../../hooks/useMyApartmentFit';
import { SortedByFitBar, FitReasonLine } from '../../components/pi/SortedByFitBar';
import { sortListingsByFit, sortedByFitInputsFromProfile, type SortedByFitInputs } from '../../utils/sortedByFit';
import { fetchMyProfileRow as fetchMyProfileRowForFit } from '../../lib/publicColumns';
import { useBrowseCity, setManualBrowseCity } from '../../hooks/useBrowseCity';
import { cityNamedInSearch, recordInBrowseCity } from '../../constants/launchCities';
import { getRhomeColors, getListingTypeTagLabel } from '../../theme/rhomeTokens';
import { palette } from '../../constants/tokens';
const LIGHT = getRhomeColors('light');
import { isWholeOrGroupRenterProfile, isGroupSeekerProfile, isWholeUnit, shouldShowGroupFeatures, listingEligibleForGroup } from '../../utils/wholeApartment';
import { getMyGroups } from '../../services/groupService';
import { getGroupVotes, setGroupVote, groupShortlistFromTallies, groupShortlistCountLabel } from '../../services/groupFeaturesService';
import { piPrefillParams, PI_DRAFT_INTRO_PROMPT } from '../../utils/piPrefill';
import { ListingTypeTag } from '../../components/ui/DirectionACard';
import { CardPhotoCarousel } from '../../components/CardPhotoCarousel';
import { CardHostRow } from '../../components/CardHostRow';
import { ApartmentCardPhotoActions } from '../../components/ApartmentCardPhotoActions';
import { ApartmentCardActionBar } from '../../components/ApartmentCardActionBar';
import { ApartmentCardMetaBadges } from '../../components/ApartmentCardMetaBadges';
import { formatAvailableMoveIn } from '../../utils/formatMoveInDate';
import { listingCardFactChips } from '../../utils/cardFacts';
import {
  formatUpfrontCostTag,
  formatFreshnessBadge,
  extractDealbreakers,
  dedupeFactChips,
  formatPerPersonSplit,
  optimisticInterestCount,
} from '../../utils/apartmentCardMeta';
import { sendListingInterest } from '../../services/listingInterestService';
import { fetchMyInterestedListingIds } from '../../services/listingInterestCountService';
import { PiTriggerStrip, PiExplanationDrawer } from '../../components/ui/PiBadge';

const AMENITY_OPTIONS = ['Pet Friendly', 'No Fee', 'Furnished', 'Laundry', 'Gym', 'Parking'];
const BED_OPTIONS: Array<{ value: ExploreAdvancedFilters['beds']; label: string }> = [
  { value: 'any', label: 'Any' },
  { value: 'studio', label: 'Studio' },
  { value: '1', label: '1 bed' },
  { value: '2', label: '2 beds' },
  { value: '3+', label: '3+ beds' },
];

function sanitizeAdvanced(raw: any): ExploreAdvancedFilters {
  const base = { ...DEFAULT_ADVANCED_FILTERS };
  if (!raw || typeof raw !== 'object') return base;
  if (typeof raw.minPrice === 'number' && Number.isFinite(raw.minPrice)) base.minPrice = raw.minPrice;
  if (typeof raw.maxPrice === 'number' && Number.isFinite(raw.maxPrice) && raw.maxPrice > 0 && raw.maxPrice < BUDGET_NO_LIMIT) base.maxPrice = raw.maxPrice;
  if (['any', 'studio', '1', '2', '3+'].includes(raw.beds)) base.beds = raw.beds;
  if (Array.isArray(raw.amenities)) base.amenities = raw.amenities.filter((a: any) => typeof a === 'string' && AMENITY_OPTIONS.includes(a));
  if (Array.isArray(raw.lease)) base.lease = raw.lease.filter((t: any) => LEASE_TERM_OPTIONS.some((o) => o.value === t));
  return base;
}

function countAdvanced(f: ExploreAdvancedFilters): number {
  let n = 0;
  if (f.minPrice != null || f.maxPrice != null) n += 1;
  if (f.beds !== 'any') n += 1;
  n += f.amenities.length;
  if (f.lease?.length) n += 1;
  return n;
}

const QUICK_FILTERS = ['Under $2k', 'Pet Friendly', 'No Fee', 'Available Now'];
const TYPE_FILTERS = ['Entire Unit', 'Private Room', 'Shared Room'];

const PIN_POSITIONS = [
  { x: 28, y: 38 },
  { x: 52, y: 28 },
  { x: 70, y: 52 },
  { x: 38, y: 64 },
  { x: 60, y: 70 },
  { x: 22, y: 72 },
];

function applySavedFilters(
  f: SavedSearchFilters,
): { advanced: ExploreAdvancedFilters; quick: string[]; type: string | null; search: string } {
  const advanced: ExploreAdvancedFilters = { ...DEFAULT_ADVANCED_FILTERS };
  if (typeof f.minPrice === 'number') advanced.minPrice = f.minPrice;
  if (typeof f.maxPrice === 'number') advanced.maxPrice = f.maxPrice;
  if (f.minBedrooms === 0) advanced.beds = 'studio';
  else if (f.minBedrooms === 1) advanced.beds = '1';
  else if (f.minBedrooms === 2) advanced.beds = '2';
  else if (f.minBedrooms != null && f.minBedrooms >= 3) advanced.beds = '3+';
  if (Array.isArray(f.amenities)) {
    advanced.amenities = f.amenities.filter((a) => AMENITY_OPTIONS.includes(a));
  }
  const quick: string[] = [];
  if (f.petFriendly) quick.push('Pet Friendly');
  if (f.noFee) quick.push('No Fee');
  if (f.availableNow) quick.push('Available Now');
  if (typeof f.maxPrice === 'number' && f.maxPrice < 2000 && (f.minPrice == null || f.minPrice === 0)) {
    quick.push('Under $2k');
  }
  let type: string | null = null;
  if (Array.isArray(f.listingTypes) && f.listingTypes.length === 1 && TYPE_FILTERS.includes(f.listingTypes[0])) {
    type = f.listingTypes[0];
  }
  const search = f.neighborhood || f.city || '';
  return { advanced, quick, type, search };
}

export default function WebExploreScreen({ embedded = false, hubScope = 'all', initialSearch }: { embedded?: boolean; hubScope?: 'all' | 'rooms' | 'whole'; initialSearch?: string } = {}) {
  const dc = getRhomeColors('light');
  // Apartment Detail D3: listings hidden from the detail screen stay hidden in this feed for the session.
  const [passedIds, setPassedIds] = useState<string[]>(() => getSessionHiddenListingIds());
  useEffect(() => subscribeSessionHiddenListings(() => setPassedIds((arr) => Array.from(new Set([...arr, ...getSessionHiddenListingIds()])))), []);
  const [lastPassed, setLastPassed] = useState<{ id: string; title: string } | null>(null);
  const [interestedIds, setInterestedIds] = useState<Set<string>>(() => new Set());
  const [interestCountOverrides, setInterestCountOverrides] = useState<Record<string, number>>({});
  const [piListing, setPiListing] = useState<WebListing | null>(null);
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const savedSearchId: string | undefined = route?.params?.savedSearchId;
  const { width, height: windowHeight } = useWindowDimensions();
  const isNarrow = width < 520;
  // Pass 22: embedded in Discover on phones, the header/filters/listings flow in the outer Discover scroll.
  const mobileFlow = embedded && width < 768;
  // Dec 27: the standalone Explore tab on mobile web (inside RenterTabNavigator) kept the title, search,
  // filter chips, All/Saved row and Save search fixed above a tiny inner listing scroller. On phones it now
  // uses the same flowing layout inside one page scroll, so the whole page moves together.
  const standaloneMobileFlow = !embedded && Platform.OS === 'web' && width < 768;
  // CTO-163: the mobile web top bar owns the Search NYC input; mirror it into the listing search.
  const topBarSearch = useMobileDiscoverSearch();
  const [mobileHood, setMobileHood] = useState<string | null>(null);
  const [mobileMoveIn, setMobileMoveIn] = useState<'any' | 'jan' | 'feb' | 'flex'>('any');
  const [mobileCommute, setMobileCommute] = useState<'any' | '30' | '45'>('any');
  const [mobileRoomType, setMobileRoomType] = useState<string | null>(null);
  // Dec 27 (Errol): mobile web Discover/Explore stays minimal above the fold. Search + one Filters button only;
  // quick chips, unit type, All/Saved, sort and Save search move into the Filters sheet.
  const compactMobile = Platform.OS === 'web' && width < 768;
  const [standaloneScope, setStandaloneScope] = useState<'all' | 'rooms' | 'whole'>('all');
  const flowLayout = mobileFlow || standaloneMobileFlow;
  useEffect(() => {
    if (!compactMobile) return;
    setSearch(topBarSearch);
  }, [topBarSearch, compactMobile]);
  const routeFocusId: string | undefined = (route.params as any)?.focusListingId;
  const [mapOpen, setMapOpen] = useState(!!routeFocusId);
  useEffect(() => { if (routeFocusId) setMapOpen(true); }, [routeFocusId]);
  // Wide desktop keeps the list beside the map; narrower screens swap the list for the map.
  const showMap = mapOpen && width >= 1100;
  const fullMap = mapOpen && !showMap;
  const marketCols = width >= 1100 ? 3 : 2;
  const showMarketRail = width >= 1200 && !mapOpen;
  const [tab, setTab] = useState<'all' | 'saved' | 'foryou'>('all');
  // Search text intentionally does NOT persist between visits — it always
  // starts blank so renters get a fresh search each time they return.
  const [search, setSearch] = useState(() => (typeof initialSearch === 'string' ? initialSearch : ''));
  // D3 review fix: sidebar neighborhood links navigate here with { q }; apply it to the search box.
  useEffect(() => {
    if (typeof initialSearch === 'string' && initialSearch.trim()) {
      setSearch(initialSearch);
      // On phones the top bar owns the search box, so ?q= has to land there too.
      if (compactMobile) setMobileDiscoverSearch(initialSearch);
    }
  }, [initialSearch, compactMobile]);
  // geo-city-browsing-1222: default to the renter's city when it is live, else New York. Typing a city name in search
  // is a manual choice and wins for the session; clearing that search goes back to the default.
  const { browseCity } = useBrowseCity();
  const { user: authUser } = useAuth();
  const wholeOrGroupOnly = isWholeOrGroupRenterProfile(authUser);
  const groupSeeker = isGroupSeekerProfile(authUser);
  // CTO-168 (Errol, Dec 27): All / Rooms / Whole Apts are one-tap quick pills on every Rooms feed, embedded or standalone.
  useEffect(() => {
    if (embedded && (hubScope === 'all' || hubScope === 'rooms' || hubScope === 'whole')) setStandaloneScope(hubScope);
  }, [embedded, hubScope]);
  const scopeChoice = standaloneScope;
  const effectiveHubScope = wholeOrGroupOnly ? 'whole' : scopeChoice;
  const viewerRole = resolveAppRole(authUser as any);
  const scopePills = ([{ id: 'all', label: 'All' }, { id: 'rooms', label: 'Rooms' }, { id: 'whole', label: 'Whole Apts' }] as Array<{ id: 'all' | 'rooms' | 'whole'; label: string }>)
    .filter((pill) => !(wholeOrGroupOnly && pill.id !== 'whole'));
  // CTO-159: group cards/rails are hidden for solo whole-apartment renters (live, from AuthContext user).
  const canUseGroups = !!authUser && canAccessRoute(viewerRole, 'WebGroups') && (viewerRole !== 'renter' || shouldShowGroupFeatures(authUser));
  const canUseSavedSearches = !!authUser && canAccessRoute(viewerRole, 'WebSavedSearches');
  const [myGroupId, setMyGroupId] = useState<string | null>(null);
  const [shortlistedIds, setShortlistedIds] = useState<Set<string>>(new Set());
  // Pass 19: listings the viewer personally added (only those can be removed by the viewer).
  const [myShortlistedIds, setMyShortlistedIds] = useState<Set<string>>(new Set());
  const [shortlistBusyIds, setShortlistBusyIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!groupSeeker || !authUser?.id) { setMyGroupId(null); setShortlistedIds(new Set()); setMyShortlistedIds(new Set()); return; }
    let alive = true;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const loadGroup = (attempt: number) => {
      getMyGroups(authUser.id).then((gs: any[]) => {
        if (!alive) return;
        if (Array.isArray(gs) && gs[0]?.id) setMyGroupId(gs[0].id);
        else { setMyGroupId(null); setShortlistedIds(new Set()); setMyShortlistedIds(new Set()); }
      }).catch(() => {
        if (!alive) return;
        // Preserve existing myGroupId on transient 504/network errors and retry once.
        if (attempt < 1) {
          retryTimer = setTimeout(() => loadGroup(attempt + 1), 1200);
        }
      });
    };
    loadGroup(0);
    return () => {
      alive = false;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [groupSeeker, authUser?.id]);
  useEffect(() => {
    if (!myGroupId || !authUser?.id) { setShortlistedIds(new Set()); setMyShortlistedIds(new Set()); return; }
    let alive = true;
    getGroupVotes(myGroupId, authUser.id).then((tallies) => {
      if (!alive) return;
      // Pass 19: aggregate by group_id so joined members see places their group shortlisted, not only their own.
      const { group, mine } = groupShortlistFromTallies(tallies);
      setShortlistedIds(group);
      setMyShortlistedIds(mine);
    }).catch((e: any) => {
      if (alive) notify(e?.message ? `Could not load group shortlist: ${e.message}` : 'Could not load group shortlist.');
    });
    return () => { alive = false; };
  }, [myGroupId, authUser?.id]);
  const toggleGroupShortlist = useCallback(async (listingId: string) => {
    if (!myGroupId || !authUser?.id) {
      notify('Create or join a group first to shortlist apartments.');
      return;
    }
    if (shortlistBusyIds.has(listingId)) return;
    if (shortlistedIds.has(listingId) && !myShortlistedIds.has(listingId)) {
      notify('Already on your group shortlist (added by a group member).');
      return;
    }
    const removing = myShortlistedIds.has(listingId);
    setShortlistBusyIds((prev) => new Set(prev).add(listingId));
    try {
      await setGroupVote(myGroupId, listingId, authUser.id, removing ? null : 'yes');
      setShortlistedIds((prev) => {
        const next = new Set(prev);
        if (removing) next.delete(listingId);
        else next.add(listingId);
        return next;
      });
      setMyShortlistedIds((prev) => {
        const next = new Set(prev);
        if (removing) next.delete(listingId);
        else next.add(listingId);
        return next;
      });
      notify(removing ? 'Removed from your group shortlist' : 'Added to your group shortlist');
    } catch (e: any) {
      notify(e?.message ? `Could not update group shortlist: ${e.message}` : 'Could not update group shortlist right now.');
    } finally {
      setShortlistBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(listingId);
        return next;
      });
    }
  }, [myGroupId, authUser?.id, shortlistedIds, shortlistBusyIds]);
  const onSearchChange = (text: string) => {
    setSearch(text);
    // Pass 19: clearing the search box also drops ?q=… (sidebar neighborhood links) from the route and URL.
    if (!text.trim()) {
      try { if ((route.params as any)?.q !== undefined) nav.setParams?.({ q: undefined }); } catch { /* no-op */ }
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        try {
          const url = new URL(window.location.href);
          if (url.searchParams.has('q')) {
            url.searchParams.delete('q');
            window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
          }
        } catch { /* no-op */ }
      }
    }
    const named = cityNamedInSearch(text);
    if (named) setManualBrowseCity(named);
    else if (citySearchRef.current) setManualBrowseCity(undefined); // edited away from the city name: back to the default
    if (named) citySearchRef.current = true;
    else if (!text.trim()) citySearchRef.current = false;
  };
  const citySearchRef = React.useRef(false);
  // Persisted between visits via localStorage.
  const [activeQuick, setActiveQuick] = useState<string[]>(() =>
    readStoredJson<string[]>(STORAGE_KEYS.exploreQuickFilters, []),
  );
  const [activeType, setActiveType] = useState<string | null>(() =>
    readStoredJson<string | null>(STORAGE_KEYS.exploreTypeFilter, null),
  );
  const { saved, isSaved, toggle: toggleSavedAsync, reload: reloadSaved } = useSavedListings();
  const [advanced, setAdvanced] = useState<ExploreAdvancedFilters>(() =>
    sanitizeAdvanced(readStoredJson<any>(STORAGE_KEYS.exploreAdvancedFilters, DEFAULT_ADVANCED_FILTERS)),
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mapZoom, setMapZoom] = useState(3);
  const { user } = useAuth();
  const { listings, state: loadState, error: loadError, reload } = useWebListings({ excludeHostId: (user as any)?.id ?? null });
  const myTransit = useMyTransit();
  const myFit = useMyApartmentFit();
  const ownName = ownNameParts(user);
  const initials = safeInitials([ownName.first, ownName.last].filter(Boolean).join(' ') || 'U').replace('?', 'U');

  useEffect(() => { writeStoredJson(STORAGE_KEYS.exploreQuickFilters, activeQuick); }, [activeQuick]);
  useEffect(() => { writeStoredJson(STORAGE_KEYS.exploreTypeFilter, activeType); }, [activeType]);
  useEffect(() => { writeStoredJson(STORAGE_KEYS.exploreAdvancedFilters, advanced); }, [advanced]);

  // Filters inherit the renter's saved budget when they have not set a price filter themselves.
  const budgetInherited = React.useRef(false);
  useEffect(() => {
    if (budgetInherited.current || !user?.id) return;
    budgetInherited.current = true;
    const stored = readStoredJson<any>(STORAGE_KEYS.exploreAdvancedFilters, null);
    if (stored && (stored.minPrice != null || stored.maxPrice != null)) return;
    (async () => {
      try {
        const me: any = await getMyProfile(user.id);
        const pr = me?.profile || {};
        const max = Number(pr.budget_max);
        const min = Number(pr.budget_min);
        if (pr.budget_no_limit === true || !Number.isFinite(max) || max <= 0 || max >= 10001) return;
        setAdvanced((cur) => (cur.minPrice != null || cur.maxPrice != null ? cur : { ...cur, maxPrice: Math.round(max), minPrice: Number.isFinite(min) && min > 0 ? Math.round(min) : cur.minPrice }));
      } catch { /* filters stay at the clean default (any price) */ }
    })();
  }, [user?.id]);

  // Re-sync saved listings on focus so removing a heart from the Saved page
  // (or another tab) is reflected here.
  useFocusEffect(
    useCallback(() => { reloadSaved(); }, [reloadSaved]),
  );

  const toggleQuick = (f: string) => {
    if (f === UNDER_2K_LABEL) {
      const turningOff = activeQuick.includes(UNDER_2K_LABEL);
      setActiveQuick((arr) => toggleUnder2kChip(arr));
      if (turningOff) {
        setAdvanced((a) => (a.maxPrice != null && a.maxPrice < 2000 ? { ...a, maxPrice: null } : a));
      }
      return;
    }
    setActiveQuick((arr) => (arr.includes(f) ? arr.filter((x) => x !== f) : [...arr, f]));
  };
  const toggleSaved = (id: string) => {
    if (!user?.id) {
      notify('Sign up to save rooms and unlock roommate swiping.');
      try { nav.navigate('WebSignUp' as any); } catch { /* no-op */ }
      return;
    }
    toggleSavedAsync(id);
  };

  const clearAllAdvanced = () => {
    setAdvanced(DEFAULT_ADVANCED_FILTERS);
    setActiveQuick((arr) => arr.filter((x) => x !== UNDER_2K_LABEL));
  };

  const buildSavedFilters = useCallback((): SavedSearchFilters => {
    const f: SavedSearchFilters = {};
    if (advanced.minPrice != null) f.minPrice = advanced.minPrice;
    const effMax = effectiveExploreMaxPrice(advanced.maxPrice, activeQuick);
    if (effMax != null) f.maxPrice = effMax;
    const bedMap: Record<string, number | undefined> = { '1': 1, '2': 2, '3+': 3 };
    if (advanced.beds && bedMap[advanced.beds] != null) f.minBedrooms = bedMap[advanced.beds];
    if (advanced.beds === 'studio') f.minBedrooms = 0;
    const amenitySet = new Set<string>(advanced.amenities);
    if (activeQuick.includes('Pet Friendly')) amenitySet.add('Pet Friendly');
    if (activeQuick.includes('No Fee')) amenitySet.add('No Fee');
    if (amenitySet.size) f.amenities = Array.from(amenitySet);
    if (activeQuick.includes('Pet Friendly')) f.petFriendly = true;
    if (activeQuick.includes('No Fee')) f.noFee = true;
    if (activeQuick.includes('Available Now')) f.availableNow = true;
    if (activeType) f.listingTypes = [activeType];
    const trimmed = search.trim();
    if (trimmed) f.neighborhood = trimmed;
    return f;
  }, [advanced, activeQuick, activeType, search]);

  useEffect(() => {
    if (!savedSearchId) return;
    let cancelled = false;
    (async () => {
      try {
        const row = await getSavedSearchById(savedSearchId);
        if (cancelled) return;
        if (!row) {
          notify('Saved search not found or no access');
          return;
        }
        const next = applySavedFilters(row.filters || {});
        setAdvanced(next.advanced);
        setActiveQuick(next.quick);
        setActiveType(next.type);
        setSearch(next.search);
        notify(`Filters applied from "${row.name}"`);
      } catch (e: any) {
        notify(e?.message || 'Could not load that saved search');
      } finally {
        if (!cancelled) {
          try { nav.setParams({ savedSearchId: undefined } as any); } catch { /* no-op */ }
        }
      }
    })();
    return () => { cancelled = true; };
  }, [savedSearchId, nav]);

  const [savingSearch, setSavingSearch] = useState(false);
  const onSaveSearch = useCallback(async () => {
    if (!user?.id) {
      notify('Sign in to save searches');
      try { nav.navigate('Login' as any); } catch { /* no-op */ }
      return;
    }
    const filters = buildSavedFilters();
    const defaultName = generateSearchName(filters);
    const name = await promptAction('Name this search', defaultName);
    if (name === null) return;
    const finalName = name.trim() || defaultName;
    setSavingSearch(true);
    try {
      await createSavedSearch(user.id, finalName, filters, 'daily', true);
      notify('Search saved');
      try { nav.navigate('WebSavedSearches' as any); } catch { /* no-op */ }
    } catch (e: any) {
      notify(e?.message || 'Could not save search');
    } finally {
      setSavingSearch(false);
    }
  }, [user?.id, buildSavedFilters, nav]);

  const activeFilterChips = useMemo(() => {
    const chips: { key: string; label: string; remove: () => void }[] = [];
    const priceLabel = formatExplorePriceChip(advanced.minPrice, advanced.maxPrice, activeQuick);
    if (priceLabel) {
      chips.push({
        key: 'price',
        label: priceLabel,
        remove: () => {
          setAdvanced((a) => ({ ...a, minPrice: null, maxPrice: null }));
          setActiveQuick((arr) => arr.filter((x) => x !== UNDER_2K_LABEL));
        },
      });
    }
    if (advanced.beds !== 'any') {
      const opt = BED_OPTIONS.find((o) => o.value === advanced.beds);
      const label = opt ? opt.label : String(advanced.beds);
      chips.push({ key: 'beds', label, remove: () => setAdvanced((a) => ({ ...a, beds: 'any' })) });
    }
    if (advanced.lease?.length) {
      const label = advanced.lease.map((t) => LEASE_TERM_OPTIONS.find((o) => o.value === t)?.label ?? t).join(' / ');
      chips.push({ key: 'lease', label: 'Lease: ' + label, remove: () => setAdvanced((a) => ({ ...a, lease: [] })) });
    }
    advanced.amenities.forEach((a) => {
      chips.push({
        key: `am:${a}`,
        label: a,
        remove: () => setAdvanced((cur) => ({ ...cur, amenities: cur.amenities.filter((x) => x !== a) })),
      });
    });
    return chips;
  }, [advanced, activeQuick]);

  // "Under N min commute" only appears for renters who told us where they work/study (private; the destination never leaves their device).
  const commuteLabel = myTransit.dest && myTransit.maxCommuteMin ? `Under ${myTransit.maxCommuteMin} min commute` : null;
  const quickFilters = commuteLabel ? [...QUICK_FILTERS, commuteLabel] : QUICK_FILTERS;
  const filteredListings = useMemo(() => {
    let list = wholeOrGroupOnly ? listings.filter((l) => isWholeUnit(l as any) || l.type === 'Entire Unit' || /entire|whole|studio/i.test(l.meta || '')) : listings;
    const cardOf = (l: WebListing) => transitForCard({ lat: l.lat, lng: l.lng, neighborhood: l.transitNeighborhood, transitInfo: l.transitInfo }, myTransit);
    if (commuteLabel && activeQuick.includes(commuteLabel)) {
      // Drops only listings we can say are over the limit; a listing without a location is not hidden.
      list = list.filter((l) => { const m = cardOf(l).commuteMin; return m == null || m <= (myTransit.maxCommuteMin as number); });
    }
    if (tab === 'foryou' && myFit.enabled) {
      // Sorted by the renter's own apartment fit (never hides a listing): scored places first, best fit first; stable for ties.
      const key = (l: WebListing) => { const f = myFit.fitFor(l); return f?.status === 'ok' ? f.score : f?.status === 'need_data' ? -1 : -2; };
      list = [...list].sort((a, b) => key(b) - key(a));
    } else if (tab === 'foryou' && myTransit.any) {
      // Transit is up to 25 of the 100 points of fit, only for what the renter answered; stable sort keeps the existing order for ties.
      const share = (l: WebListing) => { const f = cardOf(l).fit; return f.maxPoints ? f.earned / f.maxPoints : 0.5; };
      list = [...list].sort((a, b) => share(b) - share(a));
    }
    if (tab === 'saved') list = list.filter((l) => saved.includes(l.id));
    // For You shows every listing with live boosts first (was: only is_featured, a column that doesn't exist).
    const q = search.trim().toLowerCase();
    const searchedCity = cityNamedInSearch(search);
    const searchedArea = cityAreaForSearch(search);
    if (searchedArea) {
      list = list.filter((l) => recordInBrowseCity(l.city, searchedArea.market.listingCity) && listingInCityArea(searchedArea, l));
    } else if (searchedCity) {
      // A typed city scopes by the listing's city (neighborhood text rarely contains the city name).
      list = list.filter((l) => recordInBrowseCity(l.city, searchedCity));
    } else {
      if (browseCity) list = list.filter((l) => recordInBrowseCity(l.city, browseCity));
      if (q) list = list.filter((l) => l.neighborhood.toLowerCase().includes(q) || l.meta.toLowerCase().includes(q) || l.price.toLowerCase().includes(q) || matchesNeighborhoodAlias(q, l.neighborhood));
    }
    if (activeQuick.includes('Pet Friendly')) {
      list = list.filter((l) => isPetFriendly(l.amenityIds, l.petPolicy));
    }
    if (activeQuick.includes('No Fee')) {
      list = list.filter((l) => l.amenityIds.includes('no_fee'));
    }
    if (activeQuick.includes('Available Now')) {
      list = list.filter((l) => {
        if (!l.availableDate) return true;
        const t = new Date(l.availableDate).setHours(0, 0, 0, 0);
        return !Number.isNaN(t) && t <= new Date().setHours(0, 0, 0, 0);
      });
    }
    if (activeType) list = list.filter((l) => l.type === activeType);
    // D3 review fix: Discover hub pills "Rooms" / "Whole Apts" scope the grid without touching the saved type filter.
    const isWholeListing = (l: WebListing) => isWholeUnit(l as any) || l.type === 'Entire Unit' || /entire|whole|studio/i.test(l.meta || '');
    if (effectiveHubScope === 'whole') list = list.filter(isWholeListing);
    else if (effectiveHubScope === 'rooms') list = list.filter((l) => !isWholeListing(l));
    // Rooms for rent: a listing priced room by room matches when ANY open room is inside the budget (not the total or average).
    // Effective max is min(userMax, 1999) when "Under $2k" is ON (strictly < $2,000) and userMax when OFF.
    const effectiveMax = effectiveExploreMaxPrice(advanced.maxPrice, activeQuick);
    if (advanced.minPrice != null || effectiveMax != null) {
      list = list.filter((l) => (l.rooms && l.rooms.length
        ? anyRoomInBudget(l.rooms, advanced.minPrice, effectiveMax)
        : l.rent > 0 && (advanced.minPrice == null || l.rent >= advanced.minPrice) && (effectiveMax == null || l.rent <= effectiveMax)));
    }
    if (advanced.lease?.length) {
      // Hides only listings that clearly offer none of the wanted lengths; a listing with no lease info stays.
      list = list.filter((l) => listingPassesLeaseFilter({ leaseTermsOffered: l.leaseTermsOffered, leaseTerm: l.leaseTerm }, advanced.lease!));
    }
    if (advanced.beds !== 'any') {
      list = list.filter((l) => {
        if (advanced.beds === '3+') return l.beds === '3+';
        return l.beds === advanced.beds;
      });
    }
    if (advanced.amenities.length > 0) {
      list = list.filter((l) => advanced.amenities.every((a) => l.amenities.includes(a)));
    }
    if (tab === 'all' && passedIds.length > 0) {
      const hidden = new Set(passedIds);
      list = list.filter((l) => !hidden.has(l.id));
    }
    if (compactMobile && mobileHood) list = list.filter((l) => (l.neighborhood || '').toLowerCase() === mobileHood.toLowerCase());
    if (compactMobile && mobileRoomType) list = list.filter((l) => l.type === mobileRoomType);
    if (compactMobile && mobileMoveIn !== 'any' && mobileMoveIn !== 'flex') {
      const month = mobileMoveIn === 'jan' ? 0 : 1;
      list = list.filter((l) => {
        if (!l.availableDate) return true;
        const d = new Date(l.availableDate);
        if (Number.isNaN(d.getTime())) return true;
        return d.getMonth() <= month || d.getFullYear() < 2027;
      });
    }
    if (compactMobile && mobileCommute !== 'any') {
      const cap = mobileCommute === '30' ? 30 : 45;
      list = list.filter((l) => {
        const m = transitForCard({ lat: l.lat, lng: l.lng, neighborhood: l.transitNeighborhood, transitInfo: l.transitInfo }, myTransit).commuteMin;
        return m == null || m <= cap;
      });
    }
    return orderBoostedFirst(list, (l) => !!l.boosted);
  }, [listings, tab, saved, search, activeQuick, activeType, advanced, myTransit, commuteLabel, myFit, browseCity, passedIds, effectiveHubScope, compactMobile, mobileHood, mobileMoveIn, mobileCommute, mobileRoomType]);

  // Explore "Sorted by Fit" (CTO-61): 5 renter-controlled neutral inputs; reorders, never hides.
  const [fitSortOn, setFitSortOn] = useState(false);
  const [sortMode, setSortMode] = useState<'default' | 'price_asc' | 'price_desc' | 'newest'>('default');
  const parsePriceNum = (l: WebListing) => {
    const n = Number(String(l.price || '').replace(/[^0-9.]/g, ''));
    return Number.isFinite(n) && n > 0 ? n : Number.MAX_SAFE_INTEGER;
  };
  const [fitInputs, setFitInputs] = useState<SortedByFitInputs>({ budgetMax: null });
  useEffect(() => {
    if (!user?.id) return;
    fetchMyProfileRowForFit().then(({ data }) => {
      setFitInputs((cur) => ({ ...sortedByFitInputsFromProfile(data, { maxCommuteMin: myTransit.maxCommuteMin ?? null }), weights: cur.weights }));
    }).catch(() => undefined);
  }, [user?.id, myTransit.maxCommuteMin]);
  useEffect(() => {
    if ((route.params as any)?.piSortByFit) setFitSortOn(true);
  }, [(route.params as any)?.piSortByFit]);
  const fitRanked = useMemo(() => {
    if (!fitSortOn) return null;
    return sortListingsByFit(filteredListings, fitInputs, (l) => ({
      id: l.id,
      rent: l.rent ?? null,
      roomType: l.type === 'Entire Unit' ? 'entire' : l.type === 'Shared Room' ? 'shared' : l.type === 'Private Room' ? 'private' : null,
      listingType: null,
      bedrooms: l.beds === 'studio' ? 0 : l.beds === '3+' ? 3 : l.beds ? Number(l.beds) : null,
      availableDate: l.availableDate ?? null,
      amenities: l.amenityIds ?? l.amenities ?? null,
      commuteMin: transitForCard({ lat: l.lat, lng: l.lng, neighborhood: l.transitNeighborhood, transitInfo: l.transitInfo }, myTransit).commuteMin ?? null,
    }));
  }, [fitSortOn, filteredListings, fitInputs, myTransit]);
  const fitReasonById = useMemo(() => new Map((fitRanked ?? []).map((r) => [r.item.id, r])), [fitRanked]);
  const displayListings = useMemo(() => {
    if (fitRanked) return fitRanked.map((r) => r.item);
    if (sortMode === 'price_asc') return [...filteredListings].sort((a, b) => parsePriceNum(a) - parsePriceNum(b));
    if (sortMode === 'price_desc') return [...filteredListings].sort((a, b) => (parsePriceNum(b) === Number.MAX_SAFE_INTEGER ? -1 : parsePriceNum(b)) - (parsePriceNum(a) === Number.MAX_SAFE_INTEGER ? -1 : parsePriceNum(a)));
    return filteredListings;
  }, [fitRanked, filteredListings, sortMode]);

  const advancedCount = countAdvanced(advanced);
  const mobileFilterCount = advancedCount + activeQuick.length + (activeType ? 1 : 0) + (tab === 'saved' ? 1 : 0);

  const mapPins = useMemo(
    () => displayListings.slice(0, PIN_POSITIONS.length).map((l, i) => ({ ...PIN_POSITIONS[i], label: l.price.replace('/mo', '') })),
    [filteredListings],
  );

  // CTO-64: "View on map" from a listing passes focusListingId; center the map on that listing.
  const focusListingId: string | undefined = (route.params as any)?.focusListingId;
  const focusCenter = useMemo(() => {
    if (!focusListingId) return undefined;
    const l: any = (listings as any[]).find((x: any) => x.id === focusListingId)
      ?? (filteredListings as any[]).find((x: any) => x.id === focusListingId);
    return l && typeof l.lat === 'number' && typeof l.lng === 'number' ? { lat: l.lat, lng: l.lng } : undefined;
  }, [focusListingId, filteredListings, listings]);

  const realMapPins = useMemo(
    () => {
      const pins: Array<{ id: string; lat: number; lng: number; label: string; onPress: () => void; focused?: boolean; popup?: string }> = displayListings
        .filter((l) => l.lat != null && l.lng != null && Number.isFinite(Number(l.lat)) && Number.isFinite(Number(l.lng)) && !(Number(l.lat) === 0 && Number(l.lng) === 0))
        .map((l) => ({
          id: l.id,
          lat: Number(l.lat),
          lng: Number(l.lng),
          label: l.price.replace('/mo', ''),
          onPress: () => onCardPress(l.id),
        }));
      // Pass 19: always show the focused listing ("View on map") with a highlighted pin + label, even if filters hide it.
      if (focusListingId) {
        const f: any = (listings as any[]).find((x: any) => x.id === focusListingId);
        if (f && typeof f.lat === 'number' && typeof f.lng === 'number' && !pins.some((p) => p.id === f.id)) {
          pins.push({ id: f.id, lat: f.lat, lng: f.lng, label: String(f.price || '').replace('/mo', ''), onPress: () => onCardPress(f.id) });
        }
        return pins.map((p) => {
          if (p.id !== focusListingId) return p;
          const l: any = (listings as any[]).find((x: any) => x.id === p.id) ?? {};
          const popup = [l.title || l.neighborhood, l.price].filter(Boolean).join(' · ');
          return { ...p, focused: true, popup };
        });
      }
      return pins;
    },
    [displayListings, focusListingId, listings],
  );

  useEffect(() => {
    if (!authUser?.id) {
      setInterestedIds(new Set());
      return;
    }
    let cancelled = false;
    fetchMyInterestedListingIds(authUser.id).then((ids) => {
      if (!cancelled) setInterestedIds(ids);
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [authUser?.id]);

  const onCardPress = (id: string) => {
    try { nav.navigate('WebListingDetail' as any, { listingId: id }); } catch {}
  };

  const handleCardInterest = async (l: WebListing, superInterest: boolean) => {
    if (!authUser?.id) {
      // Option H1 browse-before-signup: high-intent actions prompt a free account instead of silently doing nothing.
      notify(superInterest ? 'Create a free account to send a Super Interest to this host.' : 'Create a free account to tell this host you are interested.');
      try { nav.navigate('WebSignUp' as any); } catch { /* no-op */ }
      return;
    }
    const already = interestedIds.has(l.id);
    if (!superInterest && already) {
      onCardPress(l.id);
      return;
    }
    const baseCount = interestCountOverrides[l.id] ?? l.interestCount ?? 0;
    // Optimistically mark Interested ✓ and increment count if not already interested
    if (!already) {
      setInterestedIds((prev) => {
        const next = new Set(prev);
        next.add(l.id);
        return next;
      });
      setInterestCountOverrides((prev) => ({
        ...prev,
        [l.id]: optimisticInterestCount(baseCount, false),
      }));
    }
    if (!l.hostId) {
      onCardPress(l.id);
      return;
    }
    const res = await sendListingInterest({
      renterId: authUser.id,
      hostId: l.hostId,
      listingId: l.id,
      listingTitle: l.title || l.neighborhood,
      superInterest,
    });
    if (!res.ok) {
      // Revert optimistic state on failure
      if (!already) {
        setInterestedIds((prev) => {
          const next = new Set(prev);
          next.delete(l.id);
          return next;
        });
        setInterestCountOverrides((prev) => {
          const copy = { ...prev };
          delete copy[l.id];
          return copy;
        });
      }
      notify(res.message || 'Could not send interest right now.');
      return;
    }
    notify(superInterest ? 'Super Interest sent!' : 'Interest sent to host!');
  };
  const openFilters = () => setFiltersOpen(true);
  const openAi = () => nav.navigate('WebAIAssistant' as any);
  // Pass 19: rail prompts open Pi with the prompt prefilled in the composer (never auto-sent).
  const openAiWithPrompt = (label: string) => {
    try { nav.navigate('WebAIAssistant' as any, piPrefillParams(label === 'Draft intro note' ? PI_DRAFT_INTRO_PROMPT : label)); } catch { /* no-op */ }
  };
  const openNotifications = () => nav.navigate('WebNotifications' as any);
  const openProfile = () => nav.navigate('WebProfile' as any);

  const mapToggle = (
    <Pressable
      onPress={() => setMapOpen((v) => !v)}
      accessibilityRole="button"
      accessibilityLabel={mapOpen ? 'Show list view' : 'Show map view'}
      accessibilityState={{ selected: mapOpen }}
      testID="places-map-toggle"
      style={[s.mapToggle, mapOpen && s.mapToggleOn]}
    >
      <Feather name={mapOpen ? 'list' : 'map'} size={16} color="#111111" />
      <Text style={s.mapToggleText}>{placesMapToggleLabel(mapOpen)}</Text>
    </Pressable>
  );

  const Wrap: React.ComponentType<any> = embedded ? React.Fragment : WebPage;
  return (
    <Wrap>
    <StandaloneMobileScroll enabled={standaloneMobileFlow}>
    {compactMobile ? null : (
    <MoveBasicsNudge onPress={() => nav.navigate('WebProfileQuestionnaire' as any, { section: 'move' } as any)}
      colors={{ ink: C.ink, muted: C.ink3, primary: C.primary, onPrimary: C.onPrimary }} />
    )}
    <View style={[s.layout, !showMap && { flexDirection: showMarketRail ? 'row' : 'column' }, flowLayout && s.layoutFlow]}>
      <View style={[
        showMap
          ? { width: width >= 1400 ? 560 : 480, flexGrow: 0, flexShrink: 0, flexBasis: width >= 1400 ? 560 : 480, borderRightWidth: 1, borderRightColor: C.lineLight }
          : flowLayout ? { flexGrow: 0, flexShrink: 0, width: '100%' } : { flex: 1, width: '100%' },
      ]}>
        {compactMobile ? null : (
        <View style={[s.topBar, isNarrow && { paddingHorizontal: 14, paddingTop: compactMobile ? 10 : 14, paddingBottom: compactMobile ? 8 : 12 }]}>
          <View style={{ flex: 1, minWidth: 0, paddingRight: 8 }}>
            {compactMobile ? null : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 2 }}>
              <Feather name="map-pin" size={12} color={C.primary} />
              <Text style={s.locText} testID="explore-browse-city">{search.trim() ? exploreLocationLabel(search, user) : browseCity ? `${browseCity === 'New York' ? 'New York, NY' : browseCity}` : 'All locations'}</Text>
            </View>
            )}
            <Text style={s.title}>{embedded ? (hubScope === 'whole' ? 'Whole Apartments' : wholeOrGroupOnly ? 'Apartments' : 'Places') : 'Explore'}</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            {mapToggle}
            <Pressable style={s.iconBtn} onPress={openNotifications}><Feather name="bell" size={18} color={C.ink2} /></Pressable>
            <Pressable onPress={openProfile}><Avatar initials={initials} size={36} /></Pressable>
          </View>
        </View>

        )}

        {compactMobile ? (
          <View testID="mobile-discover-chrome" style={{ backgroundColor: MD.canvas }}>
            <MobileDiscoverFilterStrip
              count={mobileFilterCount + (mobileHood ? 1 : 0) + (mobileMoveIn !== 'any' ? 1 : 0) + (mobileCommute !== 'any' ? 1 : 0) + (mobileRoomType ? 1 : 0)}
              onOpenFilters={openFilters}
              pinned={mapToggle}
              chips={[
                // Signed-out visitors have no top-bar search, so an active ?q= filter is shown here and can be cleared.
                ...(!authUser && search.trim()
                  ? [{ key: 'active-search', label: search.trim() + ' ×', active: true, plain: true, onPress: () => { setMobileDiscoverSearch(''); onSearchChange(''); } }]
                  : []),
                // CTO-168 (Errol): All / Rooms / Whole Apts first, right next to Filters. Whole-apartment / group seekers only see Whole Apts.
                ...scopePills
                  .map((pill) => ({ key: 'scope-' + pill.id, label: pill.label, active: effectiveHubScope === pill.id, plain: true, onPress: () => setStandaloneScope(pill.id) })),
                { key: 'neighborhood', label: mobileHood || 'Neighborhood', active: !!mobileHood, onPress: openFilters },
                { key: 'budget', label: 'Budget', active: advanced.minPrice != null || (advanced.maxPrice != null && advanced.maxPrice < BUDGET_NO_LIMIT), onPress: openFilters },
                { key: 'movein', label: mobileMoveIn === 'any' ? 'Move-in' : mobileMoveIn === 'jan' ? 'Jan 1' : mobileMoveIn === 'feb' ? 'Feb 1' : 'Flexible', active: mobileMoveIn !== 'any', onPress: openFilters },
              ]}
            />
          </View>
        ) : null}
        {compactMobile ? null : (
        <View style={[s.search, isNarrow && { paddingHorizontal: 14, paddingVertical: compactMobile ? 8 : 12 }]}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap', width: '100%', maxWidth: '100%' }}>
            <TextInput
              placeholder={compactMobile ? "Search NYC rooms" : isNarrow ? "Search NYC" : "Search neighborhoods or areas"}
              placeholderTextColor={C.ink4}
              value={search}
              onChangeText={onSearchChange}
              style={[s.input, isNarrow && s.inputNarrow, compactMobile && s.inputCompact]}
            />
            <Pressable
              style={[s.outlineBtn, (compactMobile ? mobileFilterCount : advancedCount) > 0 && s.outlineBtnActive]}
              onPress={openFilters}
              accessibilityLabel="Open filters"
            >
              <Feather name="sliders" size={14} color={(compactMobile ? mobileFilterCount : advancedCount) > 0 ? C.primaryText : C.ink2} />
              <Text style={[s.outlineBtnText, (compactMobile ? mobileFilterCount : advancedCount) > 0 && { color: C.primaryText }]}>Filters</Text>
              {(compactMobile ? mobileFilterCount : advancedCount) > 0 ? (
                <View style={s.filterCountPill}><Text style={s.filterCountPillText}>{compactMobile ? mobileFilterCount : advancedCount}</Text></View>
              ) : null}
            </Pressable>
            {compactMobile ? null : (
            <Pressable style={s.primaryBtn} onPress={openAi}>
              <Feather name="cpu" size={14} color="#111111" />
              <Text style={s.primaryBtnText}>Ask Pi</Text>
            </Pressable>
            )}
          </View>
          {compactMobile ? null : (
          <>
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
            {scopePills.map((pill) => (
              <Chip key={pill.id} active={effectiveHubScope === pill.id} onPress={() => setStandaloneScope(pill.id)}>{pill.label}</Chip>
            ))}
            {quickFilters.map((f) => (
              <Chip key={f} active={activeQuick.includes(f)} onPress={() => toggleQuick(f)}>{f}</Chip>
            ))}
            <Chip dashed onPress={openFilters}>+ Add</Chip>
          </View>
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
            {(wholeOrGroupOnly || hubScope === 'whole' ? TYPE_FILTERS.filter((t) => t === 'Entire Unit') : TYPE_FILTERS).map((f) => (
              <Chip key={f} active={activeType === f} onPress={() => setActiveType((cur) => (cur === f ? null : f))}>{f}</Chip>
            ))}
          </View>
          </>
          )}
          {!embedded && compactMobile ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.scopePills} testID="explore-mobile-scope-pills">
            {([
              { id: 'all', label: 'All' },
              { id: 'rooms', label: 'Rooms' },
              { id: 'whole', label: 'Whole Apts' },
            ] as const).filter((pill) => !(wholeOrGroupOnly && pill.id === 'rooms')).map((pill) => {
              const on = standaloneScope === pill.id;
              return (
                <Pressable key={pill.id} onPress={() => setStandaloneScope(pill.id)} accessibilityRole="button" accessibilityState={{ selected: on }} testID={'explore-scope-' + pill.id} style={[s.scopePill, on && s.scopePillOn]}>
                  <Text style={[s.scopePillText, on && s.scopePillTextOn]}>{pill.label}</Text>
                </Pressable>
              );
            })}
            {canUseGroups ? (
              <Pressable onPress={() => { try { nav.navigate('WebGroups'); } catch { /* no-op */ } }} accessibilityRole="button" testID="explore-scope-groups" style={s.scopePill}>
                <Text style={s.scopePillText}>Groups</Text>
              </Pressable>
            ) : null}
            {/* Solo whole-apartment / group renters and non-renters never see Roommates (same gate as Discover hub). */}
            {!wholeOrGroupOnly && canAccessRoute(viewerRole, 'WebRoommates') ? (
            <Pressable onPress={() => { try { nav.navigate('Discover', { tab: 'roommates' }); } catch { try { nav.navigate('Roommates'); } catch { /* no-op */ } } }} accessibilityRole="button" testID="explore-scope-roommates" style={s.scopePill}>
              <Text style={s.scopePillText}>Roommates</Text>
            </Pressable>
            ) : null}
          </ScrollView>
          ) : null}
        </View>

        )}
        {compactMobile ? null : (
        <View style={s.tabsRow}>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {(['all', 'saved'] as const).map((t) => (
              <Pressable key={t} style={[s.tab, tab === t && s.tabActive]} onPress={() => setTab(t)}>
                <Text style={[s.tabText, tab === t && s.tabTextActive]}>{t === 'all' ? 'All' : t === 'saved' ? 'Saved' : 'For you'}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={{ fontSize: 14, color: C.ink3 }}>
            {loadState === 'loading' ? 'Loading…' : `${filteredListings.length} ${filteredListings.length === 1 ? 'result' : 'results'}`}
          </Text>
        </View>
        )}

        {!compactMobile && (activeFilterChips.length > 0 || activeQuick.length > 0 || activeType || search.trim()) ? (
          <View style={s.activeChipsRow}>
            {activeFilterChips.length > 0 ? (
              <>
                <Text style={s.activeChipsLabel}>Active:</Text>
                <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {activeFilterChips.map((c) => (
                    <Pressable
                      key={c.key}
                      onPress={c.remove}
                      accessibilityLabel={`Remove ${c.label} filter`}
                      style={s.activeChip}
                    >
                      <Text style={s.activeChipText}>{c.label}</Text>
                      <Feather name="x" size={12} color={C.primaryDark} />
                    </Pressable>
                  ))}
                </View>
              </>
            ) : <View style={{ flex: 1 }} />}
            <Pressable
              onPress={onSaveSearch}
              disabled={savingSearch}
              accessibilityLabel="Save this search"
              style={s.saveSearchBtn}
            >
              <Feather name="bookmark" size={12} color={C.primaryDark} />
              <Text style={s.saveSearchText}>{savingSearch ? 'Saving…' : 'Save search'}</Text>
            </Pressable>
            {activeFilterChips.length > 0 ? (
              <Pressable onPress={clearAllAdvanced} accessibilityLabel="Clear all filters">
                <Text style={s.clearAllText}>Clear all</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {/* Pass 21: flex:1 + minHeight:0 keeps the listing scroller filling the space above the Discover commute Pi bar,
            so on mobile /explore it never collapses to a sliver at max scroll. */}
        {fullMap ? (
          <View testID="places-map" style={[s.fullMapPane, flowLayout ? { height: Math.max(380, windowHeight - (compactMobile ? 190 : 260)) } : { flex: 1, minHeight: 380 }]}>
            <WebGoogleMap pins={realMapPins} zoom={focusCenter ? 15 : 12} center={focusCenter} fitPins />
          </View>
        ) : (
        <ListingScroll mobileFlow={flowLayout} contentContainerStyle={[s.grid, { gap: 16, justifyContent: 'flex-start' }, isNarrow && s.gridNarrowBottom, compactMobile && { paddingHorizontal: 16, paddingTop: 6, gap: 14 }]}>
          {canUseGroups && !compactMobile ? (
          <View style={s.groupCard} testID="place-with-my-group-card">
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.groupCardTitle}>Place-With-My-Group</Text>
              <Text style={s.groupCardBody}>
                {myGroupId
                  ? groupShortlistCountLabel(shortlistedIds.size)
                  : 'Shortlist places together, then invite friends to shortlist.'}
              </Text>
            </View>
            <Pressable
              onPress={() => { try { nav.navigate(myGroupId ? 'WebMyGroup' : 'WebGroups'); } catch { /* no-op */ } }}
              style={s.groupCardBtn}
              accessibilityRole="button"
              accessibilityLabel={myGroupId ? 'Open Group' : '+ Invite'}
            >
              <Text style={s.groupCardBtnText}>{myGroupId ? 'Open Group' : '+ Invite'}</Text>
            </Pressable>
          </View>
          ) : null}
          {loadState === 'loading' ? (
            <View style={{ padding: 32, alignItems: 'center', width: '100%' }}>
              <ActivityIndicator color={C.primary} />
              <Text style={{ marginTop: 10, fontSize: 14, color: C.ink3 }}>Loading listings…</Text>
            </View>
          ) : loadState === 'error' ? (
            <View style={{ padding: 24, alignItems: 'center', width: '100%' }}>
              <Text style={{ fontSize: 14, color: C.ink2, marginBottom: 10 }}>{loadError && !/failed to fetch|network|typeerror/i.test(String(loadError)) ? loadError : 'Couldn\u2019t load listings. Check your connection and try again.'}</Text>
              <Pressable onPress={reload} style={s.primaryBtn}>
                <Feather name="refresh-cw" size={14} color="#111111" />
                <Text style={s.primaryBtnText}>Try again</Text>
              </Pressable>
            </View>
          ) : filteredListings.length === 0 ? (
            <View style={{ padding: 24, alignItems: 'center', width: '100%' }}>
              <Text style={{ fontSize: 14, color: C.ink3 }}>
                {tab === 'saved'
                  ? 'You haven\u2019t saved any listings yet. Tap Save on a listing to keep it here.'
                  : listings.length === 0
                    ? 'No listings available yet.'
                    : 'No listings match those filters.'}
              </Text>
            </View>
          ) : null}
          {lastPassed && tab === 'all' ? (
            <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 10, marginBottom: 12, borderWidth: 1, borderColor: dc.rule, backgroundColor: dc.surface }}>
              <Text style={{ fontSize: 14, color: dc.ink, flex: 1 }}>Hidden {lastPassed.title}.</Text>
              <Pressable
                onPress={() => { unhideListingForSession(lastPassed.id); setPassedIds((arr) => arr.filter((x) => x !== lastPassed.id)); setLastPassed(null); }}
                accessibilityRole="button"
                accessibilityLabel="Undo pass"
                style={{ paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: dc.rule, borderRadius: 4, backgroundColor: dc.bg }}
              >
                <Text style={{ fontSize: 14, fontWeight: '700', color: dc.ink }}>Undo</Text>
              </Pressable>
            </View>
          ) : null}
          {/* Pass 20: sort header lives in its own full-width row, outside the card flow, so the card grid starts in column 1. */}
          {compactMobile ? null : (
          <View style={s.sortHeader} testID="explore-sort-header">
          <SortedByFitBar
            active={fitSortOn}
            onSelect={(on) => { setFitSortOn(on); if (on) setSortMode('default'); }}
            inputs={fitInputs}
            onChangeInputs={setFitInputs}
            resultCount={displayListings.length}
          />
          {/* Pass 21: say which sort is active so "Newest" never looks selected under a "Sorted by Fit" label. */}
          <Text style={s.sortStatus} testID="explore-sort-status">
            {fitSortOn ? 'Sorted by Fit' : sortMode === 'price_asc' ? 'Sorted by price: low to high' : sortMode === 'price_desc' ? 'Sorted by price: high to low' : 'Sorted by Newest'}
          </Text>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginBottom: 10 }} testID="explore-sort-options">
            {([
              { key: 'default', label: 'Newest' },
              { key: 'price_asc', label: 'Price: Low → High' },
              { key: 'price_desc', label: 'Price: High → Low' },
            ] as const).map((opt) => {
              const on = !fitSortOn && sortMode === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => { setFitSortOn(false); setSortMode(opt.key); }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  testID={'explore-sort-' + opt.key}
                  style={{
                    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999,
                    borderWidth: 1, borderColor: on ? palette.coral : '#E4E6EB',
                    backgroundColor: on ? palette.coral : '#FFFFFF',
                  }}
                >
                  <Text style={{ fontSize: 14, fontWeight: '700', color: '#111111' }}>{opt.label}</Text>
                </Pressable>
              );
            })}
          </View>
          </View>
          )}
          {loadState === 'ready' && displayListings.map((l) => {
            const typeTag = getListingTypeTagLabel(l.type, l.type === 'Entire Unit' || /studio|entire|whole/i.test(l.meta || ''));
            const savedNow = saved.includes(l.id);
            const tInfo = transitForCard({ lat: l.lat, lng: l.lng, neighborhood: l.transitNeighborhood, transitInfo: l.transitInfo }, myTransit);
            const groupEligible = listingEligibleForGroup(l as any);
            return (
              <View key={l.id} style={[s.card, compactMobile ? { width: '100%' } : listingCardWidth(marketCols), { borderWidth: 1, borderColor: '#E5E7EB', backgroundColor: '#FFFFFF' }]} testID={'listing-card-' + l.id}>
                {/* A1 Clean Marketplace: the unit-type tag (and BOOSTED) move from the blank bar above the photo onto the photo as pills. */}
                <Pressable onPress={() => onCardPress(l.id)} accessibilityRole="button" accessibilityLabel={`Open ${l.title || l.neighborhood} ${l.price}`}>
                  <CardPhotoCarousel
                    photos={l.photos}
                    fallbackPhoto={l.photo}
                    style={[s.cardImg, { backgroundColor: LIGHT.surface2 }]}
                    placeholder={<Text style={s.photoPlaceholderText}>Photo</Text>}
                    accessibilityLabel={`Photo of ${l.title || l.neighborhood}`}
                    testID={'card-photos-' + l.id}
                  >
                    <View style={s.cardPhotoTagRow} pointerEvents="none" testID={'card-tag-row-' + l.id}>
                      <ListingTypeTag label={typeTag} variant="photoFrosted" />
                      {l.boosted ? <Text style={s.cardBoostedPill}>BOOSTED</Text> : null}
                    </View>
                    <ApartmentCardPhotoActions
                      listingId={l.id}
                      title={l.title}
                      neighborhood={l.neighborhood}
                      priceLabel={l.price}
                      compact={compactMobile}
                      onHide={() => {
                        hideListingForSession(l.id);
                        setPassedIds((arr) => (arr.includes(l.id) ? arr : [...arr, l.id]));
                        setLastPassed({ id: l.id, title: l.title || l.neighborhood });
                      }}
                      hideTestID={'hide-listing-' + l.id}
                      shareTestID={'share-listing-' + l.id}
                    />
                  </CardPhotoCarousel>
                </Pressable>
                <View style={s.cardBody}>
                  <Pressable onPress={() => onCardPress(l.id)}>
                    {(() => {
                      const perPerson = formatPerPersonSplit({
                        monthlyRent: l.rent,
                        bedroomsNum: l.bedroomsNum,
                        roomType: l.type,
                        roomTypeRaw: l.roomTypeRaw,
                        listingType: l.listingType,
                        perRoomPrice: l.perRoomPrice,
                      });
                      return (
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7 }}>
                          <Text style={s.cardPrice} testID={l.perRoomPrice ? 'card-rooms-from-' + l.id : undefined}>
                            {l.price.replace('/mo', '')}/mo · {l.neighborhood || 'NYC'}
                          </Text>
                          {perPerson ? (
                            <View
                              style={{ backgroundColor: '#FFF0EE', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4, marginLeft: 'auto' as any }}
                              testID={'card-per-person-' + l.id}
                            >
                              <Text style={{ fontSize: 14, fontWeight: '700', color: '#C62F28' }}>{perPerson.label}</Text>
                            </View>
                          ) : null}
                        </View>
                      );
                    })()}
                    {l.title ? <Text style={s.cardTitle} numberOfLines={2} testID={'desktop-card-title-' + l.id}>{l.title}</Text> : null}
                    <Text style={s.cardMeta} numberOfLines={2} testID={'card-title-' + l.id}>
                      {l.rooms && l.rooms.length ? `${roomsOpenText(l.rooms)} · ` : ''}{l.meta || typeTag}
                      {(() => {
                        const label = l.availableDate ? formatAvailableMoveIn(l.availableDate) : null;
                        return label ? <Text testID={'card-movein-' + l.id}>{` · ${label}`}</Text> : null;
                      })()}
                    </Text>
                    {(() => {
                      const metaInput = {
                        monthlyRent: l.rent,
                        depositMode: l.depositMode,
                        securityDeposit: l.securityDeposit,
                        noFee: l.noFee,
                        brokerFee: l.brokerFee,
                        createdAt: l.createdAt,
                        amenities: l.amenities,
                        amenityIds: l.amenityIds,
                        privateBath: l.privateBath,
                        petsAllowed: l.petsAllowed,
                        petPolicy: l.petPolicy,
                        rooms: l.rooms,
                      };
                      const upfront = formatUpfrontCostTag(metaInput);
                      const freshness = formatFreshnessBadge(l.createdAt);
                      const dealbreakers = extractDealbreakers(metaInput, 3);
                      const liveInterestCount = interestCountOverrides[l.id] ?? l.interestCount ?? 0;
                      const rawFacts = listingCardFactChips({ hostLivesIn: l.hostLivesIn, leaseTerm: l.leaseTerm, leaseTermsOffered: l.leaseTermsOffered, propertyType: l.propertyType, amenities: l.amenities, amenityIds: l.amenityIds }, 6);
                      const facts = dedupeFactChips(rawFacts, dealbreakers, upfront);
                      return (
                        <>
                          <ApartmentCardMetaBadges
                            upfrontCostTag={upfront}
                            freshnessBadge={freshness}
                            interestCount={liveInterestCount}
                            dealbreakers={dealbreakers}
                            compact={compactMobile}
                            testIDPrefix={'card-meta-' + l.id}
                          />
                          {facts.length ? (
                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 6, marginTop: 4, paddingVertical: 2 }} testID={'card-facts-' + l.id}>
                              {facts.slice(0, 6).map((f) => (
                                <View key={f} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '100%' }}>
                                  <Feather name={factChipIcon(f) as any} size={15} color="#4A4F55" />
                                  <Text style={{ fontSize: 14, fontWeight: '600', color: '#1F2937' }}>{f}</Text>
                                </View>
                              ))}
                            </View>
                          ) : null}
                        </>
                      );
                    })()}
                  </Pressable>
                  <CardHostRow host={l.host} hostLivesIn={l.hostLivesIn} testID={'card-host-' + l.id} />
                  <View testID={'desktop-card-transit-' + l.id}>
                    <WebTransitRow view={tInfo.view} myLines={myTransit.preferredLines} commuteMin={tInfo.commuteMin} commuteApprox={tInfo.commuteApprox} accent={C.primary} ink={C.ink2} muted={C.ink3} readable />
                  </View>
                  <WebWalkScoreRow walkScore={l.walkScore} transitScore={l.transitScore} meta={l.walkScoreMeta} ink={C.ink2} muted={C.ink3} readable />
                  {/* A1 warm Pi strip: fit prompt / % fit on the left, amber Ask Pi pill on the right. */}
                  <View style={s.piStrip} testID={'card-pi-strip-' + l.id}>
                    <View style={s.piStripLeft}>
                      {(() => {
                        const cardFit = myFit.fitFor(l);
                        const fr = fitReasonById.get(l.id);
                        // Unify badge score and Pi fit line score so they never contradict each other on the same card.
                        const unifiedScore = cardFit?.status === 'ok' ? cardFit.score : fr?.score ?? null;
                        return (
                          <>
                            <FitWithHostRow listing={l} fit={cardFit} compact ink={C.ink2} muted={C.ink3} onPressPrompt={() => { try { nav.navigate('WebApartmentPreferences' as any); } catch { /* no-op */ } }} readable />
                            {fitSortOn && fr ? <FitReasonLine reason={fr.reason} score={unifiedScore} /> : null}
                          </>
                        );
                      })()}
                    </View>
                    <Pressable
                      onPress={() => setPiListing(l)}
                      testID={'pi-trigger-listing-' + l.id}
                      style={s.piPill}
                      accessibilityRole="button"
                      accessibilityLabel={fitSortOn ? 'Sorted by Fit' : 'Ask Pi'}
                    >
                      <View style={s.piGlyph}><Text style={s.piGlyphText}>π</Text></View>
                      <Text style={s.piPillText}>{fitSortOn ? 'Sorted by Fit' : 'Ask Pi'}</Text>
                    </Pressable>
                  </View>
                  {groupSeeker && myGroupId && groupEligible ? (
                    <Pressable
                      onPress={() => { void toggleGroupShortlist(l.id); }}
                      disabled={shortlistBusyIds.has(l.id)}
                      testID={'group-shortlist-btn-' + l.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: shortlistedIds.has(l.id), disabled: shortlistBusyIds.has(l.id) }}
                      style={{
                        marginTop: 6, alignSelf: 'stretch', justifyContent: 'center', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6,
                        paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12,
                        backgroundColor: shortlistedIds.has(l.id) ? LIGHT.coralTint : LIGHT.surface2,
                      }}
                    >
                      <Feather name={shortlistedIds.has(l.id) ? 'check' : 'plus'} size={13} color="#111111" />
                      <Text style={{ fontSize: 14, fontWeight: '700', color: '#111111' }}>
                        {shortlistedIds.has(l.id) ? 'On group shortlist' : 'Add to group shortlist'}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
                <ApartmentCardActionBar
                  saved={savedNow}
                  interested={interestedIds.has(l.id)}
                  compact={compactMobile}
                  onSave={() => toggleSaved(l.id)}
                  onInterested={() => { void handleCardInterest(l, false); }}
                  onSuper={() => { void handleCardInterest(l, true); }}
                  saveTestID={'explore-save-' + l.id}
                  interestedTestID={'interested-listing-' + l.id}
                  superTestID={'super-listing-' + l.id}
                />
              </View>
            );
          })}
                  {false && canUseGroups && compactMobile ? (
          <View style={s.groupCard} testID="place-with-my-group-card">
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.groupCardTitle}>Place-With-My-Group</Text>
              <Text style={s.groupCardBody}>
                {myGroupId
                  ? groupShortlistCountLabel(shortlistedIds.size)
                  : 'Shortlist places together, then invite friends to shortlist.'}
              </Text>
            </View>
            <Pressable
              onPress={() => { try { nav.navigate(myGroupId ? 'WebMyGroup' : 'WebGroups'); } catch { /* no-op */ } }}
              style={s.groupCardBtn}
              accessibilityRole="button"
              accessibilityLabel={myGroupId ? 'Open Group' : '+ Invite'}
            >
              <Text style={s.groupCardBtnText}>{myGroupId ? 'Open Group' : '+ Invite'}</Text>
            </Pressable>
          </View>
          ) : null}
        </ListingScroll>
        )}
      </View>

      {showMap ? (
        <View style={s.mapPane} testID="places-map">
          <WebGoogleMap pins={realMapPins} zoom={focusCenter ? 15 : 12} center={focusCenter} fitPins />
        </View>
      ) : showMarketRail ? (
        <View style={s.marketRail} testID="discover-right-rail">
          <View style={s.railCardAmber}>
            <Text style={s.railTitle}>Pi Daily Feed</Text>
            {['Compare top 2', 'Estimate rent split', 'Draft intro note'].filter((label) => label !== 'Estimate rent split' || !authUser || shouldShowGroupFeatures(authUser)).map((label) => (
              <Pressable key={label} onPress={() => openAiWithPrompt(label)} style={s.railPrompt} accessibilityRole="button">
                <Text style={s.railPromptText}>{label}</Text>
              </Pressable>
            ))}
            <Text style={s.railNote}>Pi learning is off by default</Text>
          </View>
          {canUseGroups ? (
          <View style={s.railCard}>
            <Text style={s.railTitle}>Group shortlist</Text>
            <Text style={s.railBody}>{shortlistedIds.size ? `${shortlistedIds.size} place${shortlistedIds.size === 1 ? '' : 's'} waiting on votes` : 'Invite your group to shortlist places.'}</Text>
            <Pressable onPress={() => { try { nav.navigate(myGroupId ? 'WebMyGroup' : 'WebGroups'); } catch {} }} style={s.railPrompt}>
              <Text style={s.railPromptText}>{myGroupId ? 'Open Group' : '+ Invite'}</Text>
            </Pressable>
          </View>
          ) : null}
          {canUseSavedSearches ? (
          <View style={s.railCard}>
            <Text style={s.railTitle}>New listing alerts</Text>
            <Text style={s.railBody}>Save a search and turn on alerts to hear about new listings that match.</Text>
            <Pressable onPress={() => { try { nav.navigate('WebSavedSearches' as any); } catch { /* no-op */ } }} style={s.railPrompt} accessibilityRole="button" accessibilityLabel="Manage saved search alerts">
              <Text style={s.railPromptText}>Manage alerts</Text>
            </Pressable>
          </View>
          ) : null}
        </View>
      ) : null}
    </View>
    <FiltersModal
      visible={filtersOpen}
      sheet={compactMobile}
      activeCount={mobileFilterCount + (mobileHood ? 1 : 0) + (mobileMoveIn !== 'any' ? 1 : 0) + (mobileCommute !== 'any' ? 1 : 0) + (mobileRoomType ? 1 : 0)}
      onMobileReset={() => { setMobileHood(null); setMobileMoveIn('any'); setMobileCommute('any'); setMobileRoomType(null); }}
      mobileExtras={(
        <View style={{ gap: 18 }} testID="mobile-discover-sheet-sections">
          <View>
            <Text style={fs.sectionLabel}>Move-in</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {([['any', 'Any time'], ['jan', 'Jan 1'], ['feb', 'Feb 1'], ['flex', 'Flexible']] as const).map(([k, label]) => (
                <Pressable key={k} onPress={() => setMobileMoveIn(k)} accessibilityRole="button" accessibilityState={{ selected: mobileMoveIn === k }} style={[fs.choice, fs.sheetChoice, mobileMoveIn === k && fs.choiceActive]}>
                  <Text style={[fs.choiceText, mobileMoveIn === k && fs.choiceTextActive]}>{label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          <View>
            <Text style={fs.sectionLabel}>Neighborhoods</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {Array.from(new Set(listings.map((l) => l.neighborhood).filter(Boolean))).slice(0, 8).map((hood) => {
                const on = mobileHood === hood;
                return (
                  <Pressable key={hood} onPress={() => setMobileHood(on ? null : hood)} accessibilityRole="button" accessibilityState={{ selected: on }} style={[fs.choice, fs.sheetChoice, on && fs.choiceActive]}>
                    <Text style={[fs.choiceText, on && fs.choiceTextActive]}>{hood}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <View>
            <Text style={fs.sectionLabel}>Commute</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {([['any', 'Any'], ['30', 'Under 30 min to Midtown'], ['45', 'Under 45 min']] as const).map(([k, label]) => (
                <Pressable key={k} onPress={() => setMobileCommute(k)} accessibilityRole="button" accessibilityState={{ selected: mobileCommute === k }} style={[fs.choice, fs.sheetChoice, mobileCommute === k && fs.choiceActive]}>
                  <Text style={[fs.choiceText, mobileCommute === k && fs.choiceTextActive]}>{label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          <View>
            <Text style={fs.sectionLabel}>Room type</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {([['Private Room', 'Private room'], ['Shared Room', 'Shared room'], ['Entire Unit', 'Whole apartment']] as const).filter(([k]) => !(wholeOrGroupOnly && k !== 'Entire Unit')).map(([k, label]) => {
                const on = mobileRoomType === k;
                return (
                  <Pressable key={k} onPress={() => setMobileRoomType(on ? null : k)} accessibilityRole="button" accessibilityState={{ selected: on }} style={[fs.choice, fs.sheetChoice, on && fs.choiceActive]}>
                    <Text style={[fs.choiceText, on && fs.choiceTextActive]}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      )}
      initial={advanced}
      onClose={() => setFiltersOpen(false)}
      extraTop={compactMobile ? (
        <View style={{ gap: 18 }} testID="explore-mobile-filter-extras">
          <View>
            <Text style={fs.sectionLabel}>Show</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {(['all', 'saved'] as const).map((t) => (
                <Pressable key={t} style={[fs.choice, tab === t && fs.choiceActive]} onPress={() => setTab(t)} accessibilityRole="button" accessibilityState={{ selected: tab === t }}>
                  <Text style={[fs.choiceText, tab === t && fs.choiceTextActive]}>{t === 'all' ? 'All listings' : 'Saved'}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          <View>
            <Text style={fs.sectionLabel}>Quick filters</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {quickFilters.map((f) => (
                <Pressable key={f} style={[fs.choice, activeQuick.includes(f) && fs.choiceActive]} onPress={() => toggleQuick(f)} accessibilityRole="button" accessibilityState={{ selected: activeQuick.includes(f) }}>
                  <Text style={[fs.choiceText, activeQuick.includes(f) && fs.choiceTextActive]}>{f}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          <View>
            <Text style={fs.sectionLabel}>Unit type</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {(wholeOrGroupOnly || hubScope === 'whole' ? TYPE_FILTERS.filter((t) => t === 'Entire Unit') : TYPE_FILTERS).map((f) => (
                <Pressable key={f} style={[fs.choice, activeType === f && fs.choiceActive]} onPress={() => setActiveType((cur) => (cur === f ? null : f))} accessibilityRole="button" accessibilityState={{ selected: activeType === f }}>
                  <Text style={[fs.choiceText, activeType === f && fs.choiceTextActive]}>{f}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          <View>
            <Text style={fs.sectionLabel}>Sort</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {([
                { key: 'default', label: 'Newest' },
                { key: 'price_asc', label: 'Price: Low → High' },
                { key: 'price_desc', label: 'Price: High → Low' },
              ] as const).map((opt) => {
                const on = !fitSortOn && sortMode === opt.key;
                return (
                  <Pressable key={opt.key} style={[fs.choice, on && fs.choiceActive]} onPress={() => { setFitSortOn(false); setSortMode(opt.key); }} accessibilityRole="button" accessibilityState={{ selected: on }}>
                    <Text style={[fs.choiceText, on && fs.choiceTextActive]}>{opt.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={{ marginTop: 10 }}>
              <SortedByFitBar
                active={fitSortOn}
                onSelect={(on) => { setFitSortOn(on); if (on) setSortMode('default'); }}
                inputs={fitInputs}
                onChangeInputs={setFitInputs}
                resultCount={displayListings.length}
              />
            </View>
          </View>
          {(activeFilterChips.length > 0 || activeQuick.length > 0 || activeType || search.trim()) ? (
            <Pressable onPress={onSaveSearch} disabled={savingSearch} accessibilityLabel="Save this search" style={s.saveSearchBtn}>
              <Feather name="bookmark" size={12} color={C.primaryDark} />
              <Text style={s.saveSearchText}>{savingSearch ? 'Saving…' : 'Save search'}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : undefined}
      onApply={(next) => {
        setAdvanced(next);
        setActiveQuick((arr) => {
          let synced = syncQuickAfterModalApply(arr, next.maxPrice);
          for (const chip of ['Pet Friendly', 'No Fee']) {
            const has = (next.amenities || []).includes(chip);
            if (has && !synced.includes(chip)) synced = [...synced, chip];
            if (!has && synced.includes(chip)) synced = synced.filter((x) => x !== chip);
          }
          return synced;
        });
        setFiltersOpen(false);
      }}
    />
    <PiExplanationDrawer
      visible={!!piListing}
      title={piListing ? `Ask Pi: ${piListing.neighborhood}` : 'Ask Pi about this room'}
      onClose={() => setPiListing(null)}
      reasons={piListing ? [
        `Price: ${piListing.price}${piListing.rooms?.length ? ` (${roomsOpenText(piListing.rooms)})` : ''}`,
        `Details: ${piListing.meta || 'Listing details available on detail page.'}`,
        ...(piListing.amenities?.length ? [`Amenities: ${piListing.amenities.slice(0, 5).join(', ')}`] : []),
        'Messaging the host on this listing is free.',
      ] : []}
      footnote="Pi summarizes listing facts entered by the host. Pi chat learning is off by default and strictly opt-in."
      actionLabel="Open full chat with Pi"
      onAction={() => { setPiListing(null); openAi(); }}
    />
    </StandaloneMobileScroll>
    </Wrap>
  );
}

function FiltersModal({
  visible,
  initial,
  onClose,
  onApply,
  extraTop,
  sheet = false,
  mobileExtras,
  onMobileReset,
  activeCount = 0,
}: {
  visible: boolean;
  initial: ExploreAdvancedFilters;
  onClose: () => void;
  onApply: (next: ExploreAdvancedFilters) => void;
  extraTop?: React.ReactNode;
  sheet?: boolean;
  mobileExtras?: React.ReactNode;
  onMobileReset?: () => void;
  activeCount?: number;
}) {
  const [draft, setDraft] = useState<ExploreAdvancedFilters>(initial);
  const [minStr, setMinStr] = useState<string>(initial.minPrice != null ? String(initial.minPrice) : '');
  const maxToStr = (v: number | null) => (v != null && v > 0 && v < BUDGET_NO_LIMIT ? String(v) : '');
  const [maxStr, setMaxStr] = useState<string>(maxToStr(initial.maxPrice));

  useEffect(() => {
    if (visible) {
      setDraft(initial);
      setMinStr(initial.minPrice != null ? String(initial.minPrice) : '');
      setMaxStr(maxToStr(initial.maxPrice));
    }
  }, [visible, initial]);

  const toggleLease = (t: string) =>
    setDraft((d) => { const cur = d.lease ?? []; return { ...d, lease: cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t] }; });
  const toggleAmenity = (a: string) =>
    setDraft((d) => ({ ...d, amenities: d.amenities.includes(a) ? d.amenities.filter((x) => x !== a) : [...d.amenities, a] }));

  const handleApply = () => {
    const minNum = minStr.trim() === '' ? null : parseInt(minStr.replace(/[^0-9]/g, ''), 10);
    const maxNum = maxStr.trim() === '' ? null : parseInt(maxStr.replace(/[^0-9]/g, ''), 10);
    let minPrice = Number.isFinite(minNum as number) ? (minNum as number) : null;
    let maxPrice = Number.isFinite(maxNum as number) && (maxNum as number) > 0 && (maxNum as number) < BUDGET_NO_LIMIT ? (maxNum as number) : null;
    if (minPrice != null && maxPrice != null && minPrice > maxPrice) {
      const t = minPrice; minPrice = maxPrice; maxPrice = t;
    }
    onApply({ ...draft, minPrice, maxPrice });
  };

  const handleReset = () => {
    setDraft(DEFAULT_ADVANCED_FILTERS);
    setMinStr('');
    setMaxStr('');
  };

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <Pressable style={[fs.backdrop, sheet && fs.sheetBackdrop]} onPress={onClose}>
        <Pressable style={[fs.panel, sheet && fs.sheetPanel]} onPress={(e) => e.stopPropagation()} testID={sheet ? 'mobile-discover-filters-sheet' : undefined}>
          {sheet ? <View style={fs.grabber} /> : null}
          <View style={fs.header}>
            <Text style={fs.title}>{sheet ? (activeCount > 0 ? 'Filters · ' + activeCount : 'Filters') : 'Filters'}</Text>
            <Pressable onPress={onClose} accessibilityLabel="Close filters" style={fs.closeBtn}>
              <Feather name="x" size={18} color={C.ink2} />
            </Pressable>
          </View>

          <ScrollView style={sheet ? { flexGrow: 1 } : { maxHeight: 460 }} contentContainerStyle={{ padding: 20, gap: 22 }}>
            {sheet ? mobileExtras : extraTop}
            <View>
              <Text style={fs.sectionLabel}>Price range</Text>
              <BudgetRangeSlider
                minValue={minStr.trim() ? parseInt(minStr, 10) || 0 : 0}
                maxValue={maxStr.trim() ? (parseInt(maxStr, 10) || BUDGET_NO_LIMIT) : BUDGET_NO_LIMIT}
                onMinChange={(v) => setMinStr(v > 0 ? String(v) : '')}
                onMaxChange={(v) => setMaxStr(v >= BUDGET_NO_LIMIT ? '' : String(v))}
              />
            </View>

            <View>
              <Text style={fs.sectionLabel}>Bedrooms</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {BED_OPTIONS.map((opt) => {
                  const active = draft.beds === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => setDraft((d) => ({ ...d, beds: opt.value }))}
                      style={[fs.choice, active && fs.choiceActive]}
                    >
                      <Text style={[fs.choiceText, active && fs.choiceTextActive]}>{opt.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View testID="web-explore-lease-filter">
              <Text style={fs.sectionLabel}>Lease length</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {LEASE_TERM_OPTIONS.map((o) => {
                  const active = !!draft.lease?.includes(o.value);
                  return (
                    <Pressable key={o.value} testID={'web-explore-lease-' + o.value} onPress={() => toggleLease(o.value)} style={[fs.choice, active && fs.choiceActive]}>
                      <Text style={[fs.choiceText, active && fs.choiceTextActive]}>{o.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View>
              <Text style={fs.sectionLabel}>Amenities</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {AMENITY_OPTIONS.map((a) => {
                  const active = draft.amenities.includes(a);
                  return (
                    <Pressable key={a} onPress={() => toggleAmenity(a)} style={[fs.choice, active && fs.choiceActive]}>
                      <Text style={[fs.choiceText, active && fs.choiceTextActive]}>{a}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </ScrollView>

          <View style={fs.footer}>
            <Pressable onPress={() => { handleReset(); onMobileReset?.(); }} style={[fs.resetBtn, sheet && fs.sheetReset]}>
              <Text style={fs.resetBtnText}>Reset</Text>
            </Pressable>
            <Pressable onPress={handleApply} style={[fs.applyBtn, sheet && fs.sheetApply]}>
              <Text style={fs.applyBtnText}>{sheet ? 'Show listings' : 'Apply filters'}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const fs = StyleSheet.create({
  backdrop: {
    flex: 1, backgroundColor: 'rgba(15, 18, 30, 0.55)',
    alignItems: 'center', justifyContent: 'center', padding: 20,
  },
  panel: {
    width: '100%', maxWidth: 520, backgroundColor: C.bg, borderRadius: R.lg,
    borderWidth: 1, borderColor: C.lineLight, overflow: 'hidden',
  },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: C.lineLight,
  },
  title: { fontSize: 18, fontWeight: '800', color: C.ink },
  closeBtn: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  sectionLabel: { fontSize: 14, fontWeight: '700', color: C.ink2, marginBottom: 10, textTransform: 'uppercase', letterSpacing: 0.5 },
  priceField: { flex: 1, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: C.bg },
  priceFieldLabel: { fontSize: 14, color: C.ink3, fontWeight: '600' },
  priceInput: {
    height: 28, fontSize: 15, color: C.ink, paddingVertical: 0,
    ...(({ outlineStyle: 'none' } as any)),
  },
  choice: {
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999,
    borderWidth: 1, borderColor: C.line, backgroundColor: C.bg2,
  },
  choiceActive: { backgroundColor: palette.coral, borderColor: palette.coral },
  choiceText: { fontSize: 14, color: C.ink2, fontWeight: '600' },
  choiceTextActive: { color: '#111111' },
  footer: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingVertical: 14, borderTopWidth: 1, borderTopColor: C.lineLight, gap: 12,
  },
  resetBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 },
  resetBtnText: { fontSize: 14, color: C.ink2, fontWeight: '600' },
  applyBtn: { paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10, backgroundColor: C.primary },
  applyBtnText: { fontSize: 14, color: '#111111', fontWeight: '700' },
  sheetBackdrop: { justifyContent: 'flex-end', alignItems: 'stretch', padding: 0, backgroundColor: 'rgba(17,17,17,0.45)' },
  sheetPanel: { maxWidth: '100%' as any, borderRadius: 0, borderTopLeftRadius: 24, borderTopRightRadius: 24, marginTop: 72, maxHeight: '100%' as any, flexShrink: 1, borderWidth: 0 },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#D1D5DB', marginTop: 8 },
  sheetChoice: { minHeight: 44, justifyContent: 'center' },
  sheetReset: { minHeight: 48, borderRadius: 999, borderWidth: 1, borderColor: '#E5E7EB', justifyContent: 'center' },
  sheetApply: { flex: 1, minHeight: 48, borderRadius: 999, alignItems: 'center', backgroundColor: '#FF5A4A' },
});

const Chip = ({ children, dashed, active, onPress }: { children: React.ReactNode; dashed?: boolean; active?: boolean; onPress?: () => void }) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityState={active !== undefined ? { selected: !!active } : undefined}
    {...(active !== undefined ? ({ 'aria-pressed': !!active } as any) : {})}
    style={[
      { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 20, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg2 },
      dashed && { borderStyle: 'dashed', backgroundColor: 'transparent' as any, borderColor: C.line },
      active && { backgroundColor: palette.coral, borderColor: 'transparent' },
    ]}
  >
    <Text style={{ fontSize: 14, color: active ? '#111111' : C.ink3, fontWeight: '600' }}>{children}</Text>
  </Pressable>
);


/** Dec 27: standalone mobile-web Explore scrolls the whole page (header, filters, listings) as one. */
function StandaloneMobileScroll({ enabled, children }: { enabled: boolean; children: React.ReactNode }) {
  if (!enabled) return <>{children}</>;
  return (
    <ScrollView style={s.standaloneMobileScroll} contentContainerStyle={s.standaloneMobileScrollContent} testID="explore-standalone-mobile-scroll">
      {children}
    </ScrollView>
  );
}

/** Pass 22: on mobile Discover the listing grid is a plain block so it grows with its cards inside the page scroll. */
function ListingScroll({ mobileFlow, contentContainerStyle, children }: { mobileFlow: boolean; contentContainerStyle: any; children: React.ReactNode }) {
  if (mobileFlow) {
    return <View style={[{ width: '100%' }, ...(Array.isArray(contentContainerStyle) ? contentContainerStyle : [contentContainerStyle])]} testID="explore-mobile-flow">{children}</View>;
  }
  return <ScrollView style={s.gridScroll} contentContainerStyle={contentContainerStyle}>{children}</ScrollView>;
}

const s = StyleSheet.create({
  layout: { flex: 1, flexDirection: 'row', backgroundColor: LIGHT.bg, maxWidth: '100%', overflow: 'hidden' },
  listings: { flex: 1, minWidth: 0, maxWidth: '100%' },
  topBar: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 24, paddingTop: 20, paddingBottom: 14,
    borderBottomWidth: 1, borderBottomColor: C.lineLight, backgroundColor: C.bg,
  },
  locText: { fontSize: 14, color: C.ink3, marginBottom: 2 },
  title: { fontSize: 24, fontWeight: '800', color: C.ink, letterSpacing: -0.5 },
  iconBtn: {
    width: 36, height: 36, borderRadius: 10, borderWidth: 1, borderColor: C.line,
    alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg,
  },
  search: { paddingHorizontal: 24, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: C.lineLight, backgroundColor: C.bg },
  input: {
    flex: 1, flexBasis: 140, maxWidth: '100%', minWidth: 0, height: 40, paddingHorizontal: 12, borderRadius: 16, borderWidth: 0,
    backgroundColor: LIGHT.surface2, fontSize: 16, color: C.ink,
    ...(({ outlineStyle: 'none' } as any)),
  },
  outlineBtn: { height: 40, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, flexShrink: 0 },
  outlineBtnActive: { borderColor: C.primary, backgroundColor: C.primaryLight },
  outlineBtnText: { fontSize: 14, fontWeight: '600', color: C.ink2 },
  filterCountPill: {
    minWidth: 18, height: 18, borderRadius: 999, backgroundColor: C.primary,
    paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center',
  },
  filterCountPillText: { fontSize: 14, fontWeight: '800', color: '#111111' },
  primaryBtn: { height: 40, paddingHorizontal: 12, borderRadius: 999, backgroundColor: LIGHT.amber, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, flexShrink: 0 },
  primaryBtnText: { fontSize: 14, fontWeight: '700', color: '#111111' },
  tabsRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 24, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.lineLight,
  },
  tab: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999 },
  tabActive: { backgroundColor: C.primaryLight },
  tabText: { fontSize: 14, fontWeight: '600', color: C.ink3 },
  tabTextActive: { color: C.primaryDark },
  activeChipsRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 24, paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: C.lineLight, backgroundColor: C.bg,
  },
  activeChipsLabel: { fontSize: 14, fontWeight: '700', color: C.ink3, letterSpacing: 0.4, textTransform: 'uppercase' },
  activeChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999,
    backgroundColor: C.primaryLight, borderWidth: 1, borderColor: 'rgba(255,107,91,0.25)',
  },
  activeChipText: { fontSize: 14, fontWeight: '700', color: C.primaryDark },
  saveSearchBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999,
    backgroundColor: C.bg, borderWidth: 1, borderColor: C.primary,
  },
  saveSearchText: { fontSize: 14, fontWeight: '700', color: C.primaryDark },
  clearAllText: { fontSize: 14, fontWeight: '700', color: C.primaryText, textDecorationLine: 'underline' },
  grid: { padding: 20, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-start' },
  // Pass 20: room under the last mobile card so the Discover commute Pi bar (and bottom nav) never covers it.
  gridEmbeddedNarrow: { paddingBottom: 112 },
  gridScroll: { flex: 1, minHeight: 0 },
  layoutFlow: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' as any, overflow: 'visible' },
  standaloneMobileScroll: { flex: 1, minHeight: 0 },
  standaloneMobileScrollContent: { flexGrow: 1, paddingBottom: 24 },
  // Pass 21: room under the last card on every narrow Explore/Discover view (bottom tab bar + commute Pi bar).
  gridNarrowBottom: { paddingBottom: 112 },
  sortHeader: { width: '100%', flexBasis: '100%' as any },
  sortStatus: { fontSize: 14, fontWeight: '700', color: C.ink2, marginBottom: 6, paddingHorizontal: 16 },
  inputNarrow: { flexBasis: '100%' as any, width: '100%' },
  inputCompact: { flexBasis: 0, flexGrow: 1, flexShrink: 1, width: 'auto' as any },
  scopePills: { flexDirection: 'row', gap: 8, paddingTop: 10, paddingBottom: 2 },
  scopePill: { minHeight: 36, paddingHorizontal: 14, borderRadius: 999, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  scopePillOn: { backgroundColor: '#FF5A4A' },
  scopePillText: { fontSize: 14, fontWeight: '700', color: '#111111' },
  scopePillTextOn: { color: '#111111' },
  card: {
    marginBottom: 8,
    backgroundColor: '#FFFFFF', borderRadius: 16,
    overflow: 'hidden',
    ...( { boxShadow: '0 1px 4px rgba(17,17,17,0.04), 0 6px 18px rgba(17,17,17,0.05)' } as any),
  },
  groupCard: {
    width: '100%', marginBottom: 8, padding: 16, borderRadius: 16, backgroundColor: '#FFFFFF',
    flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap',
    ...( { boxShadow: '0 1px 4px rgba(17,17,17,0.04), 0 6px 18px rgba(17,17,17,0.05)' } as any),
  },
  groupCardTitle: { fontSize: 16, fontWeight: '800', color: '#111111' },
  groupCardBody: { fontSize: 14, color: '#4A4F55', marginTop: 4 },
  groupCardBtn: { backgroundColor: LIGHT.coral, borderRadius: 999, paddingHorizontal: 14, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  groupCardBtnText: { color: '#111111', fontWeight: '700', fontSize: 14 },
  avatarStack: { flexDirection: 'row', alignItems: 'center' },
  avatarDot: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFFFFF' },
  avatarDotText: { fontSize: 14, fontWeight: '800', color: '#111111' },
  piPill: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, backgroundColor: '#FFB000', borderRadius: 999, paddingLeft: 8, paddingRight: 14, paddingVertical: 6 },
  piPillText: { fontSize: 14, fontWeight: '800', color: '#111111' },
  marketRail: { width: 300, padding: 16, gap: 12 },
  railCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, gap: 8, ...( { boxShadow: '0 1px 4px rgba(17,17,17,0.04), 0 6px 18px rgba(17,17,17,0.05)' } as any) },
  railCardAmber: { backgroundColor: LIGHT.amberTint, borderRadius: 16, padding: 16, gap: 8 },
  railTitle: { fontSize: 16, fontWeight: '800', color: '#111111' },
  railBody: { fontSize: 14, lineHeight: 20, color: '#4A4F55' },
  railPrompt: { backgroundColor: '#FFFFFF', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 10 },
  railPromptText: { fontSize: 14, fontWeight: '600', color: '#111111' },
  railNote: { fontSize: 14, color: LIGHT.amberText, marginTop: 4 },
  cardTagBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, paddingVertical: 7, gap: 8 },
  cardPhotoTagRow: { position: 'absolute' as any, top: 12, left: 12, right: 112, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, zIndex: 4 },
  cardBoostedPill: { fontSize: 14, fontWeight: '800', color: '#111111', backgroundColor: '#FFB000', paddingHorizontal: 10, minHeight: 30, lineHeight: 30, borderRadius: 999, overflow: 'hidden' },
  piStrip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, backgroundColor: '#FFF8EB', borderWidth: 1, borderColor: '#F3D9A4', borderRadius: 12, paddingVertical: 6, paddingLeft: 12, paddingRight: 6, minHeight: 56, marginTop: 4 },
  piStripLeft: { flexGrow: 1, flexShrink: 1, flexBasis: 150, minWidth: 0, minHeight: 44, justifyContent: 'center' },
  piGlyph: { width: 28, height: 28, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.55)', alignItems: 'center', justifyContent: 'center' },
  piGlyphText: { fontSize: 16, fontWeight: '900', color: '#111111' },
  cardHostTag: { position: 'absolute' as any, left: 10, bottom: 10, fontSize: 14, fontWeight: '700', color: '#111111', backgroundColor: '#FFFFFF', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
  photoPlaceholderText: { fontSize: 14, fontWeight: '700', letterSpacing: 1, color: '#4A4F55' },
  cardBody: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 12, gap: 8 },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
  cardMo: { fontSize: 14, fontWeight: '500', color: '#4A4F55' },
  cardNeigh: { fontSize: 14, fontWeight: '700', letterSpacing: 0.4, color: '#4A4F55', flexShrink: 1 },
  cardTitle: { fontSize: 16, lineHeight: 21, fontWeight: '700', color: '#111111' },
  cardImg: { width: '100%', aspectRatio: 4 / 3, minHeight: 220, alignItems: 'center', justifyContent: 'center', position: 'relative' as any, overflow: 'hidden' },
  cardImgPhoto: { position: 'absolute' as any, top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%' },
  saveBtn: {
    position: 'absolute' as any, top: 8, right: 8, width: 44, height: 44, borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.95)', alignItems: 'center', justifyContent: 'center',
    opacity: 1, zIndex: 2, borderWidth: 1, borderColor: 'rgba(15,23,42,0.08)',
  },
  verifiedBadge: {
    position: 'absolute' as any, bottom: 8, left: 8, paddingHorizontal: 6, paddingVertical: 3,
    borderRadius: 6, backgroundColor: 'rgba(62,207,142,0.12)', borderWidth: 1, borderColor: 'rgba(62,207,142,0.25)',
    flexDirection: 'row', alignItems: 'center', gap: 3,
  },
  verifiedBadgeText: { fontSize: 14, fontWeight: '700', color: '#3ECF8E', letterSpacing: 0.4 },
  hotBadge: {
    position: 'absolute' as any, bottom: 8, left: 8, paddingHorizontal: 8, paddingVertical: 3,
    borderRadius: 6, backgroundColor: palette.coral,
    flexDirection: 'row', alignItems: 'center', gap: 4,
  },
  hotBadgeText: { fontSize: 14, fontWeight: '800', color: '#111111', letterSpacing: 0.5 },
  cardPrice: { fontSize: 22, fontWeight: '800', letterSpacing: -0.3, color: '#111111', fontVariantNumeric: 'tabular-nums' },
  cardLoc: { fontSize: 14, color: C.ink2, fontWeight: '600', marginTop: 4 },
  cardMeta: { fontSize: 14, lineHeight: 19, fontWeight: '500', color: '#4A4F55' },
  matchPill: {
    backgroundColor: 'rgba(255,107,91,0.15)', borderWidth: 1, borderColor: 'rgba(255,107,91,0.3)',
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999,
    flexDirection: 'row', alignItems: 'center', gap: 4,
  },
  matchPillText: { fontSize: 14, fontWeight: '700', color: palette.coral },

  mapPane: { flex: 1, minWidth: 0, backgroundColor: C.bg2, position: 'relative' as any, overflow: 'hidden', zIndex: 0 },
  fullMapPane: { marginHorizontal: 12, marginTop: 10, marginBottom: 16, borderRadius: 16, overflow: 'hidden', backgroundColor: C.bg2, position: 'relative' as any, zIndex: 0 },
  mapToggle: { minHeight: 44, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1.5, borderColor: '#111111', backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, flexShrink: 0 },
  mapToggleOn: { backgroundColor: '#FF5A4A', borderColor: '#FF5A4A' },
  mapToggleText: { fontSize: 14, fontWeight: '700', color: '#111111' },
  mapInner: {
    flex: 1, position: 'relative' as any,
    ...(({
      backgroundImage: `radial-gradient(circle at 30% 60%, rgba(78, 205, 196, 0.12) 0%, transparent 50%), radial-gradient(circle at 70% 30%, rgba(91, 127, 255, 0.10) 0%, transparent 40%), #F7F8FA`,
    } as any)),
  },
  mapNeighborhood: {
    position: 'absolute' as any, fontSize: 14, fontWeight: '700', letterSpacing: 1.5, color: C.ink3, opacity: 0.45,
  },
  pin: { position: 'absolute' as any, transform: [{ translateX: -30 }, { translateY: -100 }] },
  pinLabel: { backgroundColor: C.ink, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  pinLabelText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  mapControls: { position: 'absolute' as any, top: 16, right: 16 },
  mapCtrl: {
    width: 44, height: 44, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line,
    alignItems: 'center', justifyContent: 'center',
  },
  searchAreaBtn: {
    position: 'absolute' as any, top: 16, left: '50%' as any, transform: [{ translateX: -90 }],
    backgroundColor: C.bg, borderWidth: 1, borderColor: C.line, borderRadius: 999,
    paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 6,
  },
});

const mcs = StyleSheet.create({
  card: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.06)',
    marginBottom: 14,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 2px rgba(17,17,17,0.05), 0 4px 14px rgba(17,17,17,0.06)' } as any) : {}),
  },
  photo: { width: '100%', height: 300, backgroundColor: '#F2F3F5', position: 'relative' as any, overflow: 'hidden' },
  body: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 14, gap: 6 },
  price: { fontSize: 19, fontWeight: '800', color: '#111111', letterSpacing: -0.2, ...(Platform.OS === 'web' ? ({ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" } as any) : {}) },
  title: { fontSize: 16, fontWeight: '700', color: '#111111', marginTop: 4, lineHeight: 21 },
  details: { fontSize: 14, fontWeight: '600', color: '#111111', marginTop: 2 },
  meta: { fontSize: 15, color: '#4A4F55', marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4, maxWidth: '100%' },
  chip: { backgroundColor: '#F2F3F5', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6, maxWidth: '100%', flexShrink: 1 },
  chipText: { fontSize: 14, fontWeight: '600', color: '#111111' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  msg: { flex: 1.4, minHeight: 44, borderRadius: 999, backgroundColor: '#FF5A4A', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 12 },
  msgText: { fontSize: 15, fontWeight: '700', color: '#111111' },
  group: { flex: 1, minHeight: 44, borderRadius: 999, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 12 },
  groupText: { fontSize: 15, fontWeight: '700', color: '#111111' },
});
