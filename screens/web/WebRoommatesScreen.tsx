import { DeckFit, DeckScrollView, useDeckTabMetrics } from '../../components/deck/DeckFit';
import { DeckPageHeader, RenterGroupsCompactHeader, RenterGroupsFilterSheet } from '../../components/deck/DeckHeader';
import { supabase } from '../../lib/supabase';
import { BoostedBadge } from '../../components/boost/BoostKit';
import { isWholeOrGroupRenterProfile } from '../../utils/wholeApartment';
import { canAccessRoute, resolveAppRole } from '../../utils/roleAccess';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { withLoadTimeout } from '../../utils/authBootstrap';
import { useVerificationStatuses } from '../../hooks/useVerificationStatuses';
import { VerificationStatusChips } from '../../components/verification/VerificationStatusBadges';
import { isVerifiedStatus } from '../../utils/verificationBadges';
import { verifiedFilterAllowedForRenter, VERIFIED_FILTER_ELITE_HINT } from '../../utils/verifiedFilterGate';
import { BudgetRangeSlider } from '../../components/BudgetRangeSlider';
import { BUDGET_NO_LIMIT, formatBudgetDisplay } from '../../utils/money';
import { View, Text, Pressable, StyleSheet, useWindowDimensions, Platform, ScrollView, ActivityIndicator, TextInput } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { a11yState } from '../../utils/a11y';
import { whatIDoLine } from '../../utils/matchingCore';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Button, Sub, WebPage } from './_shell';
import { MobileDiscoverFilterStrip, MD } from '../../components/web/MobileDiscoverChrome';
import { MobileRoommateDeck } from '../../components/web/MobileRoommateDeck';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { notify, confirmAction } from './_actions';
import { reportUser, blockUser } from '../../services/moderationService';
import { ReportBlockSheet } from '../../components/ReportBlockSheet';
import { WebToastHost } from '../../components/WebToastHost';
import { tokens, palette, MIN_TAP, MIN_TEXT } from '../../constants/tokens';
import { useAuth } from '../../contexts/AuthContext';
import { getSwipeDeck, sendLike, sendPass, undoLastAction, getLastDeckMeta, setNewMatchAlert, getNewMatchAlert, type DeckMode, type DeckMeta } from '../../services/discoverService';
import { EmptyDeckState } from '../../components/EmptyDeckState';
import { displayNameOf, endSentence } from '../../utils/displayName';
import { CardPhotoCarousel } from '../../components/CardPhotoCarousel';
import { normalizeCardPhotos } from '../../utils/cardHostIdentity';
import { formatRoommateMoveIn } from '../../utils/formatMoveInDate';
import { nameWithAge, renterAgeForViewer } from '../../utils/ageDisplay';
import { isInvalidAuthError } from '../../utils/authErrors';
import { genderDisplayLabel } from '../../constants/genderFieldCopy';
import { RenterGenderPrefControl } from '../../components/SharedLivingGenderPrefControl';
import { filterRoommateCandidateIds } from '../../services/roommateGenderFilter';
import { withGenderOptIn } from '../../utils/genderPreferenceOptIn';
import { fetchMyProfileRow } from '../../lib/publicColumns';
import { getRhomeColors } from '../../theme/rhomeTokens';
import { ListingTypeTag, SubwayBullets, AttributeChips } from '../../components/ui/DirectionACard';
import { roommateTagIcon } from '../../theme/cardDesignA1R1';
import { PiTriggerStrip, PiExplanationDrawer } from '../../components/ui/PiBadge';
import { hostSafeText } from '../../utils/groupG1';
import { RoommateSwipeDeck } from '../../components/RoommateSwipeDeck';
import { RoommateCard as SharedRoommateCard } from '../../components/deck/UnifiedCards';
import { RenterRoommateProfile, deckRailStyles } from '../../components/deck/RenterRoommateProfile';
import { deckPanelStyles, DeckShortlistButton, DeckShortlistRail, DeckShortlistUI, useLocalDeckShortlist, useDeckReducedMotion } from '../../components/deck/DeckPanels';
import { useDeckProfileMenu } from '../../components/deck/DeckMenus';
import { useRenterDeckMatches } from '../../components/deck/useRenterDeckMatches';
import { viewerIsHostSide } from '../../utils/ageDisplay';
import { SuperMessageComposerModal } from '../../components/superMessage/SuperMessageComposerModal';
import { listMySentSuperMessages } from '../../services/superMessageService';
import { SUPER_MESSAGE_COPY } from '../../constants/superMessageCopy';
import { useMonetizationFlags } from '../../hooks/useMonetizationFlags';
import { cleanlinessWord, noiseWord, isRedundantLookingFor } from '../../utils/roommateCardLabels';
import { orderSwipeDeck, piOrderSwipeDeck, parseSwipeView, deckLoopCandidates, DECK_LOOP_NOTE, shuffleDeckRestart, applyRestartOrder, type SwipeViewMode } from '../../utils/roommateSwipe';
import { loadPiSkipSignals, persistPiSwipeSignal, type PiSwipeSignal } from '../../utils/piMatchmaker';
import { WebProfileCompletionPrompt } from '../../components/web/WebProfileCompletionPrompt';
import { useWebProfileGate } from '../../components/web/WebFeatureGateModal';
import { QuickMatchQuestionPrompt } from '../../components/QuickMatchQuestionModal';
import { recordQuickMatchSwipe, subscribeQuickMatchAnswerSaved, qmHabitFromTags } from '../../utils/quickMatchQuestions';
import { placeBoostedFairly } from '../../utils/boostRotation';
import { fetchLiveProfileBoostUserIds } from '../../services/profileBoostService';
import { recordProfileCardView } from '../../services/profileBoostGrantsService';

type RoommateCard = {
  id: string;
  name: string;
  /** users.age (Dec 26 2026): shown to roommate-side viewers only, see utils/ageDisplay.ts. */
  age?: number | null;
  /** R5: schedule overlap shown instead of occupation (age is not shown on cards). */
  work: string;
  /** Optional line the renter wrote themselves (users.what_i_do). Never occupation; not searched or scored. */
  whatIDo?: string;
  neighborhood: string;
  /** users.city, for geolocation city scoping (geo-city-browsing-1222). */
  city?: string | null;
  budget: string;
  budgetMin?: number;
  budgetMax?: number;
  match: number;
  matchKnown: boolean;
  photo?: string;
  /** All profile photos for the card carousel (falls back to [photo]). */
  photos?: string[];
  avatarGradient: [string, string];
  bio: string;
  lookingFor: string;
  /** Deterministic "why you match" reasons from the scorer (no invented traits). */
  why: string[];
  /** Their public preferred train lines, and the scorer's commute/lines reason (area names only; nobody's work place is ever included). */
  trains: string[];
  transitWhy?: string;
  /** Only when the person chose to show their self-selected sign. */
  zodiac?: string;
  /** Another person's gender, shown only when they shared Female/Male (Legal labels). */
  genderLabel?: 'Female' | 'Male' | 'Non-binary' | null;
  tags: string[];
  verified: boolean;
  /** Paid profile boost active — the deck moves these forward, so they carry a visible "Boosted" label. */
  boosted: boolean;
  /** A host who turned on "Show my roommate profile" (draft 191): small "Also hosting" tag. */
  alsoHosting: boolean;
  moveInDate?: string;
  /** Raw public profile columns, for the Elite pets / schedule filters. */
  profileRow?: Record<string, any>;
  /** Elite priority placement (server-decided; never set while the paid renter plans are OFF). */
  priority?: boolean;
  /** Position in the smart-ranked getSwipeDeck result (swipe deck order). */
  deckRank?: number;
};

const AVATAR_PALETTE: [string, string][] = [
  ['#C62F28', '#9A241E'], ['#B45309', '#92400E'], ['#15803D', '#166534'],
  ['#9A3412', '#7C2D12'], ['#C62F28', '#B91C1C'], ['#374151', '#1F2937'],
  ['#7A4B00', '#5C3800'], ['#B45309', '#9A3412'],
];
function pick<T>(arr: T[], seed: string): T {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return arr[h % arr.length];
}

const WORK_HOURS_LABEL: Record<string, string> = { day: 'Works days', evening: 'Works evenings', night: 'Works overnight', variable: 'Hours vary' };
export function workLine(profile: any): string {
  const parts: string[] = [];
  if (profile?.work_hours && WORK_HOURS_LABEL[profile.work_hours]) parts.push(WORK_HOURS_LABEL[profile.work_hours]);
  const wfh = profile?.wfh_days;
  if (wfh !== undefined && wfh !== null && wfh !== '') parts.push(Number(wfh) === 0 ? 'No WFH days' : `WFH ${wfh} day${Number(wfh) === 1 ? '' : 's'}/wk`);
  return parts.join(' · ');
}

import SubwayLineBadge from '../../components/SubwayLineBadge';
import { normTrains } from '../../supabase/functions/_shared/matching/transit';
import { RenterGateArea } from '../../components/renterPaywall/RenterGate';
import { useRenterAccess } from '../../hooks/useRenterAccess';
import { requestRenterPaywall } from '../../utils/renterPaywallEvents';
import { RENTER_PAYWALL_ENABLED } from '../../constants/renterPaywall';
import { RenterSwipeCounter } from '../../components/renterPaywall/RenterSwipeCounter';
import { useBrowseCity, setManualBrowseCity } from '../../hooks/useBrowseCity';
import { cityNamedInSearch, recordInBrowseCity } from '../../constants/launchCities';
import { promotePriority } from '../../supabase/functions/_shared/renterPaywall.ts';
import {
  PET_FILTER_OPTIONS, SCHEDULE_FILTER_OPTIONS, passesAdvancedFilters, toggleAdvanced,
  type PetFilterKey, type ScheduleFilterKey,
} from '../../utils/advancedRoommateFilters';

function mapToCard(p: any): RoommateCard {
  const profile = p.profile || {};
  const name = displayNameOf(p, '') || p.name || 'Roommate';
  const age = p.age ?? profile.age ?? null;
  const hoods = profile.preferred_neighborhoods || p.preferred_neighborhoods || [];
  const neighborhood = (Array.isArray(hoods) && hoods[0]) || p.neighborhood || profile.neighborhood || p.city || profile.city || '';
  const city = p.city || profile.city || null;
  const min = profile.budget_min, max = profile.budget_max;
  const budget = formatBudgetDisplay({
    min,
    max,
    noLimit: profile.budget_no_limit,
    emptyLabel: 'Budget flexible',
    noLimitLabel: 'No limit',
    separator: ' - ',
  });
  const photos: string[] = profile.photos || p.photos || [];
  const first = photos[0] as any;
  const photo = typeof first === 'string' ? first : first?.uri;
  const tags = (profile.lifestyle_tags || profile.interests || []).slice(0, 6);
  const verified = !!(p.phone_verified || p.identity_verified || p.verification?.phone?.verified || p.verification?.government_id?.verified);
  const bio = (p.bio || profile.bio || '').toString();
  const lookingFor = (p.looking_for || profile.looking_for || profile.ideal_roommate || '').toString();
  const why: string[] = [
    ...(p._match?.why?.reasons ?? []),
    ...(p._match?.optInReasons ?? []),
  ].filter((r: unknown): r is string => typeof r === 'string' && !!r);
  const trains = normTrains(profile.preferred_trains ?? p.preferred_trains);
  const transitWhy = why.find((r) => /\bride\b|work for both of your commutes|commutes/i.test(r)) ?? (typeof p._match?.why?.concern === 'string' && /commutes/i.test(p._match.why.concern) ? p._match.why.concern : undefined);
  const zodiac = profile.zodiac_show_opt_in && profile.zodiac_sign_selected ? String(profile.zodiac_sign_selected) : undefined;
  return {
    id: p.id,
    name,
    age,
    city,
    work: workLine(profile),
    whatIDo: whatIDoLine(p),
    neighborhood,
    budget,
    budgetMin: min,
    budgetMax: max,
    // Was compatibility_score, which getSwipeDeck never set (cards always showed 0).
    match: Math.round(p._match?.score ?? p.compatibility ?? p.compatibility_score ?? 0),
    // Under ~30% of the score's weight answered on both sides (a profile that has not filled in its lifestyle yet): the number would only
    // say "same city", so the card says "New" instead of a percent that looks like an assessment.
    matchKnown: typeof p._match?.confidence === 'number' ? p._match.confidence >= 0.3 : true,
    photo,
    photos: normalizeCardPhotos(photos, photo || p.avatar_url),
    avatarGradient: pick(AVATAR_PALETTE, p.id),
    bio,
    lookingFor,
    why,
    trains,
    transitWhy,
    zodiac,
    genderLabel: genderDisplayLabel(p.gender),
    tags,
    verified,
    // Same predicate discoverService uses to rotate boosted profiles to the front of the deck.
    boosted: p.profileBoostLive === true || (Array.isArray(p.boost) && p.boost.some((b: any) => b?.is_active && new Date(b.expires_at) > new Date())),
    alsoHosting: p.also_hosting === true,
    moveInDate: profile.move_in_date || p.move_in_date || profile.moveInDate || p.moveInDate || undefined,
    profileRow: profile,
    priority: p._priority === true,
  };
}

function matchTone(score: number): { bg: string; fg: string } {
  // M1: dark ink on green/amber/orange (≥7:1); white only on the deep red.
  if (score >= 80) return { bg: palette.green, fg: palette.ink };
  if (score >= 65) return { bg: palette.amber, fg: palette.ink };
  if (score >= 50) return { bg: '#FB923C', fg: palette.ink };
  return { bg: palette.red, fg: palette.white };
}

type SortKey = 'match' | 'budget_low' | 'budget_high' | 'recent';
type MoveInWindow = 'any' | '30' | '60' | '90';
const MOVE_IN_LABELS: Record<MoveInWindow, string> = {
  any: 'Move-in',
  '30': 'Within 30 days',
  '60': 'Within 60 days',
  '90': 'Within 90 days',
};
const MOVE_IN_NEXT: Record<MoveInWindow, MoveInWindow> = { any: '30', '30': '60', '60': '90', '90': 'any' };

const PAGE_SIZE = 12;

export default function WebRoommatesScreen({ embedded = false }: { embedded?: boolean } = {}) {
  const dc = getRhomeColors('light');
  const [piCard, setPiCard] = useState<RoommateCard | null>(null);
  const Wrap: React.ComponentType<any> = embedded ? React.Fragment : WebPage;
  const navigation = useNavigation<any>();
  const { user, applyLocalProfileData } = useAuth();
  const { guard: guardProfileGate, gateModal } = useWebProfileGate();
  const { width } = useWindowDimensions();
  const cols = width >= 1100 ? 3 : width >= 720 ? 2 : 1;

  const [cards, setCards] = useState<RoommateCard[]>([]);
  // CTO-66: live profile boosts from the server, for placement and the Boosted badge.
  const [liveBoosts, setLiveBoosts] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!user?.id) return;
    let alive = true;
    fetchLiveProfileBoostUserIds().then((ids) => { if (alive) setLiveBoosts(ids); }).catch(() => {});
    return () => { alive = false; };
  }, [user?.id, cards]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  // geo-city-browsing-1222: default to the renter's city when live, else New York; typing a city in search overrides for the session.
  const { browseCity } = useBrowseCity();
  const citySearchRef = React.useRef(false);
  const onSearchChange = (text: string) => {
    setSearch(text);
    const named = cityNamedInSearch(text);
    if (named) { setManualBrowseCity(named); citySearchRef.current = true; }
    else if (citySearchRef.current) { setManualBrowseCity(undefined); citySearchRef.current = false; }
  };
  const [sort, setSort] = useState<SortKey>('match');
  const [neighborhood, setNeighborhood] = useState<string>('');
  const [maxBudget, setMaxBudget] = useState<number | null>(null);
  const [moveInWindow, setMoveInWindow] = useState<MoveInWindow>('any');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const renterAccess = useRenterAccess();   // paid renter plans; inert while RENTER_PAYWALL_ENABLED is OFF
  const [withPhotoOnly, setWithPhotoOnly] = useState(false);
  // Elite advanced filters (only shown while the paid renter plans are ON).
  const [petFilters, setPetFilters] = useState<PetFilterKey[]>([]);
  const [genderPref, setGenderPref] = useState<string>('any');
  const [genderAllowedIds, setGenderAllowedIds] = useState<Set<string> | null>(null);
  const [scheduleFilters, setScheduleFilters] = useState<ScheduleFilterKey[]>([]);
  const [budgetCap, setBudgetCap] = useState<string>('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const verificationStatuses = useVerificationStatuses(useMemo(() => cards.map((c) => c.id), [cards]));
  const verifiedFilterAllowed = verifiedFilterAllowedForRenter();

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    fetchMyProfileRow().then(({ data }) => {
      if (cancelled || !data) return;
      const pref = (data as any).gender_filter_opt_in === true && (data as any).household_gender_preference ? String((data as any).household_gender_preference) : 'any';
      setGenderPref(pref);
    });
    return () => { cancelled = true; };
  }, [user?.id]);

  const handleGenderPrefChange = useCallback(async (next: string) => {
    setGenderPref(next);
    if (!user?.id) return;
    await supabase.from('profiles').update(withGenderOptIn({ household_gender_preference: next }) as any).eq('user_id', user.id);
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id || cards.length === 0) {
      setGenderAllowedIds(null);
      return;
    }
    let cancelled = false;
    filterRoommateCandidateIds(cards.map((c) => c.id), { viewerPref: genderPref }).then((res) => {
      if (cancelled) return;
      if (res.ok) setGenderAllowedIds(res.allowed);
    });
    return () => { cancelled = true; };
  }, [user?.id, cards, genderPref]);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(new Set()); // passed or blocked this session
  // Last like/pass this session, for Undo (server: undo_last_swipe, draft 80).
  const [lastSwipe, setLastSwipe] = useState<{ card: RoommateCard; action: 'like' | 'pass' } | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [whyOpenId, setWhyOpenId] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<RoommateCard | null>(null);
  const [deckMode, setDeckMode] = useState<DeckMode>('normal');
  const [deckMeta, setDeckMeta] = useState<DeckMeta | null>(null);
  const [alertOn, setAlertOn] = useState(false);
  const [busy, setBusy] = useState<'widen' | 'look_again' | 'alert' | null>(null);
  const loadSeqRef = useRef(0);

  const load = useCallback(async (mode: DeckMode = 'normal') => {
    if (!user) { setLoading(false); return; }
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const data = await withLoadTimeout(
        getSwipeDeck(user.id, undefined, maxBudget ? { budgetMax: maxBudget } : undefined, mode, { ignoreSessionSeen: true, autoLoop: true }),
        15000,
        'Loading is taking longer than expected. Please try again.',
      );
      if (seq !== loadSeqRef.current) return;
      setCards((data || []).map((p: any, i: number) => ({ ...mapToCard(p), deckRank: i })));
      setDeckMode(mode);
      const meta = getLastDeckMeta();
      setDeckMeta(meta);
      // CTO-230: opening on an empty unseen deck starts a restart, in a new random order.
      if (meta.looped && (data || []).length > 0) { if (!restartOrderRef.current) startRestart(data as { id: string }[]); }
      else if (!(meta.looped)) { restartOrderRef.current = null; setRestartOrderIds(null); }
      setVisibleCount(PAGE_SIZE);
    } catch (e: any) {
      if (seq !== loadSeqRef.current) return;
      if (isInvalidAuthError(e)) {
        setError(null);
        try { navigation.navigate('Login' as any); } catch { /* no-op */ }
        return;
      }
      setError(e?.message || 'Could not load roommates');
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  }, [user?.id, maxBudget]);

  useEffect(() => { load('normal'); }, [load]);
  // Quick match pop-up answer saved: refetch and re-rank the deck with the new answer right away.
  const loadRef = useRef(load);
  loadRef.current = load;
  const deckModeRef = useRef(deckMode);
  deckModeRef.current = deckMode;
  useEffect(() => subscribeQuickMatchAnswerSaved(() => { void loadRef.current(deckModeRef.current); }), []);
  useEffect(() => { if (user) getNewMatchAlert(user.id).then(setAlertOn).catch(() => {}); }, [user?.id]);

  const onWiden = async () => { setBusy('widen'); try { await load('widened'); } finally { setBusy(null); } };
  const onLookAgain = async () => { setBusy('look_again'); try { await load('look_again'); } finally { setBusy(null); } };
  const onToggleAlert = async (enabled: boolean) => {
    if (!user) return;
    setBusy('alert');
    try { await setNewMatchAlert(user.id, enabled, maxBudget ? { budgetMax: maxBudget } : undefined); setAlertOn(enabled); notify(enabled ? 'We\u2019ll let you know when new people join' : 'Notifications off'); }
    catch (e: any) { notify(e?.message || 'Could not save'); }
    finally { setBusy(null); }
  };

  const neighborhoods = useMemo(() => {
    const set = new Set<string>();
    cards.forEach((c) => { if (c.neighborhood) set.add(c.neighborhood); });
    return Array.from(set).sort();
  }, [cards]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    const windowDays = moveInWindow === 'any' ? null : parseInt(moveInWindow, 10);
    const windowMs = windowDays ? windowDays * 24 * 60 * 60 * 1000 : null;
    const cap = parseInt(budgetCap, 10);
    const searchedCity = cityNamedInSearch(search);
    let list = cards.filter((c) => {
      if (searchedCity) {
        if (!recordInBrowseCity(c.city, searchedCity)) return false;
      } else {
        if (browseCity && !recordInBrowseCity(c.city, browseCity)) return false;
        if (q && !`${c.name} ${c.neighborhood}`.toLowerCase().includes(q)) return false;
      }
      if (neighborhood && c.neighborhood !== neighborhood) return false;
      if (maxBudget && c.budgetMin && c.budgetMin > maxBudget) return false;
      // Elite verified filter: server-trusted phone/ID status only (never users.verification jsonb).
      if (verifiedOnly && verifiedFilterAllowed && verificationStatuses[c.id]?.id !== true) return false;
      if (withPhotoOnly && !c.photo) return false;
      if (!passesAdvancedFilters(c.profileRow, { pets: petFilters, schedule: scheduleFilters })) return false;
      if (genderAllowedIds && !genderAllowedIds.has(c.id)) return false;
      if (!isNaN(cap) && cap > 0 && c.budgetMin && c.budgetMin > cap) return false;
      if (windowMs) {
        if (!c.moveInDate) return false;
        const t = new Date(c.moveInDate).getTime();
        if (isNaN(t)) return false;
        const delta = t - now;
        if (delta < -7 * 24 * 60 * 60 * 1000 || delta > windowMs) return false;
      }
      return true;
    });
    if (sort === 'match') {
      // CTO-66: keep the smart deck order from getSwipeDeck (Pi rerank included) instead of re-sorting by score,
      // then place boosted profiles after it, capped at ~1 in 3 slots. Scores are not changed.
      list = promotePriority(list, (c) => !!c.priority && !c.boosted);
      list = placeBoostedFairly(list, (c) => !!c.boosted || liveBoosts.has(String(c.id)), user?.id ?? '');
    }
    else if (sort === 'budget_low') list = [...list].sort((a, b) => (a.budgetMin || 0) - (b.budgetMin || 0));
    else if (sort === 'budget_high') list = [...list].sort((a, b) => (b.budgetMax || 0) - (a.budgetMax || 0));
    return list;
  }, [cards, search, neighborhood, maxBudget, moveInWindow, verifiedOnly, verifiedFilterAllowed, verificationStatuses, withPhotoOnly, budgetCap, sort, petFilters, scheduleFilters, browseCity, genderAllowedIds, liveBoosts, user?.id]);

  const advancedActiveCount =
    (verifiedOnly ? 1 : 0) +
    (withPhotoOnly ? 1 : 0) +
    (budgetCap ? 1 : 0) +
    petFilters.length + scheduleFilters.length + (genderPref !== 'any' ? 1 : 0);

  const visible = filtered.filter((c) => !hiddenIds.has(c.id)).slice(0, visibleCount);
  // CTO-66: record profile-card views for the cards on screen (server keeps one per viewer per person per ET day).
  const visibleIdsKey = visible.map((c) => c.id).join(',');
  useEffect(() => {
    if (!user?.id || !visibleIdsKey) return;
    for (const id of visibleIdsKey.split(',')) {
      if (id && id !== user.id) recordProfileCardView(id).catch(() => {});
    }
  }, [user?.id, visibleIdsKey]);
  const hasMore = filtered.length > visibleCount;

  const clearFilters = () => {
    setSearch(''); if (citySearchRef.current) { setManualBrowseCity(undefined); citySearchRef.current = false; } setNeighborhood(''); setMaxBudget(null); setMoveInWindow('any');
    setVerifiedOnly(false); setWithPhotoOnly(false); setBudgetCap(''); setPetFilters([]); setScheduleFilters([]); void handleGenderPrefChange('any');
    setSort('match'); setVisibleCount(PAGE_SIZE);
  };

  const onView = (c: RoommateCard) => {
    if (!c?.id) { notify('Could not open this profile'); return; }
    try {
      navigation.navigate('WebRoommateDetail' as any, { userId: c.id });
    } catch (err: any) {
      console.warn('[WebRoommates] navigate failed', err);
      notify(err?.message || 'Could not open this profile');
    }
  };
  const hide = (id: string) => setHiddenIds((prev) => { const next = new Set(prev); next.add(id); return next; });
  const onPass = async (c: RoommateCard) => {
    if (!user) return;
    // Parity with native RoommatesScreen: swiping needs the Silver profile tier.
    if (!guardProfileGate('swipe')) return;
    recordQuickMatchSwipe();
    if (user.piChatLearningOptIn === true) { void persistPiSwipeSignal(user.id, c, 'pass', true).then(setPiSkipSignals); }
    hide(c.id);
    try { await sendPass(user.id, c.id, c.match, undefined, undefined, c.matchKnown ? c.match : null); setLastSwipe({ card: c, action: 'pass' }); }
    catch (err: any) {
      setHiddenIds((prev) => { const next = new Set(prev); next.delete(c.id); return next; });
      notify(err?.message || 'Could not pass');
    }
  };
  const onLike = async (c: RoommateCard, e?: any) => {
    e?.stopPropagation?.();
    if (!user || likedIds.has(c.id)) return;
    if (!guardProfileGate('swipe')) return;
    recordQuickMatchSwipe();
    if (user.piChatLearningOptIn === true) { void persistPiSwipeSignal(user.id, c, 'like', true).then(setPiSkipSignals); }
    setLikedIds((prev) => { const next = new Set(prev); next.add(c.id); return next; });
    try { await sendLike(user.id, c.id, c.match, undefined, undefined, c.matchKnown ? c.match : null); setLastSwipe({ card: c, action: 'like' }); }
    catch (err: any) {
      setLikedIds((prev) => { const next = new Set(prev); next.delete(c.id); return next; });
      notify(err?.message || 'Could not send like');
    }
  };

  const onUndo = async () => {
    if (!user || !lastSwipe || undoing) return;
    setUndoing(true);
    try {
      const undone = await undoLastAction(user.id);
      const id = String(undone?.recipient_id ?? lastSwipe.card.id);
      setHiddenIds((prev) => { const next = new Set(prev); next.delete(id); return next; });
      setLikedIds((prev) => { const next = new Set(prev); next.delete(id); return next; });
      setSwipeDoneIds((prev) => { const next = new Set(prev); next.delete(id); return next; });
      setSwipeUndoFrontId(id);
      setLastSwipe(null);
      // Undo restores the card without a toast.
    } catch (err: any) {
      notify(err?.message || 'Could not undo');
      setLastSwipe(null);
    } finally {
      setUndoing(false);
    }
  };

  const monFlags = useMonetizationFlags();
  const [superTarget, setSuperTarget] = useState<RoommateCard | null>(null);
  const [sentSuperIds, setSentSuperIds] = useState<Set<string>>(new Set());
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

  // Super message from the swipe bar: opens the Super message composer modal.
  const onSuperLike = (c: RoommateCard) => {
    if (!user) return;
    if (!guardProfileGate('super_interest')) return;
    setSuperTarget(c);
  };

  // Roommate card swipe deck (Dec 27): Swipe view by default, List keeps the full grid.
  const [storedViewMode, setViewMode] = useState<SwipeViewMode>('swipe');
  // List view is retained for desktop and is on hold on mobile.
  const mobileDeckLayout = Platform.OS !== 'web' || width < 1024;
  const viewMode: SwipeViewMode = mobileDeckLayout ? 'swipe' : storedViewMode;
  const [swipeDoneIds, setSwipeDoneIds] = useState<Set<string>>(new Set());
  // Undo in Swipe view: the restored card is pinned to the front of the deck until the next swipe.
  const [swipeUndoFrontId, setSwipeUndoFrontId] = useState<string | null>(null);
  const piSessionSeedRef = useRef(`web-rm-${Date.now().toString(36)}`);
  const [piSkipSignals, setPiSkipSignals] = useState<PiSwipeSignal[]>([]);
  useEffect(() => {
    if (!user?.id || user?.piChatLearningOptIn !== true) { setPiSkipSignals([]); return; }
    void loadPiSkipSignals(user.id, true).then(setPiSkipSignals);
  }, [user?.id, user?.piChatLearningOptIn]);
  // Blocked this session: never brought back by the deck auto-loop.
  const [blockedRoommateIds, setBlockedRoommateIds] = useState<Set<string>>(new Set());
  const deckLoopArmed = useRef(true);
  // CTO-230: stored order of the current restart (null = first pass, best-match ranking). Set once per restart,
  // so re-renders, refetches and Undo keep the same order. Only the Swipe view uses it; List keeps its sort.
  const [restartOrderIds, setRestartOrderIds] = useState<string[] | null>(null);
  const restartOrderRef = useRef<string[] | null>(null);
  restartOrderRef.current = restartOrderIds;
  const passOrderRef = useRef<string[]>([]);
  const lastSwipedRef = useRef<string | null>(null);
  const startRestart = (eligible: { id: string }[]) => {
    const previousIds = restartOrderRef.current ?? passOrderRef.current;
    const next = shuffleDeckRestart(eligible, { previousIds, lastSwipedId: lastSwipedRef.current }).map((c) => c.id);
    restartOrderRef.current = next;
    setRestartOrderIds(next);
  };
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    try { setViewMode(parseSwipeView(window.localStorage.getItem('@rhome/roommate_view'))); } catch { /* ignore */ }
  }, []);
  const chooseView = (mode: SwipeViewMode) => {
    setViewMode(mode);
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      try { window.localStorage.setItem('@rhome/roommate_view', mode); } catch { /* ignore */ }
    }
  };
  const mobileDeck = Platform.OS === 'web' && width < 768;
  const desktopWeb = Platform.OS === 'web' && width >= 768;
  const renterShortlist = useLocalDeckShortlist(user?.id, 'roommates');
  const deckReducedMotion = useDeckReducedMotion();
  const [renterProfile, setRenterProfile] = useState<RoommateCard | null>(null);
  const renterMatches = useRenterDeckMatches(user?.id, likedIds.size);
  const renterHostViewer = viewerIsHostSide(user as any);
  const renterMenu = useDeckProfileMenu(
    renterProfile ? { id: renterProfile.id, name: renterProfile.name.split(' ')[0], kind: 'user' } : null,
    user?.id,
    (target) => {
      hide(target.id);
      setBlockedRoommateIds((prev) => new Set(prev).add(target.id));
      setRenterProfile(null);
    },
  );
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const savedRoommateIds = renterShortlist.ids;
  const toggleSavedRoommate = renterShortlist.toggle;

  const sharedRenterDetails = (c: RoommateCard) => ({
    age: renterAgeForViewer(user as any, { id: c.id, age: c.age }),
    occupation: c.whatIDo || c.work || null,
    gender: c.genderLabel || null,
    zodiac: c.zodiac ? c.zodiac.charAt(0).toUpperCase() + c.zodiac.slice(1) : null,
  });
  const renterTags = (c: RoommateCard): string[] => {
    const pr: any = c.profileRow || {};
    const life: string[] = [];
    const add = (label: string, v: any) => {
      if (v === null || v === undefined || v === '') return;
      const t = typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v).replace(/_/g, ' ');
      life.push(label + ': ' + t.charAt(0).toUpperCase() + t.slice(1));
    };
    const clean = cleanlinessWord(pr.cleanliness); if (clean) life.push(clean);
    add('Sleep', pr.sleep_schedule);
    const noise = noiseWord(pr.noise_tolerance); if (noise) life.push(noise);
    add('Smoking', pr.smoking);
    add('Pets', pr.pets_okay ?? pr.pets);
    add('Guests', pr.guest_policy ?? pr.guests);
    const hoods: string[] = Array.isArray(pr.preferred_neighborhoods) ? pr.preferred_neighborhoods.filter((h: any) => typeof h === 'string' && h) : [];
    return Array.from(new Set([...(hoods.length > 1 ? ['Wants: ' + hoods.slice(0, 3).join(', ')] : []), ...life, ...(c.tags || [])])).map(String).slice(0, 8);
  };

  const renderRoommateCard = (c: RoommateCard, cardWidth: string, inSwipeDeck = false) => {
                const chips = [
                  c.work || '',
                  c.genderLabel || '',
                ].filter(Boolean);
                const isLiked = likedIds.has(c.id);
    if (inSwipeDeck) {
      const photos = (c.photos?.length ? c.photos : c.photo ? [c.photo] : []) as string[];
      return (
        <SharedRoommateCard
          key={c.id}
          role={renterHostViewer ? 'host' : 'renter'}
          testID={'roommate-card-' + c.id}
          viewTestID={'roommate-view-' + c.id}
          nameTestID={'roommate-name-' + c.id}
          firstName={c.name}
          photos={photos}
          onOpen={() => setRenterProfile(c)}
          match={c.match > 0 && c.matchKnown ? c.match : null}
          matchLabel={c.match > 0 && !c.matchKnown ? 'New' : undefined}
          idChecked={verificationStatuses[c.id]?.id === true}
          moveIn={c.moveInDate ? formatRoommateMoveIn(c.moveInDate) : null}
          location={c.neighborhood}
          bio={!renterHostViewer ? c.bio : hostSafeText(c.bio)}
          tags={!renterHostViewer ? renterTags(c) : renterTags(c).filter((t) => !!hostSafeText(t))}
          budget={c.budget}
          stacked={1}
          bookmark={{
            saved: savedRoommateIds.has(c.id),
            onToggle: () => toggleSavedRoommate(c.id),
            reducedMotion: deckReducedMotion,
            testID: 'roommate-shortlist-' + c.id,
          }}
          renterDetails={renterHostViewer ? undefined : sharedRenterDetails(c)}
          photoBadge={(c.boosted || liveBoosts.has(String(c.id))) ? (
            <View style={{ position: 'absolute', bottom: 12, left: 12, zIndex: 3 }} pointerEvents="none"><BoostedBadge /></View>
          ) : null}
          extras={c.alsoHosting ? <Text style={{ fontSize: 14, color: '#5F6368' }} testID="deck-also-hosting">Also hosting</Text> : null}
        />
      );
    }
                return (
                  <View key={c.id} style={[s.card, { width: cardWidth as any, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB' }]} testID={`roommate-card-${c.id}`}>
                    <Pressable
                      onPress={() => onView(c)}
                      accessibilityRole="button"
                      accessibilityLabel={`View ${c.name}'s profile`}
                    >
                      <CardPhotoCarousel
                        photos={c.photos}
                        fallbackPhoto={c.photo}
                        style={[s.photoBox, inSwipeDeck ? (desktopWeb ? s.photoBoxSwipeDesktop : s.photoBoxSwipeMobile) : null]}
                        placeholder={(
                          <View style={[s.photoFallback, { backgroundColor: '#E8E8E4' }]}>
                            <Text style={[s.fallbackInitials, { color: '#4A4F55' }]}>{c.name[0]?.toUpperCase() || 'R'}</Text>
                          </View>
                        )}
                        accessibilityLabel={`Photo of ${c.name}`}
                        testID={'roommate-photos-' + c.id}
                        imagePosition="center 20%"
                      >
                    {/* Match % on the front of the card (Dec 28 2026): color-coded pill on the photo, "New" until enough answers exist. */}
                    {c.match > 0 ? (
                      <View style={s.cardPhotoMatch} pointerEvents="none" testID={'roommate-match-' + c.id}>
                        {c.match > 0 && !c.matchKnown ? (
                          <View style={[s.cardMatchPill, { backgroundColor: '#FFF0EE' }]}>
                            <Text style={[s.cardMatchPillText, { color: '#C62F28' }]} accessibilityLabel="Not enough profile answers to score yet">New</Text>
                          </View>
                        ) : c.match > 0 && c.matchKnown ? (
                          <View style={[s.cardMatchPill, { backgroundColor: matchTone(c.match).bg }]}>
                            <Feather name="heart" size={13} color={matchTone(c.match).fg} />
                            <Text style={[s.cardMatchPillText, { color: matchTone(c.match).fg }]}>{c.match}% Match</Text>
                          </View>
                        ) : null}
                      </View>
                    ) : null}
                      </CardPhotoCarousel>
                    </Pressable>
                    {/* M4: actions are siblings of the profile button, never nested inside it */}
                    {/* R1 Clean Profile: ROOMMATE tag, neighborhood pill and 44px more-options button sit on the photo. */}
                    <View style={s.cardPhotoTopLeft} pointerEvents="none">
                      <ListingTypeTag label="ROOMMATE" variant="photoDark" />
                    </View>
                    {/* CTO-66: Boosted badge, second row top-left (spec 4), rendered once on the photo. */}
                    {(c.boosted || liveBoosts.has(String(c.id))) ? (
                      <View style={{ position: 'absolute', top: 48, left: 12, zIndex: 4 }} pointerEvents="none">
                        <BoostedBadge />
                      </View>
                    ) : null}
                    <View style={s.cardPhotoTopRight} pointerEvents="box-none">
                      {c.neighborhood ? (
                        <View style={s.cardHoodPill} pointerEvents="none">
                          <Text style={s.cardHoodTop} numberOfLines={1}>{c.neighborhood.toUpperCase()}</Text>
                        </View>
                      ) : null}
                      <Pressable
                        onPress={() => { if (!user?.id) { notify('Please sign in to report or block'); return; } setReportTarget(c); }}
                        accessibilityRole="button"
                        accessibilityLabel={`More options for ${c.name}: report or block`}
                        testID={`more-${c.id}`}
                        style={s.reportBtn}
                      >
                        <Feather name="more-horizontal" size={18} color="#111111" />
                      </Pressable>
                    </View>
                    {/* M4: actions are siblings of the profile button, never nested inside it */}
                    <View style={s.cardBody}>
                      <Pressable onPress={() => onView(c)}>
                        <View style={s.nameBudgetRow}>
                          <Text style={s.cardName} numberOfLines={1}>{nameWithAge(c.name, renterAgeForViewer(user as any, { id: c.id, age: c.age }))}</Text>
                          {c.budget ? (
                            <Text style={s.cardBudget} numberOfLines={1}>{c.budget.replace(/\/mo/i, '')}<Text style={s.cardMo}>/mo</Text></Text>
                          ) : null}
                        </View>
                        {/* R1 identity line: the same neighborhood, status, hosting, work, zodiac, verified and move-in items as one wrapping row. */}
                        <View style={s.identityLine}>
                        {/* Neighborhood already sits in the pill on the photo; don't repeat it right below. */}
                        {c.alsoHosting ? <Text style={s.cardSubLine} testID="deck-also-hosting">Also hosting</Text> : null}
                        {c.whatIDo ? (
                          <View style={s.idItem}>
                            <Feather name="briefcase" size={14} color="#4A4F55" />
                            <Text style={[s.cardSubLine, { flexShrink: 1 }]}>{c.whatIDo}</Text>
                          </View>
                        ) : null}
                        {c.zodiac ? <Text style={s.cardSubLine} numberOfLines={1}>{c.zodiac.charAt(0).toUpperCase() + c.zodiac.slice(1)}</Text> : null}
                        {isVerifiedStatus(verificationStatuses[c.id]) ? (
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }} testID={'roommate-verified-' + c.id} accessibilityLabel="Verified">
                            <Feather name="check-circle" size={15} color="#15803D" />
                            <Text style={s.cardSubLine}>Verified</Text>
                          </View>
                        ) : null}
                        {c.moveInDate && formatRoommateMoveIn(c.moveInDate) ? (
                          <View style={s.idItem}>
                            <Feather name="calendar" size={14} color="#4A4F55" />
                            <Text style={s.cardSubLine} testID={'roommate-movein-' + c.id}>{formatRoommateMoveIn(c.moveInDate)}</Text>
                          </View>
                        ) : null}
                        </View>
                        {c.bio ? <Text style={s.cardBio} numberOfLines={inSwipeDeck ? 1 : 2} testID={'roommate-bio-' + c.id}>{c.bio}</Text> : null}
                        {c.lookingFor && !isRedundantLookingFor(c.lookingFor) ? <Text style={s.cardSubLine} numberOfLines={1}>{'Looking for: ' + c.lookingFor}</Text> : null}
                        {c.why && c.why.length && c.why[0] !== c.transitWhy ? (
                          <View style={s.whyRow}>
                            <Feather name="star" size={14} color="#4A4F55" style={{ marginTop: 2 } as any} />
                            <Text style={[s.cardSubLine, { flex: 1 }]} numberOfLines={2} testID={'roommate-why-' + c.id}>{c.why[0]}</Text>
                          </View>
                        ) : null}
                      </Pressable>
                      {(() => {
                        const pr: any = c.profileRow || {};
                        const life: string[] = [];
                        const add = (label: string, v: any) => { if (v === null || v === undefined || v === '') return; const t = typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v).replace(/_/g, ' '); life.push(label + ': ' + t.charAt(0).toUpperCase() + t.slice(1)); };
                        { const w = cleanlinessWord(pr.cleanliness); if (w) life.push(w); }
                        add('Sleep', pr.sleep_schedule);
                        { const w = noiseWord(pr.noise_tolerance); if (w) life.push(w); }
                        add('Smoking', pr.smoking);
                        add('Pets', pr.pets_okay ?? pr.pets);
                        add('Guests', pr.guest_policy ?? pr.guests);
                        const hoods: string[] = Array.isArray(pr.preferred_neighborhoods) ? pr.preferred_neighborhoods.filter((h: any) => typeof h === 'string' && h) : [];
                        const all = [...(hoods.length > 1 ? ['Wants: ' + hoods.slice(0, 3).join(', ')] : []), ...life, ...(c.tags || [])];
                        const uniq = Array.from(new Set(all)).slice(0, 8);
                        if (!uniq.length) return null;
                        return (
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 6 }} testID={'roommate-tags-' + c.id}>
                          {uniq.map((t) => (
                            <View key={t} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' }}>
                              <Feather name={roommateTagIcon(t) as any} size={14} color={t.startsWith('Wants:') ? '#C62F28' : '#4A4F55'} />
                              <Text style={{ fontSize: 14, fontWeight: t.startsWith('Wants:') ? '700' : '600', color: t.startsWith('Wants:') ? '#111111' : '#1F2937', flexShrink: 1 }}>{t}</Text>
                            </View>
                          ))}
                        </View>
                        );
                      })()}

                      {c.trains.length > 0 || c.transitWhy ? (
                        <SubwayBullets lines={c.trains} commuteText={c.transitWhy || undefined} />
                      ) : null}

                      {chips.length > 0 ? <AttributeChips items={chips} /> : null}

                      <PiTriggerStrip
                        title="HOW PI RANKED THIS"
                        onPress={() => setPiCard(c)}
                        testID={`why-${c.id}`}
                        variant="r1"
                      />
                    </View>

                    {/* Swipe view uses the single 4-button bar under the deck; List view keeps Pass / Interested. */}
                    {inSwipeDeck ? null : (
                    <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#E4E6EB' }}>
                      <Pressable
                        onPress={() => onPass(c)}
                        accessibilityRole="button"
                        accessibilityLabel={`Pass on ${c.name}`}
                        testID={`pass-${c.id}`}
                        style={{ flex: 1, minHeight: 46, borderRadius: 12, backgroundColor: '#F2F3F5', borderWidth: 1, borderColor: '#E5E7EB', alignItems: 'center', justifyContent: 'center' }}
                      >
                        <Text style={{ fontSize: 15, fontWeight: '700', color: '#111111' }}>Pass</Text>
                      </Pressable>
                      {monFlags.superMessageEnabled ? (
                        <Pressable
                          onPress={() => onSuperLike(c)}
                          disabled={sentSuperIds.has(c.id)}
                          accessibilityRole="button"
                          accessibilityLabel={sentSuperIds.has(c.id) ? 'Super sent to ' + c.name : 'Super message ' + c.name}
                          testID={`super-${c.id}`}
                          style={{ flex: 1, minHeight: 46, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center', opacity: sentSuperIds.has(c.id) ? 0.55 : 1 }}
                        >
                          <Text style={{ fontSize: 15, fontWeight: '700', color: '#111111' }}>{sentSuperIds.has(c.id) ? 'Super sent' : 'Super'}</Text>
                        </Pressable>
                      ) : null}
                      <Pressable
                        onPress={() => { if (!isLiked) onLike(c); }}
                        disabled={isLiked}
                        accessibilityRole="button"
                        accessibilityLabel={isLiked ? `Interested in ${c.name}` : `Interested in ${c.name}`}
                        testID={`like-${c.id}`}
                        style={{ flex: 1.6, minHeight: 46, borderRadius: 12, backgroundColor: palette.coral, alignItems: 'center', justifyContent: 'center', opacity: isLiked ? 0.65 : 1 }}
                      >
                        <Text style={{ fontSize: 15, fontWeight: '800', color: '#111111' }}>{isLiked ? 'Interested ✓' : 'Interested'}</Text>
                      </Pressable>
                    </View>
                    )}
                  </View>
                )  };


  // Option H1 browse-before-signup (Dec 27 2026): signed-out visitors can open Discover, and roommate swiping
  // asks for a free account with contextual copy instead of showing an empty "No roommates found" deck.
  if (!user?.id) {
    const goAuth = (key: string) => { try { navigation.navigate(key as any); } catch { /* no-op */ } };
    return (
      <Wrap>
        <View style={{ alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 }} testID="roommates-guest-prompt">
          <Feather name="users" size={40} color={C.ink3} />
          <Text style={{ fontSize: 20, fontWeight: '800', color: C.ink, textAlign: 'center' }}>Sign up to save rooms and unlock roommate swiping.</Text>
          <Sub style={{ textAlign: 'center', maxWidth: 420 }}>Create a free account to swipe on compatible NYC roommates and see your Pi matches.</Sub>
          <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap', justifyContent: 'center', marginTop: 8 }}>
            <Button label="Create free account" onPress={() => goAuth('WebSignUp')} />
            <Button label="Log in" variant="outline" onPress={() => goAuth('Login')} />
          </View>
        </View>
      </Wrap>
    );
  }

  // Auto-loop the swipe deck (Dec 28 2026): when every card has been swiped and some were only passed on,
  // bring those passed profiles back from the start. Liked, matched and blocked people stay out.
  // If nobody is eligible, the existing empty / clear-filters state stays.
  useEffect(() => {
    if (viewMode !== 'swipe' || loading) return;
    if (filtered.length === 0) return;
    const exclude = new Set<string>([...hiddenIds, ...swipeDoneIds]);
    const remaining = filtered.filter((c) => !exclude.has(c.id));
    if (remaining.length > 0) { deckLoopArmed.current = true; return; }
    if (!deckLoopArmed.current) return;
    const loop = deckLoopCandidates(filtered, { passedIds: exclude, likedIds, blockedIds: blockedRoommateIds });
    if (!loop.length) return;
    deckLoopArmed.current = false;
    startRestart(loop);
    const ids = new Set(loop.map((c) => c.id));
    setHiddenIds((prev) => { const next = new Set(prev); ids.forEach((id) => next.delete(id)); return next; });
    setSwipeDoneIds((prev) => { const next = new Set(prev); ids.forEach((id) => next.delete(id)); return next; });
    notify(DECK_LOOP_NOTE);
  }, [viewMode, loading, filtered, hiddenIds, swipeDoneIds, likedIds, blockedRoommateIds]);

  if (loading) {
    return (
      <Wrap>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 48 }}>
          <ActivityIndicator color={C.primary} />
          <Sub style={{ marginTop: 12 }}>Finding your matches…</Sub>
        </View>
      </Wrap>
    );
  }

  if (error) {
    return (
      <Wrap>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 48 }}>
          <Sub style={{ marginBottom: 12 }}>{error}</Sub>
          <Button label="Try again" onPress={() => load(deckMode)} />
        </View>
      </Wrap>
    );
  }

  // Errol (Dec 27): mobile web roommate cards use the rich original app card layout (all fields), not the stripped swipe deck.
  if (false && mobileDeck) {
    const deckCards = filtered.filter((c) => !hiddenIds.has(c.id));
    const activeCount = (neighborhood ? 1 : 0) + (maxBudget ? 1 : 0) + (moveInWindow !== 'any' ? 1 : 0);
    return (
      <Wrap>
        <RenterGateArea reason="roommate_swipe" mode="blur">
        <View style={{ backgroundColor: MD.canvas, paddingBottom: 24 }} testID="mobile-roommates-screen">
          <MobileDiscoverFilterStrip
            count={activeCount}
            onOpenFilters={() => setMobileFiltersOpen((v) => !v)}
            chips={[
              { key: 'neighborhood', label: neighborhood || 'Neighborhood', active: !!neighborhood, onPress: () => setMobileFiltersOpen(true) },
              { key: 'budget', label: 'Budget', active: !!maxBudget, onPress: () => setMobileFiltersOpen(true) },
              { key: 'movein', label: moveInWindow === 'any' ? 'Move-in' : MOVE_IN_LABELS[moveInWindow], active: moveInWindow !== 'any', onPress: () => setMobileFiltersOpen(true) },
            ]}
          />
          {mobileFiltersOpen ? (
            <View style={mrs.sheet} testID="mobile-roommates-filters">
              <Text style={mrs.sheetTitle}>Filters{activeCount ? ' · ' + activeCount : ''}</Text>
              <Text style={mrs.label}>Neighborhood</Text>
              <View style={mrs.row}>
                <Pressable onPress={() => setNeighborhood('')} style={[mrs.choice, !neighborhood && mrs.choiceOn]}><Text style={mrs.choiceText}>Any</Text></Pressable>
                {neighborhoods.slice(0, 8).map((n) => (
                  <Pressable key={n} onPress={() => setNeighborhood(n)} style={[mrs.choice, neighborhood === n && mrs.choiceOn]}><Text style={mrs.choiceText}>{n}</Text></Pressable>
                ))}
              </View>
              <Text style={mrs.label}>Move-in</Text>
              <View style={mrs.row}>
                {(['any', '30', '60', '90'] as MoveInWindow[]).map((k) => (
                  <Pressable key={k} onPress={() => setMoveInWindow(k)} style={[mrs.choice, moveInWindow === k && mrs.choiceOn]}><Text style={mrs.choiceText}>{MOVE_IN_LABELS[k]}</Text></Pressable>
                ))}
              </View>
              <View style={{ marginTop: 14 }}>
                <RenterGenderPrefControl
                  value={genderPref}
                  onChange={handleGenderPrefChange}
                  userId={user?.id}
                  onSelfGenderSaved={(gender) => applyLocalProfileData({ gender })}
                  compact
                  testIDPrefix='mobile-roommates-gender-pref'
                />
              </View>
              <View style={mrs.footer}>
                <Pressable onPress={() => { setNeighborhood(''); setMoveInWindow('any'); setMaxBudget(null); void handleGenderPrefChange('any'); }} style={mrs.reset}><Text style={mrs.resetText}>Reset</Text></Pressable>
                <Pressable onPress={() => setMobileFiltersOpen(false)} style={mrs.show}><Text style={mrs.showText}>Show roommates</Text></Pressable>
              </View>
            </View>
          ) : null}
          {loading ? (
            <View style={{ padding: 40, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
          ) : error ? (
            <View style={{ padding: 24, alignItems: 'center' }}><Sub>{error}</Sub><Button label="Try again" onPress={() => load(deckMode)} /></View>
          ) : (
            <MobileRoommateDeck
              cards={deckCards.map((c) => ({
                id: c.id,
                name: c.name,
                displayName: nameWithAge(c.name, renterAgeForViewer(user as any, { id: c.id, age: c.age })),
                neighborhood: c.neighborhood,
                budget: c.budget,
                moveIn: c.moveInDate ? formatRoommateMoveIn(c.moveInDate) ?? undefined : undefined,
                commute: c.transitWhy,
                tags: c.tags || [],
                photo: c.photo,
                piTake: c.why && c.why.length ? c.why[0] : undefined,
                match: c.match,
                matchKnown: c.matchKnown,
              }))}
              savedIds={savedRoommateIds}
              onPass={(id) => { const c = deckCards.find((x) => x.id === id); if (c) void onPass(c); }}
              onSave={toggleSavedRoommate}
              onConnect={(id) => { const c = deckCards.find((x) => x.id === id); if (c) void onLike(c); }}
              onOpen={(id) => { const c = deckCards.find((x) => x.id === id); if (c) onView(c); }}
            />
          )}
        </View>
        </RenterGateArea>
      </Wrap>
    );
  }

  const openRenterMessage = (c: RoommateCard) => {
    setRenterProfile(null);
    navigation.navigate('WebMessages' as any, { matchId: renterMatches[c.id], participantId: c.id });
  };
  const renterShortlistEntries = cards.filter((c) => renterShortlist.ids.has(c.id) && !blockedRoommateIds.has(c.id)).map((c) => ({
    id: c.id,
    name: c.name.split(' ')[0],
    subtitle: [c.budget, c.neighborhood].filter(Boolean).join(' · '),
    onOpen: () => setRenterProfile(c),
    onLike: () => { void likeRenterProfile(c); },
    likeDisabled: likedIds.has(c.id) || !!renterMatches[c.id],
  }));
  function likeRenterProfile(c: RoommateCard) {
    setRenterProfile(null);
    lastSwipedRef.current = c.id;
    setSwipeUndoFrontId(null);
    setSwipeDoneIds((prev) => new Set(prev).add(c.id));
    if (!likedIds.has(c.id)) void onLike(c);
  }
  function renderRenterRail() {
    const likes = cards.filter((c) => likedIds.has(c.id) && !renterMatches[c.id] && !blockedRoommateIds.has(c.id));
    const matches = cards.filter((c) => !!renterMatches[c.id] && !blockedRoommateIds.has(c.id));
    return (
      <>
        <DeckShortlistRail entries={renterShortlistEntries} onSeeAll={() => renterShortlist.setOpen(true)} testIDPrefix="renter-roommates" />
        <View style={deckRailStyles.card}>
          <Text style={deckPanelStyles.heading}>Your likes ({likes.length})</Text>
          <Text style={deckPanelStyles.text}>Private until a like is mutual.</Text>
          {likes.length === 0 ? <Text style={deckPanelStyles.text}>No likes yet.</Text> : likes.slice(0, 5).map((c) => (
            <Pressable key={c.id} accessibilityRole="button" style={deckRailStyles.person} onPress={() => setRenterProfile(c)}>
              <Text style={deckPanelStyles.text}>{c.name.split(' ')[0]}</Text>
            </Pressable>
          ))}
        </View>
        <View style={deckRailStyles.card}>
          <Text style={deckPanelStyles.heading}>Matches ({matches.length})</Text>
          {matches.length === 0 ? <Text style={deckPanelStyles.text}>No matches yet.</Text> : matches.slice(0, 5).map((c) => (
            <View key={c.id} style={deckRailStyles.person}>
              <Pressable accessibilityRole="button" onPress={() => setRenterProfile(c)}><Text style={deckPanelStyles.text}>{c.name.split(' ')[0]}</Text></Pressable>
              <Pressable accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }} onPress={() => openRenterMessage(c)}>
                <Text style={[deckPanelStyles.text, { color: '#C62F28', fontWeight: '600' }]}>Message</Text>
              </Pressable>
            </View>
          ))}
          <Pressable accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }} onPress={() => navigation.navigate('WebMessages' as any)}>
            <Text style={[deckPanelStyles.text, { color: '#C62F28', fontWeight: '600' }]}>Open messages</Text>
          </Pressable>
        </View>
      </>
    );
  }

  const renterComposer = (
      <SuperMessageComposerModal
        visible={Boolean(superTarget)}
        onClose={() => setSuperTarget(null)}
        recipientUserId={superTarget?.id ?? null}
        recipientName={superTarget?.name ?? ''}
        recipientAvatar={superTarget?.photos?.[0] ?? superTarget?.photo ?? null}
        chargingEnabled={monFlags.superMessageChargingEnabled}
        onOpenPlans={() => { try { navigation.navigate('WebPlans'); } catch { /* ignore */ } }}
        onSent={(res) => {
          if (superTarget && res.ok) {
            const id = superTarget.id;
            setSwipeDoneIds((prev) => { const next = new Set(prev); next.add(id); return next; });
            if (res.delivered) {
              setSentSuperIds((prev) => { const next = new Set(prev); next.add(id); return next; });
              notify(SUPER_MESSAGE_COPY.sentToast(res.dailyRemaining ?? 0, res.dailyLimit ?? 5));
            } else {
              notify('Super message not delivered. No credit was used.');
            }
          }
        }}
      />

  );
  return (
    <Wrap>
      <RenterGateArea reason="roommate_swipe" mode="blur">
      <DeckScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ paddingBottom: viewMode === 'swipe' && width < 768 ? 12 : 48 }}>
      {!embedded && !mobileDeck && Platform.OS === 'web' && width >= 1024 && viewMode === 'swipe' ? (
        <View style={{ maxWidth: 1200, alignSelf: 'center', width: '100%', paddingHorizontal: 24 }}>
          {cards.length > 0 ? (
            <View style={deckRailStyles.row}>
              <View style={deckRailStyles.main}>
                <View style={{ width: '100%', maxWidth: 520, alignSelf: 'center' }}><DeckPageHeader title="Roommates" /></View>
              </View>
              <View style={[deckRailStyles.rail, { marginLeft: 24 }]} />
            </View>
          ) : <DeckPageHeader title="Roommates" />}
        </View>
      ) : null}
      <WebProfileCompletionPrompt />
      <QuickMatchQuestionPrompt surface="roommates" />
{!embedded && !mobileDeck && !(viewMode === 'swipe' && width >= 1024) ? (
          <View style={[s.hero, { backgroundColor: '#F2F3F5' }]}>
            <Text style={[s.heroTitle, { color: '#111111' }]}>Find roommates in NYC</Text>
            <Text style={[s.heroSub, { color: '#4A4F55' }]}>Browse compatible roommates by budget, neighborhood, move-in date, and lifestyle.</Text>
          </View>
        ) : null}

{mobileDeckLayout ? (
          <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
            <RenterGroupsCompactHeader
              roommates
              activeFilterCount={advancedActiveCount + (search.trim() ? 1 : 0)}
              onOpenFilters={() => setShowAdvanced(true)}
              onOpenShortlist={() => renterShortlist.setOpen(true)}
              shortlistCount={renterShortlist.ids.size}
            />
            <RenterGroupsFilterSheet roommates visible={showAdvanced} onClose={() => setShowAdvanced(false)} onReset={clearFilters}>
              <View style={[s.search, s.searchNarrow]}>
              <Feather name="search" size={14} color={C.ink3} />
              <TextInput
                accessibilityLabel="Search roommates"
                testID="renter-roommates-filter-search"
                value={search}
                onChangeText={onSearchChange}
                placeholder="Search by name, neighborhood, or city..."
                placeholderTextColor={C.ink3}
                style={s.searchInput as any}
              />
            </View>
              <View style={{ gap: 12 }}>
              <View style={{ marginBottom: 12 }}>
                <RenterGenderPrefControl
                  value={genderPref}
                  onChange={handleGenderPrefChange}
                  userId={user?.id}
                  onSelfGenderSaved={(gender) => applyLocalProfileData({ gender })}
                  testIDPrefix="web-roommates-gender-pref"
                />
              </View>
              <View style={s.advRow}>
                <Pressable style={s.toggleRow} testID="renter-verified-only" accessibilityRole="checkbox" aria-checked={verifiedOnly} onPress={() => { if (!verifiedFilterAllowed) { notify(VERIFIED_FILTER_ELITE_HINT); return; } if (renterAccess.eliteLocked('advanced_filters')) { requestRenterPaywall('advanced_filters'); return; } setVerifiedOnly((v) => !v); }}>
                  <View style={[s.checkbox, verifiedOnly && s.checkboxOn]}>
                    {verifiedOnly ? <Feather name="check" size={12} color="#fff" /> : null}
                  </View>
                  <Text style={s.toggleLabel}>ID checked only{verifiedFilterAllowed ? "" : " · Elite"}</Text>
                </Pressable>
                <Pressable style={s.toggleRow} onPress={() => setWithPhotoOnly((v) => !v)}>
                  <View style={[s.checkbox, withPhotoOnly && s.checkboxOn]}>
                    {withPhotoOnly ? <Feather name="check" size={12} color="#fff" /> : null}
                  </View>
                  <Text style={s.toggleLabel}>With photo</Text>
                </Pressable>
              </View>
              {RENTER_PAYWALL_ENABLED ? (
                <View testID="web-advanced-elite-filters">
                  {([
                    { title: 'Pets', options: PET_FILTER_OPTIONS, value: petFilters as string[], set: (k: string) => setPetFilters((v) => toggleAdvanced(v, k as PetFilterKey)) },
                    { title: 'Schedule', options: SCHEDULE_FILTER_OPTIONS, value: scheduleFilters as string[], set: (k: string) => setScheduleFilters((v) => toggleAdvanced(v, k as ScheduleFilterKey)) },
                  ]).map((row) => (
                    <View key={row.title} style={[s.advRow, { marginTop: 10 }]}>
                      <Text style={[s.toggleLabel, { minWidth: 70 }]}>{row.title}{renterAccess.eliteLocked('advanced_filters') ? ' (Elite)' : ''}</Text>
                      {row.options.map((o) => (
                        <FilterChip
                          key={o.key}
                          label={o.label}
                          icon={renterAccess.eliteLocked('advanced_filters') ? 'lock' : undefined}
                          active={row.value.includes(o.key)}
                          onPress={() => { if (renterAccess.eliteLocked('advanced_filters')) { requestRenterPaywall('advanced_filters'); return; } row.set(o.key); }}
                        />
                      ))}
                    </View>
                  ))}
                </View>
              ) : null}
              <View style={s.advRow}>
                {/* Age min/max hard filter removed: the optional age range is a soft, mutual
                    boost set in Profile → Matching extras, and never hides anyone. */}
                <View style={[s.advField, { flex: 2 }]}>
                  <BudgetRangeSlider
                    hideMin
                    showDisplay={false}
                    minValue={0}
                    maxValue={budgetCap.trim() ? (parseInt(budgetCap, 10) || BUDGET_NO_LIMIT) : BUDGET_NO_LIMIT}
                    onMaxChange={(v) => setBudgetCap(v >= BUDGET_NO_LIMIT ? '' : String(v))}
                  />
                </View>
                <View style={{ flex: 1 }} />
                <Pressable
                  onPress={() => { setVerifiedOnly(false); setWithPhotoOnly(false); setBudgetCap(''); setPetFilters([]); setScheduleFilters([]); }}
                  style={s.advReset}
                  accessibilityRole="button"
                  accessibilityLabel="Reset filters"
                >
                  <Text style={{ color: C.primaryText, fontSize: MIN_TEXT, fontWeight: '600' }}>Reset</Text>
                </Pressable>
              </View>
              </View>
            </RenterGroupsFilterSheet>
          </View>
        ) : <>
                {/* Filter bar */}
        <View style={[s.filterBarOuter, (width < 1024 && viewMode === 'swipe') && { paddingVertical: 6, paddingHorizontal: 16 }]}>
          <View style={[s.filterBar, width < 720 ? s.filterBarNarrow : null, (width < 1024 && viewMode === 'swipe') && { gap: 6 }]}>
            <View style={s.filterChips}>
              {viewMode === 'swipe' ? null : (
              <>
              <FilterChip label="Best Match" active={sort === 'match'} onPress={() => setSort('match')} />
              <FilterChip
                label="Budget"
                icon="dollar-sign"
                active={sort === 'budget_low' || sort === 'budget_high'}
                onPress={() => setSort(sort === 'budget_low' ? 'budget_high' : 'budget_low')}
              />
              {neighborhoods.length > 0 ? (
                <FilterChip
                  label={neighborhood || 'Neighborhood'}
                  icon="map-pin"
                  active={!!neighborhood}
                  onPress={() => {
                    if (!neighborhood) {
                      const next = neighborhoods[0];
                      if (next) setNeighborhood(next);
                    } else {
                      const i = neighborhoods.indexOf(neighborhood);
                      const next = neighborhoods[(i + 1) % neighborhoods.length];
                      if (i === neighborhoods.length - 1) setNeighborhood('');
                      else setNeighborhood(next);
                    }
                  }}
                />
              ) : null}
              <FilterChip
                label={MOVE_IN_LABELS[moveInWindow]}
                icon="calendar"
                active={moveInWindow !== 'any'}
                onPress={() => setMoveInWindow(MOVE_IN_NEXT[moveInWindow])}
              />
              </>
              )}
              <FilterChip
                label={advancedActiveCount > 0 ? `More Filters (${advancedActiveCount})` : 'More Filters'}
                icon="sliders"
                active={showAdvanced || advancedActiveCount > 0}
                onPress={() => setShowAdvanced((v) => !v)}
              />
            </View>
            <View style={[s.search, width < 720 ? s.searchNarrow : null]}>
              <Feather name="search" size={14} color={C.ink3} />
              <TextInput
                value={search}
                onChangeText={onSearchChange}
                placeholder="Search by name, neighborhood, or city..."
                placeholderTextColor={C.ink3}
                style={s.searchInput as any}
              />
            </View>
          </View>

          {showAdvanced ? (
            <View style={s.advancedPanel}>
              <View style={{ marginBottom: 12 }}>
                <RenterGenderPrefControl
                  value={genderPref}
                  onChange={handleGenderPrefChange}
                  userId={user?.id}
                  onSelfGenderSaved={(gender) => applyLocalProfileData({ gender })}
                  testIDPrefix="web-roommates-gender-pref"
                />
              </View>
              <View style={s.advRow}>
                <Pressable style={s.toggleRow} testID="renter-verified-only" accessibilityRole="checkbox" aria-checked={verifiedOnly} onPress={() => { if (!verifiedFilterAllowed) { notify(VERIFIED_FILTER_ELITE_HINT); return; } if (renterAccess.eliteLocked('advanced_filters')) { requestRenterPaywall('advanced_filters'); return; } setVerifiedOnly((v) => !v); }}>
                  <View style={[s.checkbox, verifiedOnly && s.checkboxOn]}>
                    {verifiedOnly ? <Feather name="check" size={12} color="#fff" /> : null}
                  </View>
                  <Text style={s.toggleLabel}>ID checked only{verifiedFilterAllowed ? "" : " · Elite"}</Text>
                </Pressable>
                <Pressable style={s.toggleRow} onPress={() => setWithPhotoOnly((v) => !v)}>
                  <View style={[s.checkbox, withPhotoOnly && s.checkboxOn]}>
                    {withPhotoOnly ? <Feather name="check" size={12} color="#fff" /> : null}
                  </View>
                  <Text style={s.toggleLabel}>With photo</Text>
                </Pressable>
              </View>
              {RENTER_PAYWALL_ENABLED ? (
                <View testID="web-advanced-elite-filters">
                  {([
                    { title: 'Pets', options: PET_FILTER_OPTIONS, value: petFilters as string[], set: (k: string) => setPetFilters((v) => toggleAdvanced(v, k as PetFilterKey)) },
                    { title: 'Schedule', options: SCHEDULE_FILTER_OPTIONS, value: scheduleFilters as string[], set: (k: string) => setScheduleFilters((v) => toggleAdvanced(v, k as ScheduleFilterKey)) },
                  ]).map((row) => (
                    <View key={row.title} style={[s.advRow, { marginTop: 10 }]}>
                      <Text style={[s.toggleLabel, { minWidth: 70 }]}>{row.title}{renterAccess.eliteLocked('advanced_filters') ? ' (Elite)' : ''}</Text>
                      {row.options.map((o) => (
                        <FilterChip
                          key={o.key}
                          label={o.label}
                          icon={renterAccess.eliteLocked('advanced_filters') ? 'lock' : undefined}
                          active={row.value.includes(o.key)}
                          onPress={() => { if (renterAccess.eliteLocked('advanced_filters')) { requestRenterPaywall('advanced_filters'); return; } row.set(o.key); }}
                        />
                      ))}
                    </View>
                  ))}
                </View>
              ) : null}
              <View style={s.advRow}>
                {/* Age min/max hard filter removed: the optional age range is a soft, mutual
                    boost set in Profile → Matching extras, and never hides anyone. */}
                <View style={[s.advField, { flex: 2 }]}>
                  <BudgetRangeSlider
                    hideMin
                    showDisplay={false}
                    minValue={0}
                    maxValue={budgetCap.trim() ? (parseInt(budgetCap, 10) || BUDGET_NO_LIMIT) : BUDGET_NO_LIMIT}
                    onMaxChange={(v) => setBudgetCap(v >= BUDGET_NO_LIMIT ? '' : String(v))}
                  />
                </View>
                <View style={{ flex: 1 }} />
                <Pressable
                  onPress={() => { setVerifiedOnly(false); setWithPhotoOnly(false); setBudgetCap(''); setPetFilters([]); setScheduleFilters([]); }}
                  style={s.advReset}
                  accessibilityRole="button"
                  accessibilityLabel="Reset filters"
                >
                  <Text style={{ color: C.primaryText, fontSize: MIN_TEXT, fontWeight: '600' }}>Reset</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>

        </>}

        <View style={{ maxWidth: 1200, alignSelf: 'center', width: '100%' as any, paddingHorizontal: (width < 1024 && viewMode === 'swipe') ? 16 : 24, paddingTop: (width < 1024 && viewMode === 'swipe') ? 4 : viewMode === 'swipe' ? 10 : 24 }}>
          {/* Results info */}
          <RenterSwipeCounter />
          {viewMode === 'swipe' ? null : (
          <View style={s.resultsInfo}>
            <Text style={s.resultsCount}>
              Showing <Text style={{ color: C.ink, fontWeight: '700' }}>{visible.length}</Text> of{' '}
              <Text style={{ color: C.ink, fontWeight: '700' }}>{filtered.length}</Text> roommates near you
            </Text>
            <View style={s.sortWrap}>
              <Text style={{ fontSize: MIN_TEXT, color: C.ink2 }}>Sort by:</Text>
              {Platform.OS === 'web' ? (
                <select
                  value={sort}
                  onChange={(e: any) => setSort(e.target.value as SortKey)}
                  style={{
                    border: `1px solid ${C.line}`, borderRadius: 6, padding: '6px 12px',
                    fontSize: MIN_TEXT, background: C.bg, color: C.ink, cursor: 'pointer',
                  } as any}
                >
                  <option value="match">Best Match</option>
                  <option value="recent">Newest</option>
                  <option value="budget_low">Budget: Low to High</option>
                  <option value="budget_high">Budget: High to Low</option>
                </select>
              ) : null}
            </View>
          </View>
          )}

          {lastSwipe && viewMode === 'list' ? (
            <View style={s.undoBar} testID="undo-bar">
              <Text style={s.undoText} numberOfLines={1}>
                {lastSwipe.action === 'pass' ? endSentence(`You passed on ${lastSwipe.card.name}`) : endSentence(`You liked ${lastSwipe.card.name}`)}
              </Text>
              <Pressable onPress={onUndo} disabled={undoing} style={[s.undoBtn, undoing && { opacity: 0.5 }]}
                accessibilityRole="button" accessibilityLabel="Undo last swipe" testID="undo-last-swipe">
                <Feather name="rotate-ccw" size={14} color={C.ink} />
                <Text style={s.undoBtnText}>{undoing ? 'Undoing…' : 'Undo'}</Text>
              </Pressable>
            </View>
          ) : null}

          {!mobileDeckLayout ? <>
          <View style={(width < 1024 && viewMode === 'swipe') ? { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 } : undefined}>{cards.length > 0 && viewMode === 'swipe' && width < 1024 ? (
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginHorizontal: 0, marginBottom: 0 }}>
              <DeckShortlistButton count={renterShortlist.ids.size} onPress={() => renterShortlist.setOpen(true)} testID="renter-roommates-shortlist-chip" />
            </View>
          ) : null}

          {cards.length > 0 ? (
            <View style={[vs.row, viewMode === 'swipe' ? { marginBottom: (width < 1024 && viewMode === 'swipe') ? 0 : 8 } : null]} testID="roommate-view-toggle" accessibilityRole="tablist">
              {(['swipe', 'list'] as SwipeViewMode[]).map((mode) => {
                const on = viewMode === mode;
                return (
                  <Pressable
                    key={mode}
                    onPress={() => chooseView(mode)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                    aria-selected={on}
                    testID={'roommate-view-' + mode}
                    style={[vs.btn, (width < 1024 && viewMode === 'swipe') && { minHeight: 36, paddingHorizontal: width < 360 ? 10 : 14 }, on ? vs.btnOn : null]}
                  >
                    <Feather name={mode === 'swipe' ? 'layers' : 'grid'} size={15} color={on ? '#111111' : '#4A4F55'} />
                    <Text style={[vs.btnText, on ? vs.btnTextOn : null]}>{mode === 'swipe' ? 'Swipe' : 'List'}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}</View>

          </> : null}

          {cards.length === 0 ? (
            <EmptyDeckState
              mode={deckMode}
              widenable={deckMeta?.widenable ?? []}
              recyclableCount={deckMeta?.recyclableCount ?? 0}
              alertEnabled={alertOn}
              busy={busy}
              onWiden={onWiden}
              onLookAgain={onLookAgain}
              onToggleAlert={onToggleAlert}
            />
          ) : visible.length === 0 && !(viewMode === 'swipe' && lastSwipe && filtered.some((c) => hiddenIds.has(c.id) || swipeDoneIds.has(c.id))) ? (
            <View style={s.empty}>
              <Feather name="users" size={48} color={C.ink3} />
              <Text style={{ fontSize: 18, fontWeight: '700', color: C.ink, marginTop: 12, marginBottom: 4 }}>No roommates found</Text>
              <Sub style={{ textAlign: 'center', marginBottom: 16 }}>Try adjusting your filters or expanding your budget.</Sub>
              <Button label="Clear filters" onPress={clearFilters} />
            </View>
          ) : viewMode === 'swipe' ? (
            (() => {
              const exclude = new Set<string>([...hiddenIds, ...swipeDoneIds]);
              const viewerDb = (user as any)?.profileData?.dealbreakers;
              const piViewer = {
                budget: (user as any)?.profileData?.budget ?? (user as any)?.profileData?.budget_max ?? (user as any)?.budget_max ?? null,
                moveInDate: (user as any)?.profileData?.preferences?.moveInDate ?? null,
                budgetFlex: qmHabitFromTags(viewerDb, 'budgetFlex') ?? null,
                moveInFlex: qmHabitFromTags(viewerDb, 'moveInFlex') ?? null,
                piChatLearningOptIn: user?.piChatLearningOptIn === true,
              };
              const piDeck = piOrderSwipeDeck(filtered, {
                viewer: piViewer,
                excludeIds: exclude,
                keepUserSort: sort !== 'match',
                frontId: swipeUndoFrontId,
                skipSignals: piSkipSignals,
                sessionSeed: piSessionSeedRef.current,
              });
              // CTO-66: boost placement after the Pi ordering, ~1 in 3 slots, only in the default (Best Match) order.
              const deck = sort === 'match'
                ? placeBoostedFairly(piDeck, (c: any) => !!c.boosted || liveBoosts.has(String(c.id)), user?.id ?? '')
                : piDeck;
              const totalInDeck = piOrderSwipeDeck(filtered, {
                viewer: piViewer,
                excludeIds: hiddenIds,
                keepUserSort: sort !== 'match',
                skipSignals: piSkipSignals,
                sessionSeed: piSessionSeedRef.current,
              }).length;
              let swipeDeck = applyRestartOrder(deck, restartOrderIds);
              if (swipeUndoFrontId && restartOrderIds) {
                const i = swipeDeck.findIndex((c) => c.id === swipeUndoFrontId);
                if (i > 0) swipeDeck = [swipeDeck[i], ...swipeDeck.slice(0, i), ...swipeDeck.slice(i + 1)];
              }
              passOrderRef.current = swipeDeck.map((c) => c.id);
              const markDone = (id: string) => { lastSwipedRef.current = id; setSwipeUndoFrontId(null); setSwipeDoneIds((prev) => { const next = new Set(prev); next.add(id); return next; }); };
              return (
              <View style={width >= 1024 ? deckRailStyles.row : { width: '100%' }}>
                <View style={width >= 1024 ? deckRailStyles.main : { width: '100%' }}>
                <RoommateSwipeDeck
                  cards={swipeDeck}
                  desktop={desktopWeb}
                  position={Math.min(totalInDeck, totalInDeck - deck.length + 1)}
                  total={totalInDeck}
                  canUndo={!!lastSwipe && !undoing}
                  onUndo={() => { void onUndo(); }}
                  onPass={(c) => { if (!guardProfileGate('swipe')) return; markDone(c.id); void onPass(c); }}
                  onConnect={(c) => { if (!guardProfileGate('swipe')) return; markDone(c.id); if (!likedIds.has(c.id)) void onLike(c); }}
                  renderCard={(c) => renderRoommateCard(c, '100%', true)}
                  onSuperLike={monFlags.superMessageEnabled ? (c) => { if (!guardProfileGate('super_interest')) return; void onSuperLike(c); } : undefined}
                  superSent={!!swipeDeck[0] && sentSuperIds.has(swipeDeck[0].id)}
                  onSave={(c) => toggleSavedRoommate(c.id)}
                  onOpen={(c) => setRenterProfile(c)}
                  shortcutsBlocked={!!renterProfile || renterShortlist.open || !!superTarget || !!reportTarget || !!piCard}
                />
                </View>
               {width >= 1024 ? (
                  <View style={[deckRailStyles.rail, { marginLeft: 24 }]} testID="renter-roommates-right-rail">
                    {renderRenterRail()}
                  </View>
                ) : null}
              </View>
              );
            })()
          ) : (
            <View style={[s.grid, { gap: 20 }]}>
              {visible.map((c) => {
                const cardWidth = cols === 1 ? '100%' : cols === 2 ? 'calc(50% - 10px)' : 'calc(33.333% - 14px)';
                return renderRoommateCard(c, cardWidth);
              })}
            </View>
          )}

          {hasMore ? (
            <View style={{ alignItems: 'center', marginTop: 32 }}>
              <Pressable
                onPress={() => setVisibleCount((n) => n + PAGE_SIZE)}
                style={({ hovered }: any) => [s.loadMoreBtn, hovered ? { borderColor: C.primary } : null]}
              >
                <Text style={s.loadMoreText}>Load More Roommates</Text>
              </Pressable>
              <Text style={{ fontSize: MIN_TEXT, color: C.ink3, marginTop: 8 }}>
                Showing {visible.length} of {filtered.length} matches
              </Text>
            </View>
          ) : null}
        </View>
      </DeckScrollView>
      <ReportBlockSheet
        visible={!!reportTarget}
        onClose={() => setReportTarget(null)}
        userName={reportTarget?.name || 'this person'}
        type="user"
        onReport={async (reason, details) => { await reportUser(user!.id, reportTarget!.id, reason, details); }}
        onBlock={async () => { await blockUser(user!.id, reportTarget!.id); hide(reportTarget!.id); setBlockedRoommateIds((prev) => { const next = new Set(prev); next.add(reportTarget!.id); return next; }); }}
      />
      <PiExplanationDrawer
        visible={!!piCard}
        title={piCard ? `How Pi ranked ${piCard.name}` : 'How Pi ranked this'}
        onClose={() => setPiCard(null)}
        reasons={piCard && piCard.why.length > 0
          ? piCard.why
          : ['Reasons come from stated budget, neighborhoods, move-in date, and lifestyle answers.']}
        footnote="No made-up scores or percentages. Never uses gender, age, or zodiac unless opted in, and never on host views. Pi chat learning is off by default."
        actionLabel={piCard ? `View ${piCard.name}'s full profile` : undefined}
        onAction={piCard ? () => { const target = piCard; setPiCard(null); onView(target); } : undefined}
        testID={`why-panel-${piCard?.id ?? 'none'}`}
      />
      <WebToastHost bottom={width < 720 ? 148 : undefined} />
      {gateModal}
{!renterProfile ? renterComposer : null}
      <RenterRoommateProfile
        visible={!!renterProfile}
        data={renterProfile ? {
          id: renterProfile.id,
          name: renterProfile.name,
          photos: renterProfile.photos?.length ? renterProfile.photos : renterProfile.photo ? [renterProfile.photo] : [],
          budget: renterProfile.budget,
          moveIn: renterProfile.moveInDate ? formatRoommateMoveIn(renterProfile.moveInDate) : null,
          location: renterProfile.neighborhood,
          commute: renterHostViewer ? null : renterProfile.transitWhy,
          bio: renterHostViewer ? hostSafeText(renterProfile.bio) : renterProfile.bio,
          tags: renterHostViewer ? renterTags(renterProfile).filter((t) => !!hostSafeText(t)) : renterTags(renterProfile),
          insights: renterHostViewer ? renterProfile.why.filter((w) => !!hostSafeText(w)) : renterProfile.why,
          personal: Object.values(sharedRenterDetails(renterProfile)).filter((v) => v !== null && v !== undefined && v !== '').map(String),
        } : null}
        host={renterHostViewer}
        saved={!!renterProfile && renterShortlist.ids.has(renterProfile.id)}
        reducedMotion={deckReducedMotion}
        onToggleSave={() => { if (renterProfile) toggleSavedRoommate(renterProfile.id); }}
        onClose={() => setRenterProfile(null)}
        menuItems={renterMenu.menuItems}
        overlay={<>{renterProfile ? renterComposer : null}{renterMenu.overlay}</>}
        onMessage={renterProfile && renterMatches[renterProfile.id] ? () => openRenterMessage(renterProfile) : undefined}
        onOpenFull={renterProfile ? () => { const c = renterProfile; setRenterProfile(null); onView(c); } : undefined}
        actions={renterProfile ? {
          name: renterProfile.name,
          firstName: renterProfile.name.split(' ')[0],
          disabled: hiddenIds.has(renterProfile.id) || swipeDoneIds.has(renterProfile.id) || likedIds.has(renterProfile.id) || blockedRoommateIds.has(renterProfile.id),
          busy: undoing,
          canUndo: !!lastSwipe && !undoing,
          onPass: () => {
            const c = renterProfile;
            setRenterProfile(null);
            lastSwipedRef.current = c.id;
            setSwipeUndoFrontId(null);
            setSwipeDoneIds((prev) => new Set(prev).add(c.id));
            void onPass(c);
          },
          onLike: () => likeRenterProfile(renterProfile),
          onUndo: () => { setRenterProfile(null); void onUndo(); },
          onSuper: () => onSuperLike(renterProfile),
          superState: !monFlags.superMessageEnabled ? 'hidden' : sentSuperIds.has(renterProfile.id) ? 'sent' : 'available',
          superDisabled: sentSuperIds.has(renterProfile.id),
          testIDPrefix: 'renter-profile',
          rowTestID: 'renter-profile-actions',
        } : null}
      />
      <DeckShortlistUI state={renterShortlist} entries={renterShortlistEntries} desktop={width >= 1024} testIDPrefix="renter-roommates" />
          </RenterGateArea>
    </Wrap>
  );
}

function FilterChip({
  label, icon, active, onPress,
}: { label: string; icon?: keyof typeof Feather.glyphMap; active?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={[s.chip, active ? { backgroundColor: C.primary, borderColor: C.primary } : null]}
    >
      {icon ? <Feather name={icon} size={12} color={active ? C.onPrimary : C.ink2} /> : null}
      <Text style={[s.chipText, active ? { color: C.onPrimary } : null]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  hero: { paddingVertical: 40, paddingHorizontal: 24, alignItems: 'center', justifyContent: 'center' },
  heroTitle: { fontSize: 28, fontWeight: '900', color: '#111111', marginBottom: 6, textAlign: 'center', letterSpacing: -0.5 },
  heroSub: { fontSize: 15, color: '#4A4F55', textAlign: 'center', maxWidth: 520 },

  undoBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12,
    paddingVertical: 10, paddingHorizontal: 14, marginBottom: 16, borderRadius: 10,
    borderWidth: 1, borderColor: C.line, backgroundColor: C.bg,
  },
  undoText: { flex: 1, fontSize: 14, color: C.ink },
  undoBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: C.line, minHeight: 36 },
  undoBtnText: { fontSize: 14, fontWeight: '700', color: C.ink },
  filterBarOuter: {
    backgroundColor: C.bg, borderBottomWidth: 1, borderBottomColor: C.line,
    paddingVertical: 16, paddingHorizontal: 24,
  },
  filterBar: {
    maxWidth: 1200, alignSelf: 'center', width: '100%' as any,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
  },
  filterChips: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', flex: 1 as any, minWidth: 0, maxWidth: '100%' as any },
  // Visual polish 1227: on narrow screens (e.g. 390px) stack the search under the chips so the Neighborhood chip never overlaps it.
  filterBarNarrow: { flexDirection: 'column', alignItems: 'stretch' },
  searchNarrow: { width: '100%' as any, minWidth: 0, alignSelf: 'stretch' },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E4E6EB',
  },
  chipText: { fontSize: MIN_TEXT, fontWeight: '500', color: C.ink2 },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999,
    backgroundColor: C.bg, borderWidth: 1, borderColor: C.line, minWidth: 220,
  },
  searchInput: {
    flex: 1, fontSize: MIN_TEXT, color: C.ink, borderWidth: 0, outlineWidth: 0,
  } as any,
  advancedPanel: {
    maxWidth: 1200, alignSelf: 'center', width: '100%' as any,
    marginTop: 12, padding: 16, borderRadius: 12,
    backgroundColor: C.bg, borderWidth: 1, borderColor: C.line, gap: 12,
  },
  advRow: { flexDirection: 'row', alignItems: 'center', gap: 16, flexWrap: 'wrap' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, cursor: 'pointer' as any },
  checkbox: {
    width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, borderColor: C.line,
    alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg,
  },
  checkboxOn: { backgroundColor: C.primary, borderColor: C.primary },
  toggleLabel: { fontSize: MIN_TEXT, color: C.ink, fontWeight: '500' },
  advField: { gap: 4, minWidth: 120 },
  advLabel: { fontSize: MIN_TEXT, color: C.ink2, fontWeight: '500' },
  advInput: {
    fontSize: MIN_TEXT, color: C.ink, paddingHorizontal: 10, paddingVertical: 8,
    borderRadius: 6, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, outlineWidth: 0,
  } as any,
  advReset: { paddingHorizontal: 12, paddingVertical: 8 },

  resultsInfo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 12 },
  resultsCount: { fontSize: 14, color: C.ink2 },
  sortWrap: { flexDirection: 'row', alignItems: 'center', gap: 6 },

  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  card: {
    backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E4E6EB', overflow: 'hidden',
  },
  cardTopBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, paddingVertical: 7, gap: 6 },
  cardHoodTop: { fontSize: 14, fontWeight: '700', letterSpacing: 0.5, color: '#111111', flexShrink: 1 },
  reportBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.94)', borderWidth: 1, borderColor: 'rgba(17,17,17,0.06)', ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 4px rgba(17,17,17,0.16)', cursor: 'pointer' } as any) : {}) },
  cardPhotoTopLeft: { position: 'absolute' as any, top: 12, left: 12, zIndex: 4 },
  cardPhotoMatch: { position: 'absolute' as any, left: 12, bottom: 12, zIndex: 4 },
  cardMatchPill: { minHeight: 30, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(17,17,17,0.06)' },
  cardMatchPillText: { fontSize: 15, fontWeight: '800', letterSpacing: 0.1 },
  cardPhotoTopRight: { position: 'absolute' as any, top: 8, right: 8, flexDirection: 'row', alignItems: 'center', gap: 6, zIndex: 5, maxWidth: '70%' as any },
  cardHoodPill: { minHeight: 32, justifyContent: 'center', paddingHorizontal: 11, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.93)', flexShrink: 1 },
  identityLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 12, rowGap: 6, marginTop: 2 },
  idItem: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' },
  newPill: { height: 24, paddingHorizontal: 9, borderRadius: 999, backgroundColor: '#FFF0EE', alignItems: 'center', justifyContent: 'center' },
  newPillText: { fontSize: 14, fontWeight: '800', color: '#C62F28' },
  cardBio: { fontSize: 15, lineHeight: 21, color: '#1C1E21' },
  whyRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 5 },
  cardBody: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 12, gap: 8 },
  nameBudgetRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
  cardName: { fontSize: 22, fontWeight: '800', letterSpacing: -0.3, color: '#111111', flex: 1 },
  cardBudget: { fontSize: 19, fontWeight: '800', color: '#111111' },
  cardMo: { fontSize: 14, fontWeight: '500', color: '#4A4F55' },
  cardHoodLine: { fontSize: 14, fontWeight: '800', letterSpacing: 0.6, color: '#374151' },
  cardSubLine: { fontSize: 14, lineHeight: 19, fontWeight: '600', color: '#374151' },
  cardHover: Platform.OS === 'web'
    ? ({ boxShadow: '0 8px 24px rgba(15, 23, 42, 0.16)', transform: 'translateY(-2px)' } as any)
    : {},
  // Swipe view: a shorter photo keeps the card + 4-button bar above the fold (Dec 28 2026).
  photoBoxSwipeDesktop: { aspectRatio: 2.05 },
  photoBoxSwipeMobile: { aspectRatio: 1.2 },
  photoBox: { width: '100%', aspectRatio: 4 / 3, position: 'relative' as any, backgroundColor: '#E4E6EB', overflow: 'hidden' },
  photoImg: { width: '100%', height: '100%' },
  photoFallback: { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
  fallbackInitials: { color: 'rgba(255,255,255,0.7)', fontSize: 64, fontWeight: '700' },

  flagBtn: {
    position: 'absolute' as any, top: 12, left: 12,
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: 'rgba(80,80,80,0.65)',
    alignItems: 'center', justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(8px)' } as any) : {}),
  },
  heartBtn: {
    position: 'absolute' as any, top: 12, right: 12,
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: 'rgba(80,80,80,0.65)',
    alignItems: 'center', justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(8px)' } as any) : {}),
  },

  overlayGradient: Platform.OS === 'web'
    ? ({
      position: 'absolute' as any, left: 0, right: 0, bottom: 0, top: '35%',
      backgroundImage: 'linear-gradient(to top, rgba(20,20,20,0.96) 0%, rgba(20,20,20,0.85) 60%, rgba(20,20,20,0) 100%)',
    } as any)
    : ({} as any),
  overlayFallback: { position: 'absolute' as any, left: 0, right: 0, bottom: 0, top: '35%', backgroundColor: 'rgba(20,20,20,0.85)' },
  overlayContent: { position: 'absolute' as any, left: 0, right: 0, bottom: 0, padding: 14 },

  nameText: {
    color: '#fff', fontSize: 20, fontWeight: '700', letterSpacing: -0.3, marginBottom: 2,
    ...(Platform.OS === 'web' ? ({ textShadow: '0 1px 3px rgba(0,0,0,0.5)' } as any) : {}),
  },
  occText: { color: 'rgba(255,255,255,0.8)', fontSize: MIN_TEXT, marginBottom: 8 },
  bioText: { color: 'rgba(255,255,255,0.75)', fontSize: MIN_TEXT, lineHeight: 16, marginBottom: 8 },
  lookingForText: { color: '#FFFFFF', fontSize: MIN_TEXT, fontStyle: 'italic', marginBottom: 10 },

  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  hoodChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  hoodChipText: { color: '#fff', fontSize: MIN_TEXT, fontWeight: '500', maxWidth: 120 },
  matchChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  matchChipText: { fontSize: MIN_TEXT, fontWeight: '700' },

  actionBar: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderTopWidth: 1, borderTopColor: C.line },
  actBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: MIN_TAP, minWidth: MIN_TAP, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  actText: { fontSize: MIN_TEXT, fontWeight: '700', color: palette.ink },
  likeBtn: { backgroundColor: tokens.primary, borderColor: tokens.primary, flex: 1, minWidth: 0 },
  likeBtnOn: { opacity: 0.7 },
  moreBtn: { width: MIN_TAP, height: MIN_TAP, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  whyPanel: { paddingHorizontal: 14, paddingBottom: 12 },
  whyItem: { fontSize: MIN_TEXT, color: palette.ink2, marginTop: 4 },
  actionBtns: { flexDirection: 'row', gap: 6, marginBottom: 10 },

  sharedTrait: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: 'rgba(91,127,255,0.18)',
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8,
  },
  sharedTraitSpark: { color: '#7A4B00', fontSize: MIN_TEXT },
  sharedTraitText: { color: '#93c5fd', fontSize: MIN_TEXT, fontWeight: '500', flex: 1 },

  loadMoreBtn: {
    paddingHorizontal: 40, paddingVertical: 12, borderRadius: 8,
    borderWidth: 2, borderColor: C.line, backgroundColor: C.bg,
    ...(Platform.OS === 'web' ? ({ transition: 'border-color 0.15s, color 0.15s', cursor: 'pointer' } as any) : {}),
  },
  loadMoreText: { fontSize: 15, fontWeight: '600', color: C.ink },

  empty: {
    alignItems: 'center', justifyContent: 'center', padding: 48,
    borderRadius: 16, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg,
  },
});

const mrs = StyleSheet.create({
  sheet: { marginHorizontal: 16, marginTop: 8, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, gap: 8, borderWidth: 1, borderColor: '#E5E7EB' },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: '#111111' },
  label: { fontSize: 14, fontWeight: '700', color: '#4A4F55', marginTop: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { minHeight: 44, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: '#E5E7EB', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  choiceOn: { backgroundColor: '#FF5A4A', borderColor: '#FF5A4A' },
  choiceText: { fontSize: 14, fontWeight: '600', color: '#111111' },
  footer: { flexDirection: 'row', gap: 10, marginTop: 8 },
  reset: { minHeight: 48, paddingHorizontal: 18, borderRadius: 999, borderWidth: 1, borderColor: '#E5E7EB', alignItems: 'center', justifyContent: 'center' },
  resetText: { fontSize: 15, fontWeight: '700', color: '#111111' },
  show: { flex: 1, minHeight: 48, borderRadius: 999, backgroundColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center' },
  showText: { fontSize: 15, fontWeight: '700', color: '#111111' },
});

const vs = StyleSheet.create({
  row: { flexDirection: 'row', alignSelf: 'flex-start', backgroundColor: '#F2F3F5', borderRadius: 999, padding: 3, marginBottom: 16, gap: 2 },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 16, borderRadius: 999 },
  btnOn: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB' },
  btnText: { fontSize: 14, fontWeight: '600', color: '#4A4F55' },
  btnTextOn: { color: '#111111', fontWeight: '700' },
});
