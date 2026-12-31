import { BoostedBadge } from '../../components/boost/BoostKit';
import { HostRenterGender } from '../../components/HostRenterGender';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { View, Text, FlatList, StyleSheet, Pressable, ActivityIndicator, Modal, TextInput, ScrollView, RefreshControl } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { a11yState } from '../../utils/a11y';
import { Feather } from '../../components/VectorIcons';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { StorageService } from '../../utils/storage';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { shouldLoadMockData } from '../../utils/dataUtils';
import { Property, RoommateProfile } from '../../types/models';
import {
  AgentRenter,
  AgentGroup,
  getShortlistedRenterIds,
  addToShortlist,
  removeFromShortlist,
  generateAISuggestions,
  generateBestGroupSuggestion,
  calculateRenterRelevance,
  createAgentGroup,
  sendAgentInvites,
  getAgentGroups,
  calculatePairMatrix,
  agentPetFields,
} from '../../services/agentMatchmakerService';
import { budgetAnswerOf } from '../../supabase/functions/_shared/matching/moveBasics';
import { HostMatchmakerPicks } from '../../components/pi/HostMatchmakerPicks';
import { MATCHING_GAPS_ENABLED } from '../../constants/matchingGapsFlags';
import { calculateListingLocationScore } from '../../utils/listingMatchUtils';
import { getHostRecommendations, getMonthlyUsageCount, getHostPiMonthlyLimit, getPiBonusCalls, addPiBonusCalls, consumePiBonusCall } from '../../services/piMatchingService';
import { PI_CALL_PACKAGES } from '../../constants/planLimits';
import { PiHostRecommendation } from '../../types/models';
import {
  getAgentPlanLimits,
  canAgentShortlist,
  canAgentCreateGroup,
  getCompatibilityMatrixAccess,
  type AgentPlan,
} from '../../constants/planLimits';
import {
  filterRentersForListing,
  TransitFilterSummary,
} from '../../utils/transitMatching';
import { getRecencyMultiplier } from '../../utils/activityDecay';
import {
  shortlistRenter as companyShortlistRenter,
  removeFromShortlist as companyRemoveFromShortlist,
} from '../../services/companyMatchmakerService';
import { NEIGHBORHOOD_TRAINS } from '../../constants/transitData';
import { resolveEffectiveAgentPlan, resolveEffectiveCompanyPlan } from '../../utils/planResolver';
import { InvitePreviewSheet } from '../../components/InvitePreviewSheet';
import { AppHeader, HeaderActionButton } from '../../components/AppHeader';
import { useTheme } from '@/hooks/useTheme';
import { reorderWithPiFirst } from '../../utils/piReorder';
import { fetchLiveProfileBoostExpiries, boostMsLeft } from '../../services/profileBoostService';
import { placeBoostedFairly } from '../../utils/boostRotation';
import { HOST_PI_RANKING_ENABLED } from '../../constants/noLicenseFlags';
import { palette, tokens, readableOn, hitSlopFor, MIN_TAP, MIN_TEXT } from '../../constants/tokens';
import { displayNameOf } from '../../utils/displayName';
import { acceptsAgentOffers } from '../../utils/agentOffers';
import { useVerificationStatuses } from '../../hooks/useVerificationStatuses';
import { VerificationStatusChips } from '../../components/verification/VerificationStatusBadges';
import { VerifiedOnlyToggle } from '../../components/verification/VerifiedOnlyToggle';
import { isVerifiedStatus } from '../../utils/verificationBadges';
import { QuickMatchQuestionPrompt } from '../../components/QuickMatchQuestionModal';

const ACCENT = palette.amber; // fill only (dark text on it: tokens.onHostAccent)
/** M1: pick a text color that reaches 4.5:1 on the current theme background. */
const accentTextFor = (bg: string) => readableOn(bg, [palette.amber, palette.amberText]);
const mutedFor = (bg: string) => readableOn(bg, [palette.darkMuted, palette.ink3]);
let ACCENT_TEXT: string = palette.amber;
let MUTED: string = palette.darkMuted;
const GREEN = '#22c55e';
const RED = '#ef4444';

const ROOM_FILTER_OPTIONS: Record<string, string[]> = {
  budget: ['Under $1K', '$1K-$1.5K', '$1.5K-$2K', '$2K+'],
  moveIn: ['This month', 'Next month', 'Flexible'],
  lifestyle: ['Non-smoker', 'Has pets', 'No pets', 'Early bird', 'Night owl'],
  clean: ['8+ (Very clean)', '6-7 (Average)', 'Under 6'],
};

const ENTIRE_FILTER_OPTIONS: Record<string, string[]> = {
  budget: ['Under $2K', '$2K-$3K', '$3K-$4K', '$4K+'],
  moveIn: ['This month', 'Next month', 'Flexible'],
  bedrooms: ['1BR', '2BR', '3BR+'],
};

function isEntireSeekerFn(renter: AgentRenter) {
  return renter.roomType === 'entire_apartment' || renter.roomType === 'entire' || renter.roomType === 'apartment';
}

function suggestGroupName(members: AgentRenter[], listing?: Property | null): string {
  if (listing) {
    const hood = listing.neighborhood || listing.city || '';
    const size = members.length === 2 ? 'Duo' : members.length === 3 ? 'Trio' : `${members.length}-Group`;
    if (hood) return `${hood} ${size}`;
    return `${listing.title?.split(' ')[0] || ''} ${size}`.trim();
  }
  const hoods = members.map(m => m.neighborhood || m.preferred_neighborhoods?.[0]).filter(Boolean) as string[];
  if (hoods.length > 0) {
    const freq: Record<string, number> = {};
    hoods.forEach(h => { freq[h] = (freq[h] || 0) + 1; });
    const top = Object.entries(freq).sort((a, b) => b[1] - a[1])[0][0];
    const size = members.length === 2 ? 'Duo' : members.length === 3 ? 'Trio' : `${members.length}-Group`;
    return `${top} ${size}`;
  }
  if (members.length <= 3) {
    return members.map(m => m.name?.split(' ')[0]).join(' & ');
  }
  return `New Group (${members.length})`;
}

function getQuickTags(renter: AgentRenter, infoColor: string) {
  const tags: { label: string; color: string }[] = [];

  if (isEntireSeekerFn(renter)) {
    if (renter.desiredBedrooms) {
      tags.push({ label: `${renter.desiredBedrooms}BR+`, color: infoColor });
    }
    if (renter.preferred_neighborhoods && renter.preferred_neighborhoods.length > 0) {
      renter.preferred_neighborhoods.slice(0, 2).forEach(n => {
        tags.push({ label: n, color: MUTED });
      });
    }
    if (renter.locationFlexible) {
      tags.push({ label: 'Flexible location', color: GREEN });
    }
    if ((renter as any).responseRate != null && (renter as any).responseRate >= 90) {
      tags.push({ label: `${(renter as any).responseRate}% response`, color: GREEN });
    }
    return tags;
  }

  if (renter.cleanliness != null) {
    tags.push({
      label: `Clean: ${renter.cleanliness}/10`,
      color: renter.cleanliness >= 8 ? GREEN : renter.cleanliness <= 5 ? '#f97316' : MUTED,
    });
  }
  if (renter.workLocation) {
    const workMap: Record<string, string> = { remote: 'Remote', hybrid: 'Hybrid', office: 'Office', shifts: 'Shifts', wfh: 'Remote' };
    tags.push({ label: workMap[renter.workLocation] || renter.workLocation, color: MUTED });
  }
  const smokingVal = typeof renter.smoking === 'string' ? renter.smoking : (renter.smoking ? 'yes' : 'no');
  if (smokingVal === 'no' || smokingVal === 'never') tags.push({ label: 'Non-smoker', color: MUTED });
  else if (smokingVal) tags.push({ label: 'Smoker', color: '#f97316' });

  if (renter.hasPets || renter.pets) tags.push({ label: 'Has pets', color: ACCENT_TEXT });
  else if (renter.noPetsAllergy) tags.push({ label: 'Pet allergy', color: RED });
  else tags.push({ label: 'No pets', color: MUTED });
  if ((renter as any).responseRate != null && (renter as any).responseRate >= 90) {
    tags.push({ label: `${(renter as any).responseRate}% response`, color: GREEN });
  }
  return tags;
}

function getLastActiveLabel(dateStr?: string): string {
  if (!dateStr) return '';
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export const BrowseRentersScreen = () => {
  const { theme } = useTheme();
  ACCENT_TEXT = accentTextFor(theme.background); MUTED = mutedFor(theme.background);
  const st = createSt(theme);
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const { user, getHostPlan } = useAuth();
  const { alert: showAlert, confirm } = useConfirm();
  const routeListingId = route.params?.listingId as string | undefined;

  const [renters, setRenters] = useState<AgentRenter[]>([]);
  const [filteredRenters, setFilteredRenters] = useState<AgentRenter[]>([]);
  const [shortlistedIds, setShortlistedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false); // M3
  const liveBoostsRef = useRef<Set<string>>(new Set());
  const liveBoostEndsRef = useRef<Map<string, string>>(new Map());
  const [refreshing, setRefreshing] = useState(false);
  const [listings, setListings] = useState<Property[]>([]);
  const [selectedListing, setSelectedListing] = useState<Property | null>(null);
  const [showListingPicker, setShowListingPicker] = useState(false);
  // CTO-65: hosts see All renters by default.
  const [roomTypeFilter, setRoomTypeFilter] = useState<string>('all');
  const [neighborhoodFilter, setNeighborhoodFilter] = useState<string>('');
  const [transitFilterSummary, setTransitFilterSummary] = useState<TransitFilterSummary | null>(null);
  const [allProfiles, setAllProfiles] = useState<RoommateProfile[]>([]);

  const [aiSuggestions, setAiSuggestions] = useState<Array<{
    renter: AgentRenter; listingFitScore: number; reason: string;
  }>>([]);
  const [bestGroupSuggestion, setBestGroupSuggestion] = useState<any>(null);
  const [piRecommendedIds, setPiRecommendedIds] = useState<Map<string, string>>(new Map());
  const [piRecommendedOrder, setPiRecommendedOrder] = useState<string[]>([]);
  const [piRevealedCount, setPiRevealedCount] = useState(0);
  const [piSortActive, setPiSortActive] = useState(false);
  const [piLoading, setPiLoading] = useState(false);
  const [piQuotaUsed, setPiQuotaUsed] = useState(0);
  const [piQuotaLimit, setPiQuotaLimit] = useState(0);
  const [piBonusCalls, setPiBonusCalls] = useState(0);
  const [showPiPurchase, setShowPiPurchase] = useState(false);
  const [piPurchasing, setPiPurchasing] = useState<string | null>(null);
  const [sendingNow, setSendingNow] = useState(false);
  const piRequestId = useRef(0);
  const piRevealTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const [searchText, setSearchText] = useState('');
  const [verifiedRentersOnly, setVerifiedRentersOnly] = useState(false);
  const verificationStatuses = useVerificationStatuses(useMemo(() => renters.map((r) => r.id), [renters]));
  const shownRenters = useMemo(
    () => (verifiedRentersOnly ? filteredRenters.filter((r) => isVerifiedStatus(verificationStatuses[r.id])) : filteredRenters),
    [filteredRenters, verifiedRentersOnly, verificationStatuses],
  );
  const [viewMode, setViewMode] = useState<'cards' | 'compact'>('cards');
  const [sortBy, setSortBy] = useState<'recent' | 'budget' | 'moveIn' | 'name'>('recent');
  const [showSortDropdown, setShowSortDropdown] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [activeFilters, setActiveFilters] = useState<Set<string>>(new Set());
  const [selectedForGroup, setSelectedForGroup] = useState<Set<string>>(new Set());
  const [matrixRenters, setMatrixRenters] = useState<Set<string>>(new Set());
  const [expandedCard, setExpandedCard] = useState<string | null>(null);
  const [groupInviteSent, setGroupInviteSent] = useState(false);
  const [showGroupNameModal, setShowGroupNameModal] = useState(false);
  const [groupNameInput, setGroupNameInput] = useState('');
  const [groupNameAction, setGroupNameAction] = useState<'build' | 'invite'>('build');
  const [inviteSheetVisible, setInviteSheetVisible] = useState(false);
  const [inviteSheetMembers, setInviteSheetMembers] = useState<AgentRenter[]>([]);
  const [inviteSheetGroupName, setInviteSheetGroupName] = useState('');
  const [inviteSheetGroupId, setInviteSheetGroupId] = useState<string | null>(null);
  const [matrixViewsRemaining, setMatrixViewsRemaining] = useState<number | null>(null);

  const hostType = user?.hostType || (user as any)?.host_type;
  const agentPlan = resolveEffectiveAgentPlan(user) as AgentPlan;
  const planLimits = getAgentPlanLimits(agentPlan);
  const effectivePlan = hostType === 'company' ? resolveEffectiveCompanyPlan(user) : agentPlan;
  const matrixAccess = getCompatibilityMatrixAccess(effectivePlan, hostType);

  useEffect(() => {
    if (matrixAccess.hasAccess && matrixAccess.limit !== -1 && user?.id) {
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);
      supabase
        .from('pi_usage_log')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('feature', 'compatibility_matrix')
        .gte('created_at', monthStart.toISOString())
        .then(({ count }) => {
          setMatrixViewsRemaining(Math.max(0, matrixAccess.limit - (count ?? 0)));
        });
    }
  }, [matrixAccess.hasAccess, matrixAccess.limit, user?.id]);

  useFocusEffect(
    useCallback(() => {
      if (user) loadData();
    }, [user])
  );

  const loadData = async (opts?: { pull?: boolean }) => {
    if (opts?.pull) setRefreshing(true); else setLoading(true);
    setLoadError(false);
    try {
      let mapped: AgentRenter[] = [];
      let profiles: RoommateProfile[] = [];
      let myListings: Property[] = [];

      if (isSupabaseConfigured && !shouldLoadMockData()) {
        // Phone check Dec 7 2026: profiles has no `bio` or `no_pets_allergy` column; asking for them made the whole
        // query fail (42703), so Browse renters was always empty on the phone. Own listings are keyed by host_id (not created_by).
        let query = supabase
          .from('users')
          .select(`
            id, display_name, avatar_url, city, last_active_at, bio, accept_agent_offers, adult_verified,
            profile:profiles(
              budget_max, budget_min, move_in_date, room_type, cleanliness,
              sleep_schedule, smoking, pets, interests, photos,
              preferred_trains, budget_per_person_min, budget_per_person_max,
              desired_bedrooms, location_flexible, wfh, apartment_prefs_complete,
              preferred_neighborhoods, zip_code,
              guest_policy, noise_tolerance, work_location,
              work_hours, wfh_days, home_during_day,
              has_pets, pet_kinds, pets_okay, guests, lease_duration,
              listing_type_preference, apartment_search_type${MATCHING_GAPS_ENABLED ? ', budget_no_limit, lease_flexible' : ''}
            )
          `)
          .eq('role', 'renter')
          .eq('onboarding_step', 'complete')
          .eq('accept_agent_offers', true)
          .neq('id', user?.id || '');

        const cutoffDate = new Date();
        cutoffDate.setDate(cutoffDate.getDate() - 90);
        query = query
          .gte('last_active_at', cutoffDate.toISOString())
          .order('last_active_at', { ascending: false })
          .limit(100);

        if (user?.city) {
          query = query.eq('city', user.city);
        }

        const { data: supaRenters } = await query;

        const renterData = (supaRenters || []).filter((u: any) => acceptsAgentOffers(u.accept_agent_offers));
        renterData.sort((a: any, b: any) => {
          const scoreA = getRecencyMultiplier(a.last_active_at);
          const scoreB = getRecencyMultiplier(b.last_active_at);
          return scoreB - scoreA;
        });
        mapped = renterData.map((u: any) => {
          const p = Array.isArray(u.profile) ? (u.profile[0] ?? null) : (u.profile ?? null);
          return {
            id: u.id,
            name: displayNameOf(u, 'Unknown'),
            // Host flows never load or show age, gender or occupation (R2/R5/R8, Addendum A6).
            adultVerified: u.adult_verified === true,
            workHours: p?.work_hours,
            wfhDays: p?.wfh_days,
            photos: p?.photos || (u.avatar_url ? [u.avatar_url] : []),
            city: u.city,
            preferred_neighborhoods: p?.preferred_neighborhoods || [],
            budgetMin: p?.budget_per_person_min ?? (p?.budget_max ? p.budget_max * 0.8 : undefined),
            budgetMax: p?.budget_per_person_max ?? p?.budget_max,
            moveInDate: p?.move_in_date,
            cleanliness: p?.cleanliness,
            sleepSchedule: p?.sleep_schedule,
            smoking: p?.smoking,
            // Pets bug fix (Dec 15 2026): draft-170 fields first; 'yes' was never a stored value. Never the private allergy.
            ...agentPetFields(p),
            interests: p?.interests || [],
            roomType: p?.room_type,
            bio: p?.bio || u.bio,
            acceptAgentOffers: acceptsAgentOffers(u.accept_agent_offers),
            lastActiveAt: u.last_active_at,
            guestPolicy: p?.guest_policy ?? p?.guests,
            noiseTolerance: p?.noise_tolerance,
            workLocation: p?.work_location || (p?.wfh ? 'remote' : undefined),
            homeDuringDay: typeof p?.home_during_day === 'boolean' ? p.home_during_day : null,
            budgetNoLimit: budgetAnswerOf(p)?.kind === 'no_limit',
            leaseDuration: p?.lease_duration ?? undefined,
            leaseFlexible: typeof p?.lease_flexible === 'boolean' ? p.lease_flexible : null,
            listingTypePreference: p?.listing_type_preference ?? undefined,
            apartmentSearchType: p?.apartment_search_type ?? undefined,
            desiredBedrooms: p?.desired_bedrooms,
            locationFlexible: p?.location_flexible,
            apartmentPrefsComplete: p?.apartment_prefs_complete,
          };
        });

        profiles = renterData.map((u: any) => {
          const p = Array.isArray(u.profile) ? (u.profile[0] ?? null) : (u.profile ?? null);
          return {
            id: u.id,
            name: displayNameOf(u, 'Unknown'),
            age: 0,
            occupation: '',
            photos: p?.photos || [],
            bio: p?.bio || u.bio || '',
            gender: undefined,
            lookingFor: p?.room_type || '',
            budget: p?.budget_max ?? 0,
            preferences: { location: u.city || '' },
            preferred_neighborhoods: p?.preferred_neighborhoods || [],
            lifestyle: {
              cleanliness: p?.cleanliness,
              workSchedule: p?.sleep_schedule,
              smoking: p?.smoking,
              pets: p?.pets,
            },
            apartmentPrefs: p?.apartment_prefs_complete ? {
              desiredBedrooms: p.desired_bedrooms,
              budgetPerPersonMin: p.budget_per_person_min,
              budgetPerPersonMax: p.budget_per_person_max,
              preferredTrains: p.preferred_trains || [],
              locationFlexible: p.location_flexible,
              wfh: p.wfh,
              apartmentPrefsComplete: true,
            } : undefined,
          } as RoommateProfile;
        });

        const { data: supaListings } = await supabase
          .from('listings')
          .select('*')
          .eq('host_id', user?.id || '')
          .eq('is_active', true)
          .eq('is_rented', false)
          .eq('is_paused', false);

        myListings = (supaListings || []).map((l: any) => ({
          id: l.id,
          title: l.title,
          price: l.rent || l.price || 0,
          bedrooms: l.bedrooms,
          bathrooms: l.bathrooms,
          city: l.city,
          neighborhood: l.neighborhood,
          address: l.address,
          description: l.description,
          photos: l.photos || [],
          amenities: l.amenities || [],
          available: l.is_active,
          hostId: l.created_by,
          availableDate: l.available_date ? new Date(l.available_date) : undefined,
          latitude: l.latitude,
          longitude: l.longitude,
          // Pets bug fix + matching gaps (same facts as the website's Browse renters).
          listing_type: l.listing_type,
          roomType: l.listing_type === 'entire_apartment' ? 'entire' : 'room',
          hostLivesIn: l.host_lives_in === true,
          // Host Matchmaker (CTO-33): live-in tier inputs (room type + not-publicly-assisted attestation).
          room_type: l.room_type ?? null,
          not_publicly_assisted_attested_at: l.not_publicly_assisted_attested_at ?? null,
          petPolicy: l.pet_policy ?? null,
          homePetKinds: l.home_pet_kinds ?? null,
          leaseTerm: l.lease_term ?? null,
          leaseTermsOffered: l.lease_terms_offered ?? null,
          idealRenterPrefs: l.ideal_renter_prefs ?? null,
        } as any));
      } else {
        const storedProfiles: RoommateProfile[] = await StorageService.getRoommateProfiles();
        profiles = storedProfiles;
        mapped = storedProfiles.map(p => ({
          id: p.id,
          name: p.name,
          photos: p.photos || [],
          city: p.preferences?.location,
          neighborhood: p.preferences?.location,
          preferred_neighborhoods: p.preferred_neighborhoods || [],
          budgetMin: p.budget ? p.budget * 0.8 : undefined,
          budgetMax: p.budget,
          moveInDate: p.preferences?.moveInDate,
          cleanliness: p.lifestyle?.cleanliness,
          sleepSchedule: p.lifestyle?.workSchedule,
          smoking: p.lifestyle?.smoking,
          pets: p.lifestyle?.pets,
          interests: p.profileData?.interests || [],
          roomType: p.lookingFor,
          bio: p.bio,
          desiredBedrooms: p.apartmentPrefs?.desiredBedrooms,
          locationFlexible: p.apartmentPrefs?.locationFlexible,
          apartmentPrefsComplete: p.apartmentPrefs?.apartmentPrefsComplete,
        }));

        const props = await StorageService.getProperties();
        myListings = props.filter(p => p.hostId === user?.id && p.available);
      }

      if (user?.city) {
        const agentCityLower = user.city.toLowerCase();
        mapped = mapped.filter(r =>
          r.city?.toLowerCase().includes(agentCityLower) ||
          r.preferred_neighborhoods?.some(n => n.toLowerCase().includes(agentCityLower))
        );
      }

      liveBoostEndsRef.current = await fetchLiveProfileBoostExpiries();
      liveBoostsRef.current = new Set(liveBoostEndsRef.current.keys());
      mapped = placeBoostedFairly(mapped, (r) => liveBoostsRef.current.has(String(r.id)), user?.id ?? '');

      setAllProfiles(profiles);
      setRenters(mapped);
      setFilteredRenters(mapped);
      setListings(myListings);

      if (routeListingId && myListings.length > 0) {
        const match = myListings.find(l => l.id === routeListingId);
        if (match) {
          setSelectedListing(match);
          setPiSortActive(true);
          const isEntire = match.roomType === 'entire' || match.listing_type === 'entire_apartment';
          setRoomTypeFilter(isEntire ? 'entire_apartment' : 'room');
        }
      }

      if (user) {
        try {
          const rawPlan = getHostPlan();
          const hostType = user.hostType;
          const limit = getHostPiMonthlyLimit(rawPlan, hostType);
          setPiQuotaLimit(limit);
          if (!shouldLoadMockData()) {
            const [used, bonus] = await Promise.all([
              Promise.race([getMonthlyUsageCount(user.id), new Promise<number>(resolve => setTimeout(() => resolve(0), 5000))]),
              getPiBonusCalls(user.id),
            ]);
            setPiQuotaUsed(used);
            setPiBonusCalls(bonus);
          } else {
            const bonus = await getPiBonusCalls(user.id);
            setPiBonusCalls(bonus);
          }
        } catch {}
      }

      if (user) {
        try {
          const ids = await getShortlistedRenterIds(user.id);
          setShortlistedIds(new Set(ids));
        } catch {}
      }
    } catch (e) {
      console.warn('[BrowseRenters] Load error:', e);
      // M3: no dead-end alert; the list body shows a Retry button and the list supports pull-to-refresh.
      setLoadError(true);
    }
    setLoading(false);
    setRefreshing(false);
  };

  useEffect(() => {
    applyFilters();
  }, [selectedListing, roomTypeFilter, neighborhoodFilter, renters, allProfiles, piSortActive, piRecommendedIds, piRecommendedOrder, searchText, sortBy, activeFilters]);

  useEffect(() => {
    if (!selectedListing) {
      piRequestId.current++;
      setPiRecommendedIds(new Map());
      setPiRecommendedOrder([]);
      setPiRevealedCount(0);
      setPiSortActive(false);
      if (piRevealTimer.current) { clearInterval(piRevealTimer.current); piRevealTimer.current = null; }
    }
  }, [selectedListing]);

  useEffect(() => {
    return () => {
      if (piRevealTimer.current) { clearInterval(piRevealTimer.current); piRevealTimer.current = null; }
    };
  }, []);

  const triggerPiCall = useCallback(async () => {
    if (!selectedListing || !user?.id) return;
    const planRemaining = piQuotaLimit === -1 ? Infinity : piQuotaLimit - piQuotaUsed;
    const usingBonus = planRemaining <= 0 && piBonusCalls > 0;
    if (planRemaining <= 0 && piBonusCalls <= 0) {
      setShowPiPurchase(true);
      return;
    }

    if (piRevealTimer.current) { clearInterval(piRevealTimer.current); piRevealTimer.current = null; }
    setPiRecommendedIds(new Map());
    setPiRecommendedOrder([]);
    setPiRevealedCount(0);
    setPiSortActive(false);

    const thisRequestId = ++piRequestId.current;
    setPiLoading(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    try {
      const rec = await getHostRecommendations(user.id, selectedListing.id);
      if (piRequestId.current !== thisRequestId) return;
      if (rec?.recommendations) {
        const map = new Map<string, string>();
        const order: string[] = [];
        rec.recommendations.forEach((r: any) => {
          if (r.type === 'renter' && r.target_id) {
            map.set(r.target_id, r.reason || '');
            order.push(r.target_id);
          }
        });
        setPiRecommendedIds(map);
        setPiRecommendedOrder(order);
        setPiRevealedCount(0);
        if (usingBonus) {
          await consumePiBonusCall(user.id);
          setPiBonusCalls(prev => Math.max(0, prev - 1));
        } else if (piQuotaLimit !== -1) {
          setPiQuotaUsed(prev => prev + 1);
        }

        let count = 0;
        piRevealTimer.current = setInterval(() => {
          count++;
          setPiRevealedCount(count);
          if (count >= order.length) {
            if (piRevealTimer.current) { clearInterval(piRevealTimer.current); piRevealTimer.current = null; }
          }
        }, 600);
      } else {
        setPiRecommendedIds(new Map());
        showAlert({ title: 'No suggestions', message: 'Pi has no suggestions for this listing right now. Your full renter list is unchanged.' });
      }
    } catch {
      if (piRequestId.current === thisRequestId) setPiRecommendedIds(new Map());
    } finally {
      if (piRequestId.current === thisRequestId) setPiLoading(false);
    }
  }, [selectedListing, user?.id, piQuotaLimit, piQuotaUsed, piBonusCalls]);

  useEffect(() => {
    if (planLimits.hasAISuggestions && selectedListing && renters.length > 0) {
      const listingIsRoom = selectedListing.hostLivesIn === true;
      const hostTags = listingIsRoom ? (user?.profileData?.interests || []) : [];
      const suggestions = generateAISuggestions(renters, selectedListing, hostTags);
      setAiSuggestions(suggestions);

      const shortlisted = renters.filter(r => shortlistedIds.has(r.id));
      if (shortlisted.length >= 2 && planLimits.hasAIGroupSuggestions) {
        setBestGroupSuggestion(generateBestGroupSuggestion(shortlisted, selectedListing));
      }
    } else {
      setAiSuggestions([]);
      setBestGroupSuggestion(null);
    }
  }, [selectedListing, shortlistedIds, renters]);

  const applyFilters = () => {
    let filtered = [...renters];

    if (selectedListing) {
      const { filtered: transitFiltered, summary } = filterRentersForListing(allProfiles, selectedListing);
      setTransitFilterSummary(summary);
      const transitCompatibleIds = new Set(transitFiltered.map(r => r.id));
      filtered = filtered.filter(r => transitCompatibleIds.has(r.id));
    } else {
      setTransitFilterSummary(null);
    }

    filtered = filtered.filter(r => {
      if (roomTypeFilter === 'all') return true;
      if (roomTypeFilter === 'entire_apartment') {
        return r.roomType === 'entire_apartment' || r.roomType === 'entire' || r.roomType === 'apartment';
      }
      return r.roomType !== 'entire_apartment' && r.roomType !== 'entire' && r.roomType !== 'apartment';
    });

    if (neighborhoodFilter) {
      const nfLower = neighborhoodFilter.toLowerCase();
      filtered = filtered.filter(r =>
        r.neighborhood?.toLowerCase().includes(nfLower) ||
        r.preferred_neighborhoods?.some(n => n.toLowerCase().includes(nfLower))
      );
    }

    if (searchText) {
      const q = searchText.toLowerCase();
      filtered = filtered.filter(r =>
        r.name?.toLowerCase().includes(q) ||
        r.neighborhood?.toLowerCase().includes(q) ||
        r.city?.toLowerCase().includes(q) ||
        r.preferred_neighborhoods?.some(n => n.toLowerCase().includes(q))
      );
    }

    for (const key of activeFilters) {
      const [cat, val] = key.split(':');
      if (cat === 'budget') {
        // "No limit" renters (matching gaps) fit every budget band.
        const noLimit = filtered.filter(r => r.budgetNoLimit);
        if (val === 'Under $1K') filtered = filtered.filter(r => (r.budgetMax ?? Infinity) < 1000);
        else if (val === '$1K-$1.5K') filtered = filtered.filter(r => (r.budgetMax ?? 0) >= 1000 && (r.budgetMin ?? 0) <= 1500);
        else if (val === '$1.5K-$2K') filtered = filtered.filter(r => (r.budgetMax ?? 0) >= 1500 && (r.budgetMin ?? 0) <= 2000);
        else if (val === '$2K+') filtered = filtered.filter(r => (r.budgetMax ?? 0) >= 2000);
        else if (val === 'Under $2K') filtered = filtered.filter(r => (r.budgetMax ?? Infinity) < 2000);
        else if (val === '$2K-$3K') filtered = filtered.filter(r => (r.budgetMax ?? 0) >= 2000 && (r.budgetMin ?? 0) <= 3000);
        else if (val === '$3K-$4K') filtered = filtered.filter(r => (r.budgetMax ?? 0) >= 3000 && (r.budgetMin ?? 0) <= 4000);
        else if (val === '$4K+') filtered = filtered.filter(r => (r.budgetMax ?? 0) >= 4000);
        filtered = [...filtered, ...noLimit.filter(r => !filtered.includes(r))];
      } else if (cat === 'lifestyle') {
        if (val === 'Non-smoker') filtered = filtered.filter(r => !r.smoking || r.smoking === 'no' || r.smoking === 'never');
        else if (val === 'Has pets') filtered = filtered.filter(r => r.hasPets || r.pets);
        else if (val === 'No pets') filtered = filtered.filter(r => !r.hasPets && !r.pets);
        else if (val === 'Early bird') filtered = filtered.filter(r => r.sleepSchedule === 'early');
        else if (val === 'Night owl') filtered = filtered.filter(r => r.sleepSchedule === 'late');
      } else if (cat === 'moveIn') {
        const now = new Date();
        const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        const endOfNextMonth = new Date(now.getFullYear(), now.getMonth() + 2, 0);
        if (val === 'This month') filtered = filtered.filter(r => {
          if (!r.moveInDate) return false;
          const d = new Date(r.moveInDate);
          return d <= endOfMonth;
        });
        else if (val === 'Next month') filtered = filtered.filter(r => {
          if (!r.moveInDate) return false;
          const d = new Date(r.moveInDate);
          return d > endOfMonth && d <= endOfNextMonth;
        });
        else if (val === 'Flexible') filtered = filtered.filter(r => !r.moveInDate);
      } else if (cat === 'clean') {
        if (val === '8+ (Very clean)') filtered = filtered.filter(r => (r.cleanliness ?? 0) >= 8);
        else if (val === '6-7 (Average)') filtered = filtered.filter(r => (r.cleanliness ?? 0) >= 6 && (r.cleanliness ?? 10) <= 7);
        else if (val === 'Under 6') filtered = filtered.filter(r => (r.cleanliness ?? 10) < 6);
      } else if (cat === 'bedrooms') {
        if (val === '1BR') filtered = filtered.filter(r => r.desiredBedrooms === 1);
        else if (val === '2BR') filtered = filtered.filter(r => r.desiredBedrooms === 2);
        else if (val === '3BR+') filtered = filtered.filter(r => (r.desiredBedrooms ?? 0) >= 3);
      }
    }

    // Legal G1 / no-license limits: Pi may only REORDER. It never removes a renter from the list.
    // (The Pi-first reorder is applied after the host's own sort below, so the full eligible list stays visible.)

    if (sortBy === 'budget') {
      filtered.sort((a, b) => (a.budgetMin ?? 0) - (b.budgetMin ?? 0));
    } else if (sortBy === 'name') {
      filtered.sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
    } else if (sortBy === 'moveIn') {
      filtered.sort((a, b) => {
        const da = a.moveInDate ? new Date(a.moveInDate).getTime() : Infinity;
        const db = b.moveInDate ? new Date(b.moveInDate).getTime() : Infinity;
        return da - db;
      });
    } else if (selectedListing) {
      filtered.sort((a, b) => calculateRenterRelevance(b, selectedListing) - calculateRenterRelevance(a, selectedListing));
    }

    if (HOST_PI_RANKING_ENABLED && piSortActive && piRecommendedOrder.length > 0) {
      filtered = reorderWithPiFirst(filtered, piRecommendedOrder);
    }
    // Paid profile boost: live-boosted renters first (live ids from boosts with the expiry in the query).
    // CTO-66: after filters and Pi ordering; boosted renters capped at ~1 in 3 slots.
    filtered = placeBoostedFairly(filtered, (r) => liveBoostsRef.current.has(String(r.id)), user?.id ?? '');

    setFilteredRenters(filtered);
  };

  const isCompanyHost = user?.hostType === 'company';

  const shortlistingRef = useRef(new Set<string>());
  const handleShortlist = async (renter: AgentRenter) => {
    if (!user) return;
    if (shortlistingRef.current.has(renter.id)) return;
    shortlistingRef.current.add(renter.id);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    try {
      if (shortlistedIds.has(renter.id)) {
        const prevIds = new Set(shortlistedIds);
        setShortlistedIds(prev => { const next = new Set(prev); next.delete(renter.id); return next; });
        try {
          await removeFromShortlist(user.id, renter.id);
          if (isCompanyHost) { try { await companyRemoveFromShortlist(user.id, renter.id, selectedListing?.id); } catch {} }
        } catch (e) {
          setShortlistedIds(prevIds);
          showAlert({ title: 'Error', message: 'Failed to update shortlist. Please try again.' });
        }
        return;
      }

      if (!canAgentShortlist(agentPlan, shortlistedIds.size)) {
        showAlert({ title: 'Shortlist Limit Reached', message: `Your ${planLimits.label} plan allows up to ${planLimits.shortlistLimit} shortlisted renters. Upgrade to shortlist more.` });
        return;
      }

      const prevIds = new Set(shortlistedIds);
      setShortlistedIds(prev => new Set(prev).add(renter.id));
      try {
        const result = await addToShortlist(user.id, renter.id, selectedListing?.id);
        if (!result.success) {
          setShortlistedIds(prevIds);
          if (result.error) showAlert({ title: 'Cannot Shortlist', message: result.error });
          return;
        }
        if (isCompanyHost) {
          try { await companyShortlistRenter(user.id, renter.id, selectedListing?.id); } catch (e) {
            console.warn('Company shortlist failed:', e);
          }
        }
      } catch (e) {
        setShortlistedIds(prevIds);
        showAlert({ title: 'Error', message: 'Failed to update shortlist. Please try again.' });
      }
    } catch (e) {
      console.error('[BrowseRenters] Shortlist error:', e);
    } finally {
      shortlistingRef.current.delete(renter.id);
    }
  };

  const toggleGroup = useCallback((id: string) => {
    setSelectedForGroup(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setGroupInviteSent(false);
  }, []);

  const toggleMatrix = useCallback((id: string) => {
    setMatrixRenters(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, []);

  const toggleFilter = useCallback((key: string) => {
    setActiveFilters(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const isEntireSeeker = isEntireSeekerFn;
  const isRoomSeeker = (renter: AgentRenter) => !isEntireSeeker(renter);

  const openGroupNamePrompt = (action: 'build' | 'invite') => {
    if (!user || selectedForGroup.size < 2) return;
    const members = renters.filter(r => selectedForGroup.has(r.id));
    const suggested = suggestGroupName(members, selectedListing);
    setGroupNameInput(suggested);
    setGroupNameAction(action);
    setShowGroupNameModal(true);
  };

  const handleGroupNameConfirm = async () => {
    if (!user || !groupNameInput.trim()) return;
    setShowGroupNameModal(false);
    const members = renters.filter(r => selectedForGroup.has(r.id));
    const eligible = members.filter(r => acceptsAgentOffers(r.acceptAgentOffers));
    if (eligible.length < 2) {
      showAlert({ title: 'Not Enough', message: 'Not enough eligible renters.' });
      return;
    }
    setSendingNow(true);
    try {
      const { groups: existingGroups } = await getAgentGroups(user.id);
      const activeCount = existingGroups.filter(g => g.groupStatus !== 'dissolved' && g.groupStatus !== 'complete').length;
      if (!canAgentCreateGroup(agentPlan, activeCount)) {
        showAlert({ title: 'Group Limit', message: 'Upgrade your plan to create more groups.' });
        setSendingNow(false);
        return;
      }
      const matrix = calculatePairMatrix(eligible);
      const avgCompat = matrix.length > 0 ? Math.round(matrix.reduce((s, p) => s + p.score, 0) / matrix.length) : 0;
      const status: 'assembling' | 'invited' = groupNameAction === 'build' ? 'assembling' : 'invited';
      const group: AgentGroup = {
        id: `ag_${Date.now()}`,
        name: groupNameInput.trim(),
        agentId: user.id,
        targetListingId: selectedListing?.id,
        targetListing: selectedListing || undefined,
        members: eligible,
        memberIds: eligible.map(r => r.id),
        groupStatus: status,
        avgCompatibility: avgCompat,
        combinedBudgetMin: eligible.reduce((s, r) => s + (r.budgetMin ?? 0), 0),
        combinedBudgetMax: eligible.reduce((s, r) => s + (r.budgetMax ?? 0), 0),
        coversRent: selectedListing ? eligible.reduce((s, r) => s + (r.budgetMax ?? 0), 0) >= selectedListing.price : false,
        invites: [],
        createdAt: new Date().toISOString(),
      };
      const created = await createAgentGroup(group);

      if (groupNameAction === 'invite') {
        setInviteSheetGroupId(created?.id ?? null);
        setInviteSheetGroupName(groupNameInput.trim());
        setInviteSheetMembers(eligible);
        setSelectedForGroup(new Set());
        setGroupInviteSent(false);
        setSendingNow(false);
        setInviteSheetVisible(true);
        return;
      }

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setSelectedForGroup(new Set());
      setGroupInviteSent(false);
      showAlert({ title: 'Group Saved', message: `"${groupNameInput.trim()}" saved to My Groups \u2192 Assembling` });
    } catch (e) {
      showAlert({ title: 'Error', message: groupNameAction === 'build' ? 'Failed to save group.' : 'Failed to send invites.' });
    }
    setSendingNow(false);
  };

  const handleInviteSheetSend = async (messages: Record<string, string>) => {
    if (!user) return;
    // CTO-65: an invite is always for one of the host's real listings and the group that was just saved (no made-up ids).
    if (!selectedListing || !inviteSheetGroupId) {
      showAlert({ title: 'Pick a listing', message: 'Choose one of your listings at the top, then send the invite.' });
      return;
    }
    const memberIds = inviteSheetMembers.map(m => m.id);
    const firstMsg = Object.values(messages)[0] || '';
    await sendAgentInvites(
      user.id, user.name ?? '', inviteSheetGroupId,
      memberIds, selectedListing, firstMsg,
      inviteSheetMembers.map(r => ({ id: r.id, name: r.name, photo: r.photos?.[0] }))
    );
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setInviteSheetVisible(false);
    showAlert({ title: 'Invites Sent', message: `"${inviteSheetGroupName}" created and invites sent to ${inviteSheetMembers.length} renters.` });
  };

  const handleSendNow = async () => {
    if (!user || !bestGroupSuggestion || !selectedListing) return;
    const groupMembers: AgentRenter[] = bestGroupSuggestion.group;
    const eligible = groupMembers.filter(r => acceptsAgentOffers(r.acceptAgentOffers));
    if (eligible.length < 2) {
      showAlert({ title: 'Not Enough', message: 'Not enough eligible renters to form a group.' });
      return;
    }
    const ok = await confirm({
      title: 'Send Invites Now',
      message: `Create a group and send invites to ${eligible.length} renters for "${selectedListing.title}"?`,
    });
    if (!ok) return;
    setSendingNow(true);
    try {
      const { groups: existingGroups } = await getAgentGroups(user.id);
      const activeCount = existingGroups.filter(g => g.groupStatus !== 'dissolved' && g.groupStatus !== 'complete').length;
      if (!canAgentCreateGroup(agentPlan, activeCount)) {
        showAlert({ title: 'Group Limit', message: 'Upgrade your plan to create more groups.' });
        setSendingNow(false);
        return;
      }
      const matrix = calculatePairMatrix(eligible);
      const avgCompat = matrix.length > 0 ? Math.round(matrix.reduce((s, p) => s + p.score, 0) / matrix.length) : 0;
      const group: AgentGroup = {
        id: `ag_${Date.now()}`,
        name: `${selectedListing.title} - Agent Group`,
        agentId: user.id,
        targetListingId: selectedListing.id,
        targetListing: selectedListing,
        members: eligible,
        memberIds: eligible.map(r => r.id),
        groupStatus: 'invited',
        avgCompatibility: avgCompat,
        combinedBudgetMin: eligible.reduce((s, r) => s + (r.budgetMin ?? 0), 0),
        combinedBudgetMax: eligible.reduce((s, r) => s + (r.budgetMax ?? 0), 0),
        coversRent: eligible.reduce((s, r) => s + (r.budgetMax ?? 0), 0) >= selectedListing.price,
        invites: [],
        createdAt: new Date().toISOString(),
      };
      const created = await createAgentGroup(group);
      await sendAgentInvites(
        user.id, user.name ?? '', created.id,
        eligible.map(r => r.id), selectedListing, '',
        eligible.map(r => ({ id: r.id, name: r.name, photo: r.photos?.[0] }))
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showAlert({ title: 'Invites Sent', message: `Group created and invites sent to ${eligible.length} renters.` });
    } catch (e) {
      showAlert({ title: 'Error', message: 'Failed to create group. Please try again.' });
    }
    setSendingNow(false);
  };

  const renderCompactRow = (item: AgentRenter) => {
    const inGroup = selectedForGroup.has(item.id);
    const inMatrix = matrixRenters.has(item.id);
    const photo = item.photos?.[0];
    const wantsEntire = isEntireSeeker(item);

    return (
      <View key={item.id} style={st.compactRow}>
        <Pressable onPress={() => toggleGroup(item.id)} style={[st.checkbox, inGroup ? st.checkboxActive : null]}
          hitSlop={hitSlopFor(22)} accessibilityRole="checkbox" {...a11yState({ checked: inGroup })}
          accessibilityLabel={`Select ${item.name} for group`}>
          {inGroup ? <Feather name="check" size={14} color={tokens.onHostAccent} /> : null}
        </Pressable>
        {photo ? (
          <Image source={{ uri: photo }} style={st.compactAvatar} />
        ) : (
          <View style={[st.compactAvatar, { backgroundColor: theme.backgroundDefault, alignItems: 'center', justifyContent: 'center' }]}>
            <Feather name="user" size={18} color={theme.textFaint} />
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={{ fontWeight: '600', fontSize: 14, color: theme.text }}>{item.name?.split(' ')[0]}</Text>
            {item.adultVerified ? <Text style={{ fontSize: MIN_TEXT, color: MUTED }}>18+ verified</Text> : null}
          </View>
            {(liveBoostEndsRef.current.has(String(item.id)) ? <BoostedBadge msLeft={boostMsLeft(liveBoostEndsRef.current.get(String(item.id)))} style={{ alignSelf: 'flex-start', marginTop: 6 }} /> : null)}
          <HostRenterGender renterId={item.id} />
          <VerificationStatusChips status={verificationStatuses[item.id]} compact />
          <Text style={{ fontSize: MIN_TEXT, color: GREEN, fontWeight: '600' }}>
            {item.budgetMin != null && item.budgetMax != null
              ? `$${item.budgetMin.toLocaleString()} - $${item.budgetMax.toLocaleString()}`
              : ''}
          </Text>
        </View>
        {wantsEntire ? (
          item.desiredBedrooms ? (
            <View style={{ backgroundColor: 'rgba(59,130,246,0.1)', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 }}>
              <Text style={{ fontSize: MIN_TEXT, fontWeight: '600', color: theme.info }}>{item.desiredBedrooms}BR+</Text>
            </View>
          ) : null
        ) : (
          <Pressable
            onPress={() => toggleMatrix(item.id)}
            style={[st.matrixToggle, inMatrix ? st.matrixToggleActive : null]}
          >
            <Feather name="grid" size={14} color={inMatrix ? GREEN : MUTED} />
            <Text style={{ fontSize: MIN_TEXT, color: inMatrix ? GREEN : MUTED, fontWeight: '600' }}>
              {inMatrix ? 'In Matrix' : 'Match'}
            </Text>
          </Pressable>
        )}
      </View>
    );
  };

  const renderRenterCard = ({ item }: { item: AgentRenter }) => {
    const inMatrix = matrixRenters.has(item.id);
    const photo = item.photos?.[0];
    const optedOut = !acceptsAgentOffers(item.acceptAgentOffers);
    const wantsEntire = isEntireSeeker(item);
    const inGroup = selectedForGroup.has(item.id);
    const isExpanded = expandedCard === item.id;
    const tags = getQuickTags(item, theme.info);
    const lastActive = getLastActiveLabel(item.lastActiveAt);

    if (viewMode === 'compact') return renderCompactRow(item);

    return (
      <View style={[st.card, inGroup ? { borderColor: ACCENT + '40' } : null, optedOut ? { opacity: 0.5 } : null]}>
        <View style={{ padding: 16, paddingBottom: 0, flexDirection: 'row', gap: 14 }}>
          <View style={{ position: 'relative', flexShrink: 0 }}>
            {photo ? (
              <Image source={{ uri: photo }} style={st.cardAvatar} />
            ) : (
              <View style={[st.cardAvatar, { backgroundColor: theme.backgroundDefault, alignItems: 'center', justifyContent: 'center' }]}>
                <Feather name="user" size={28} color={theme.textFaint} />
              </View>
            )}
          </View>

          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Text style={st.cardName}>{item.name}</Text>
              {item.adultVerified ? <Text style={{ fontSize: MIN_TEXT, color: MUTED }}>18+ verified</Text> : null}
              <VerificationStatusChips status={verificationStatuses[item.id]} compact />
              <View style={{ marginLeft: 'auto' }}>
                <View style={{ backgroundColor: wantsEntire ? 'rgba(59,130,246,0.1)' : 'rgba(245,158,11,0.1)', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 }}>
                  <Text style={{ fontSize: MIN_TEXT, fontWeight: '600', color: wantsEntire ? '#3b82f6' : ACCENT }}>
                    {wantsEntire ? 'Entire' : 'Room'}
                  </Text>
                </View>
              </View>
            </View>
            {(liveBoostEndsRef.current.has(String(item.id)) ? <BoostedBadge msLeft={boostMsLeft(liveBoostEndsRef.current.get(String(item.id)))} style={{ alignSelf: 'flex-start', marginTop: 6 }} /> : null)}
          <HostRenterGender renterId={item.id} />
            {item.workHours || item.wfhDays != null ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
                <Feather name="clock" size={12} color={theme.textFaint} />
                <Text style={{ fontSize: MIN_TEXT, color: theme.textSecondary }}>
                  {[item.workHours ? ({ day: 'Works days', evening: 'Works evenings', night: 'Works overnight', variable: 'Hours vary' } as Record<string, string>)[item.workHours] : null,
                    item.wfhDays != null ? `WFH ${item.wfhDays} day${Number(item.wfhDays) === 1 ? '' : 's'}/wk` : null].filter(Boolean).join(' \u00b7 ')}
                </Text>
              </View>
            ) : null}
            {item.preferred_neighborhoods && item.preferred_neighborhoods.length > 0 ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
                <Feather name="map-pin" size={12} color={theme.textFaint} />
                <Text style={{ fontSize: MIN_TEXT, color: theme.textSecondary }} numberOfLines={1}>{item.preferred_neighborhoods.slice(0, 2).join(', ')}</Text>
              </View>
            ) : item.city ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
                <Feather name="map-pin" size={12} color={theme.textFaint} />
                <Text style={{ fontSize: MIN_TEXT, color: theme.textSecondary }}>{item.city}</Text>
              </View>
            ) : null}
            {item.budgetMin != null && item.budgetMax != null ? (
              <Text style={{ fontSize: 15, fontWeight: '700', color: GREEN, marginTop: 4 }}>
                ${item.budgetMin.toLocaleString()} - ${item.budgetMax.toLocaleString()}/mo
              </Text>
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }}>
              {item.moveInDate ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                  <Feather name="calendar" size={11} color={theme.textSecondary} />
                  <Text style={{ fontSize: MIN_TEXT, color: MUTED }}>
                    Move-in: {new Date(item.moveInDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                  </Text>
                </View>
              ) : null}
              {lastActive ? <Text style={{ fontSize: MIN_TEXT, color: MUTED }}>{lastActive}</Text> : null}
            </View>
          </View>

          {!wantsEntire ? (
            <Pressable
              onPress={() => optedOut ? showAlert({ title: 'Not Available', message: 'This renter is not accepting offers from agents.' }) : toggleMatrix(item.id)}
              style={[st.matrixToggle, inMatrix ? st.matrixToggleActive : null, { alignSelf: 'flex-start' }]}
              accessibilityRole="switch" {...a11yState({ checked: inMatrix, disabled: optedOut })}
              accessibilityLabel={`Add ${item.name} to compatibility matrix`}
            >
              <Feather name="grid" size={18} color={inMatrix ? GREEN : MUTED} />
              <Text style={{ fontSize: MIN_TEXT, color: inMatrix ? GREEN : MUTED, fontWeight: '600' }}>
                {inMatrix ? 'In Matrix' : 'Match'}
              </Text>
            </Pressable>
          ) : null}
        </View>

        {HOST_PI_RANKING_ENABLED && piRecommendedIds.has(item.id) ? (
          <View style={{ marginHorizontal: 16, marginTop: 6, alignSelf: 'flex-start' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FF5A4A', borderRadius: 999, paddingHorizontal: 6, paddingVertical: 2 }}>
              <Feather name="cpu" size={10} color="#C62F28" />
              <Text style={{ color: '#C62F28', fontSize: MIN_TEXT, fontWeight: '600' }}>{'\u03C0'} Pi suggestion</Text>
            </View>
            {piSortActive && piRecommendedIds.get(item.id) ? (
              <Text style={{ color: theme.textSecondary, fontSize: MIN_TEXT, marginTop: 3 }} numberOfLines={2}>{piRecommendedIds.get(item.id)}</Text>
            ) : null}
          </View>
        ) : null}

        <View style={{ paddingHorizontal: 16, paddingTop: 10, flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
          {tags.map(tag => (
            <View key={tag.label} style={[st.quickTag, { borderColor: tag.color + '20' }]}>
              <Text style={{ fontSize: MIN_TEXT, color: tag.color }}>{tag.label}</Text>
            </View>
          ))}
        </View>

        <View style={{ padding: 12, paddingTop: 12, flexDirection: 'row', gap: 8, paddingHorizontal: 16 }}>
          <Pressable
            style={st.actionBtn}
            onPress={() => {
              navigation.navigate('Chat', {
                conversationId: `agent-${user?.id}-${item.id}`,
                otherUser: { id: item.id, name: item.name, photos: item.photos },
              });
            }}
          >
            <Feather name="message-circle" size={16} color={theme.textSecondary} />
            <Text style={st.actionBtnText}>Message</Text>
          </Pressable>
          <Pressable
            style={[st.actionBtn, inGroup ? st.actionBtnAccent : st.actionBtnAccentOutline]}
            onPress={() => toggleGroup(item.id)}
            accessibilityRole="button" {...a11yState({ selected: inGroup })}
            accessibilityLabel={inGroup ? `Remove ${item.name} from group` : `Add ${item.name} to group`}
          >
            <Feather name={inGroup ? 'check' : 'user-plus'} size={16} color={inGroup ? tokens.onHostAccent : ACCENT_TEXT} />
            <Text style={[st.actionBtnText, { color: inGroup ? tokens.onHostAccent : ACCENT_TEXT }]}>
              {inGroup ? 'In Group' : 'Add to Group'}
            </Text>
          </Pressable>
          <Pressable
            style={[st.actionBtn, { paddingHorizontal: 12 }]}
            onPress={() => setExpandedCard(isExpanded ? null : item.id)}
            accessibilityRole="button" {...a11yState({ expanded: isExpanded })}
            accessibilityLabel={isExpanded ? `Hide details for ${item.name}` : `Show details for ${item.name}`}
          >
            <Feather name={isExpanded ? 'chevron-up' : 'chevron-down'} size={16} color={theme.textSecondary} />
          </Pressable>
        </View>

        {isExpanded ? (
          <View style={{ paddingHorizontal: 16, paddingBottom: 16, borderTopWidth: 1, borderTopColor: theme.cardElevated, paddingTop: 14 }}>
            {wantsEntire ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                {item.desiredBedrooms ? (
                  <View style={st.detailItem}>
                    <Feather name="home" size={13} color={theme.info} />
                    <Text style={st.detailText}>Bedrooms: {item.desiredBedrooms}+</Text>
                  </View>
                ) : null}
                {item.preferred_neighborhoods && item.preferred_neighborhoods.length > 0 ? (
                  <View style={st.detailItem}>
                    <Feather name="map-pin" size={13} color={theme.info} />
                    <Text style={st.detailText} numberOfLines={1}>
                      {item.preferred_neighborhoods.join(', ')}
                    </Text>
                  </View>
                ) : null}
                {item.moveInDate ? (
                  <View style={st.detailItem}>
                    <Feather name="calendar" size={13} color={theme.textSecondary} />
                    <Text style={st.detailText}>
                      Move-in: {new Date(item.moveInDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    </Text>
                  </View>
                ) : null}
                {item.locationFlexible ? (
                  <View style={st.detailItem}>
                    <Feather name="navigation" size={13} color={GREEN} />
                    <Text style={st.detailText}>Flexible on location</Text>
                  </View>
                ) : null}
                {item.budgetMax ? (
                  <View style={st.detailItem}>
                    <Feather name="dollar-sign" size={13} color={theme.textSecondary} />
                    <Text style={st.detailText}>Max budget: ${item.budgetMax.toLocaleString()}/mo</Text>
                  </View>
                ) : null}
                {item.workLocation ? (
                  <View style={st.detailItem}>
                    <Feather name="briefcase" size={13} color={theme.textSecondary} />
                    <Text style={st.detailText}>
                      {({ remote: 'Remote', hybrid: 'Hybrid', office: 'In-office', shifts: 'Shift work', wfh: 'Remote' } as Record<string, string>)[item.workLocation] || item.workLocation}
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                {item.sleepSchedule ? (
                  <View style={st.detailItem}>
                    <Feather name="moon" size={13} color={theme.textSecondary} />
                    <Text style={st.detailText}>Sleep: {item.sleepSchedule}</Text>
                  </View>
                ) : null}
                {item.cleanliness != null ? (
                  <View style={st.detailItem}>
                    <Feather name="star" size={13} color={theme.textSecondary} />
                    <Text style={st.detailText}>Clean: {item.cleanliness}/10</Text>
                  </View>
                ) : null}
                {item.noiseTolerance != null ? (
                  <View style={st.detailItem}>
                    <Feather name="volume-2" size={13} color={theme.textSecondary} />
                    <Text style={st.detailText}>Noise: {item.noiseTolerance}/10</Text>
                  </View>
                ) : null}
                {item.guestPolicy ? (
                  <View style={st.detailItem}>
                    <Feather name="home" size={13} color={theme.textSecondary} />
                    <Text style={st.detailText}>Guests: {item.guestPolicy}</Text>
                  </View>
                ) : null}
                <View style={st.detailItem}>
                  <Feather name="heart" size={13} color={theme.textSecondary} />
                  <Text style={st.detailText}>
                    {item.hasPets || item.pets ? 'Has pets' : item.noPetsAllergy ? 'Pet allergy' : 'No pets'}
                  </Text>
                </View>
                <View style={st.detailItem}>
                  <Feather name="wind" size={13} color={theme.textSecondary} />
                  <Text style={st.detailText}>
                    {typeof item.smoking === 'string' ? (item.smoking === 'no' || item.smoking === 'never' ? 'Non-smoker' : item.smoking) : (item.smoking ? 'Smoker' : 'Non-smoker')}
                  </Text>
                </View>
              </View>
            )}
            {!wantsEntire && item.interests && item.interests.length > 0 ? (
              <View style={{ marginTop: 10, flexDirection: 'row', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <Text style={{ fontSize: MIN_TEXT, color: MUTED }}>Interests:</Text>
                {item.interests.slice(0, 6).map(i => (
                  <View key={i} style={{ backgroundColor: theme.card, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 }}>
                    <Text style={{ fontSize: MIN_TEXT, color: theme.textSecondary }}>{i}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    );
  };

  const visiblePiSuggestions = useMemo(() => {
    if (piRecommendedOrder.length === 0 || piRevealedCount === 0) return [];
    const revealedIds = piRecommendedOrder.slice(0, piRevealedCount);
    return aiSuggestions.filter(s => revealedIds.includes(s.renter.id));
  }, [piRecommendedOrder, piRevealedCount, aiSuggestions]);

  const renderAIPanel = () => {
    if (!planLimits.hasAISuggestions || !selectedListing) return null;
    if (piRecommendedOrder.length === 0 && aiSuggestions.length === 0) return null;

    const showingPiResults = piRecommendedOrder.length > 0;
    const displaySuggestions = showingPiResults ? visiblePiSuggestions : aiSuggestions;
    if (displaySuggestions.length === 0 && !piLoading) return null;

    return (
      <View style={st.aiPanel}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <Feather name="zap" size={18} color={ACCENT_TEXT} />
          <Text style={{ color: ACCENT_TEXT, fontSize: 14, fontWeight: '700', flex: 1 }}>
            {showingPiResults
              ? `Pi suggestions for "${selectedListing.title}" (${piRevealedCount}/${piRecommendedOrder.length}). Order only; every renter stays in your list.`
              : `Pi suggestions for "${selectedListing.title}"`}
          </Text>
        </View>
        {piLoading ? (
          <View style={{ alignItems: 'center', paddingVertical: 20 }}>
            <ActivityIndicator color={theme.pi} size="small" />
            <Text style={{ color: theme.pi, fontSize: MIN_TEXT, marginTop: 8 }}>Pi is analyzing renters...</Text>
          </View>
        ) : null}
        {displaySuggestions.map((s, idx) => (
          <View key={s.renter.id} style={{ backgroundColor: theme.borderFaint, borderRadius: 12, padding: 12, marginBottom: 8, opacity: showingPiResults && idx === displaySuggestions.length - 1 && piRevealedCount < piRecommendedOrder.length ? 0.7 : 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              {s.renter.photos?.[0] ? <Image source={{ uri: s.renter.photos[0] }} style={{ width: 40, height: 40, borderRadius: 20 }} /> : null}
              <View style={{ flex: 1 }}>
                <Text style={{ color: theme.text, fontSize: 14, fontWeight: '600' }}>{s.renter.name}</Text>
                <HostRenterGender renterId={s.renter.id} />
                <Text style={{ color: theme.textSecondary, fontSize: MIN_TEXT, marginTop: 2 }}>{s.reason}</Text>
              </View>
              <View style={{ borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: s.listingFitScore >= 80 ? GREEN : ACCENT }}>
                <Text style={{ color: tokens.onHostAccent, fontSize: MIN_TEXT, fontWeight: '700' }}>{s.listingFitScore}%</Text>
              </View>
            </View>
            <Pressable style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8, alignSelf: 'flex-end' }} onPress={() => handleShortlist(s.renter)}>
              <Feather name="plus" size={14} color={shortlistedIds.has(s.renter.id) ? ACCENT_TEXT : theme.text} />
              <Text style={{ color: shortlistedIds.has(s.renter.id) ? ACCENT_TEXT : theme.text, fontSize: MIN_TEXT, fontWeight: '600' }}>
                {shortlistedIds.has(s.renter.id) ? 'Shortlisted' : 'Shortlist'}
              </Text>
            </Pressable>
          </View>
        ))}
        {bestGroupSuggestion ? (
          <View style={{ backgroundColor: 'rgba(245,158,11,0.08)', borderRadius: 12, padding: 12, marginTop: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <Feather name="users" size={16} color={ACCENT_TEXT} />
              <Text style={{ color: ACCENT_TEXT, fontSize: 14, fontWeight: '700' }}>Best group suggestion</Text>
            </View>
            <Text style={{ color: theme.text, fontSize: 14, fontWeight: '600', marginTop: 4 }}>{bestGroupSuggestion.names.join(' + ')}</Text>
            <Text style={{ color: theme.textSecondary, fontSize: MIN_TEXT, marginTop: 4 }}>{bestGroupSuggestion.avgCompatibility}% avg compatibility</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              <Pressable
                style={{ flex: 1, backgroundColor: ACCENT, borderRadius: 10, paddingVertical: 10, alignItems: 'center' }}
                onPress={() => navigation.navigate('AgentGroupBuilder', {
                  preselectedIds: bestGroupSuggestion.group.map((r: AgentRenter) => r.id),
                  listingId: selectedListing?.id,
                })}
              >
                <Text style={{ color: tokens.onHostAccent, fontWeight: '700', fontSize: 14 }}>Build & Review</Text>
              </Pressable>
              <Pressable
                style={{ flex: 1, backgroundColor: GREEN, borderRadius: 10, paddingVertical: 10, alignItems: 'center' }}
                onPress={handleSendNow}
                disabled={sendingNow}
              >
                {sendingNow ? <ActivityIndicator color={tokens.onHostAccent} size="small" /> : (
                  <Text style={{ color: tokens.onHostAccent, fontWeight: '700', fontSize: 14 }}>Send Now</Text>
                )}
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>
    );
  };

  const renderHeader = () => (
    <View>
      <View style={st.searchRow}>
        <View style={st.searchInput}>
          <Feather name="search" size={18} color={theme.textFaint} />
          <TextInput
            placeholder="Search by name, job, or neighborhood..."
            placeholderTextColor={theme.textSecondary}
            value={searchText}
            onChangeText={setSearchText}
            style={st.searchField}
          />
          {searchText ? (
            <Pressable onPress={() => setSearchText('')}>
              <Feather name="x" size={16} color={theme.textFaint} />
            </Pressable>
          ) : null}
        </View>
        <Pressable
          onPress={() => setShowFilters(!showFilters)}
          style={[st.filterBtn, (showFilters || activeFilters.size > 0) ? st.filterBtnActive : null]}
        >
          <Feather name="sliders" size={20} color={(showFilters || activeFilters.size > 0) ? ACCENT_TEXT : MUTED} />
          {activeFilters.size > 0 ? (
            <View style={st.filterBadge}>
              <Text style={{ fontSize: MIN_TEXT, fontWeight: '700', color: tokens.onHostAccent }}>{activeFilters.size}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>
      <View style={{ marginBottom: 8 }}>
        <VerifiedOnlyToggle value={verifiedRentersOnly} onChange={setVerifiedRentersOnly} />
      </View>

      {showFilters ? (
        <View style={st.filterPanel}>
          {Object.entries(roomTypeFilter === 'entire_apartment' ? ENTIRE_FILTER_OPTIONS : ROOM_FILTER_OPTIONS).map(([category, options]) => (
            <View key={category} style={{ marginBottom: 12 }}>
              <Text style={st.filterCatLabel}>{category.toUpperCase()}</Text>
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                {options.map(opt => {
                  const key = `${category}:${opt}`;
                  const active = activeFilters.has(key);
                  return (
                    <Pressable key={key} onPress={() => toggleFilter(key)} style={[st.filterChip, active ? st.filterChipActive : null]}
                      accessibilityRole="checkbox" {...a11yState({ checked: active })} accessibilityLabel={`${category}: ${opt}`}>
                      <Text style={[st.filterChipText, active ? st.filterChipTextActive : null]}>{opt}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
          {activeFilters.size > 0 ? (
            <Pressable onPress={() => setActiveFilters(new Set())} accessibilityRole="button" accessibilityLabel="Clear all filters" style={{ minHeight: MIN_TAP, justifyContent: 'center' }}>
              <Text style={{ fontSize: MIN_TEXT, color: ACCENT_TEXT, fontWeight: '600' }}>Clear all filters</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {selectedListing && !loadError ? (
        <HostMatchmakerPicks
          listing={selectedListing as any}
          renters={shownRenters as any}
          hostId={user?.id ?? null}
          hostType={hostType ?? null}
        />
      ) : null}

      <Pressable
        style={[st.listingSelector, selectedListing ? { borderColor: ACCENT + '50', backgroundColor: ACCENT + '08' } : null]}
        onPress={() => setShowListingPicker(true)}
      >
        <Feather name="home" size={18} color={ACCENT_TEXT} />
        <Text style={{ flex: 1, fontSize: 14, color: selectedListing ? '#fff' : MUTED }} numberOfLines={1}>
          {selectedListing ? selectedListing.title : 'Select a listing to filter renters'}
        </Text>
        <Feather name="chevron-down" size={16} color={theme.textFaint} />
      </Pressable>

      <Pressable
        style={st.piGroupsBanner}
        onPress={() => navigation.navigate('PiMatchedGroups', { listing: selectedListing || undefined })}
      >
        <View style={st.piGroupsIcon}>
          <Feather name="zap" size={20} color={theme.pi} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '700', fontSize: 14, color: theme.text }}>{'\u03C0'} Pi Matched Groups</Text>
          <Text style={{ fontSize: MIN_TEXT, color: theme.textSecondary, marginTop: 1 }}>Browse pre-vetted roommate groups</Text>
        </View>
        <Feather name="chevron-right" size={18} color={theme.textFaint} />
      </Pressable>

      {HOST_PI_RANKING_ENABLED && selectedListing && piRecommendedIds.size > 0 && piRevealedCount >= piRecommendedOrder.length ? (
        <Pressable
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FFE9E6', borderRadius: 999, padding: 10, marginBottom: 10, borderWidth: 1, borderColor: '#FF5A4A' }}
          onPress={() => setPiSortActive(!piSortActive)}
        >
          <Feather name="cpu" size={12} color="#C62F28" />
          <Text style={{ color: '#C62F28', fontSize: MIN_TEXT, fontWeight: '600' }}>
            {piSortActive
              ? `\u03C0 Pi order on: ${piRecommendedIds.size} suggested first, all renters shown. Tap for default order`
              : `\u03C0 Pi order off (default order, all renters). Tap to put ${piRecommendedIds.size} Pi suggestions first`}
          </Text>
        </Pressable>
      ) : null}

      <View style={st.controlsRow}>
        <View style={st.roomToggle}>
          {['all', 'entire_apartment', 'room'].map(type => (
            <Pressable
              key={type}
              onPress={() => { setRoomTypeFilter(type); setActiveFilters(new Set()); }}
              style={[st.roomToggleBtn, roomTypeFilter === type ? st.roomToggleBtnActive : null]}
              accessibilityRole="radio" {...a11yState({ selected: roomTypeFilter === type, checked: roomTypeFilter === type })}
              accessibilityLabel={type === 'all' ? 'All renters' : type === 'room' ? 'Looking for a room' : 'Looking for an entire apartment'}
            >
              <Text style={[st.roomToggleBtnText, roomTypeFilter === type ? st.roomToggleBtnTextActive : null]}>
                {type === 'all' ? 'All' : type === 'room' ? 'Room' : 'Entire'}
              </Text>
            </Pressable>
          ))}
        </View>
        <View style={{ flex: 1 }} />

        <Pressable onPress={() => setShowSortDropdown(!showSortDropdown)} style={st.sortBtn}>
          <Feather name="bar-chart-2" size={14} color={theme.textSecondary} />
          <Text style={{ fontSize: MIN_TEXT, color: theme.textSecondary }}>
            {sortBy === 'recent' ? 'Recent' : sortBy === 'budget' ? 'Budget' : sortBy === 'name' ? 'Name' : 'Move-in'}
          </Text>
        </Pressable>

        <View style={st.viewToggle}>
          <Pressable onPress={() => setViewMode('cards')} style={[st.viewToggleBtn, viewMode === 'cards' ? st.viewToggleBtnActive : null]}>
            <Feather name="grid" size={14} color={viewMode === 'cards' ? '#fff' : MUTED} />
          </Pressable>
          <Pressable onPress={() => setViewMode('compact')} style={[st.viewToggleBtn, viewMode === 'compact' ? st.viewToggleBtnActive : null]}>
            <Feather name="list" size={14} color={viewMode === 'compact' ? '#fff' : MUTED} />
          </Pressable>
        </View>
      </View>

      {showSortDropdown ? (
        <View style={st.sortDropdown}>
          {[
            { key: 'recent', label: 'Recently active' },
            { key: 'budget', label: 'Budget: low to high' },
            { key: 'moveIn', label: 'Move-in date' },
            { key: 'name', label: 'Name: A to Z' },
          ].map(opt => (
            <Pressable
              key={opt.key}
              onPress={() => { setSortBy(opt.key as any); setShowSortDropdown(false); }}
              style={[st.sortOption, sortBy === opt.key ? { backgroundColor: 'rgba(245,158,11,0.1)' } : null]}
            >
              <Text style={{ fontSize: MIN_TEXT, color: sortBy === opt.key ? ACCENT_TEXT : theme.text }}>{opt.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <Text style={{ fontSize: MIN_TEXT, color: MUTED }}>{shownRenters.length} renters</Text>
        {roomTypeFilter !== 'entire_apartment' ? (
          <Pressable
            onPress={async () => {
              if (!matrixAccess.hasAccess) {
                const isCompany = hostType === 'company';
                const upgradeTo = isCompany ? 'Company Pro' : 'Agent Pro';
                showAlert({ title: 'Pro Feature', message: `Compatibility Matrix is available on ${upgradeTo} and above plans.` });
                return;
              }
              if (matrixAccess.limit !== -1) {
                const monthStart = new Date();
                monthStart.setDate(1);
                monthStart.setHours(0, 0, 0, 0);
                const { count } = await supabase
                  .from('pi_usage_log')
                  .select('*', { count: 'exact', head: true })
                  .eq('user_id', user!.id)
                  .eq('feature', 'compatibility_matrix')
                  .gte('created_at', monthStart.toISOString());
                const used = count ?? 0;
                if (used >= matrixAccess.limit) {
                  showAlert({ title: 'Monthly Limit Reached', message: `You've used all ${matrixAccess.limit} Compatibility Matrix views this month. Upgrade to Pro for unlimited access.` });
                  return;
                }
              }
              let matrixList = renters.filter(r => matrixRenters.has(r.id));
              if (selectedListing) {
                const perPersonRent = selectedListing.bedrooms > 0
                  ? Math.ceil(selectedListing.price / selectedListing.bedrooms)
                  : selectedListing.price;
                matrixList = matrixList.filter(r => {
                  const canAfford = !r.budgetMax || r.budgetMax >= perPersonRent * 0.7;
                  const rightType = !r.roomType || r.roomType === 'room' || r.roomType === 'private_room' || r.roomType === 'shared_room';
                  return canAfford && rightType;
                });
              }
              if (matrixList.length < 2) {
                showAlert({
                  title: 'Not Enough Matches',
                  message: 'Tap "Match" on at least 2 renters to compare them in the compatibility matrix.',
                });
                return;
              }
              if (matrixAccess.limit !== -1 && user?.id) {
                await supabase.from('pi_usage_log').insert({
                  user_id: user.id,
                  feature: 'compatibility_matrix',
                  created_at: new Date().toISOString(),
                });
                setMatrixViewsRemaining(prev => prev !== null ? Math.max(0, prev - 1) : null);
              }
              navigation.navigate('RenterCompatibility', { renters: matrixList, listingId: selectedListing?.id, listing: selectedListing });
            }}
            style={st.matrixNavBtn}
          >
            <Feather name="grid" size={14} color={GREEN} />
            <Text style={{ color: GREEN, fontSize: MIN_TEXT, fontWeight: '600' }}>Matrix ({matrixRenters.size})</Text>
            {matrixAccess.hasAccess && matrixAccess.limit !== -1 && matrixViewsRemaining !== null ? (
              <View style={{ backgroundColor: matrixViewsRemaining > 0 ? '#22c55e22' : '#ef444422', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, marginLeft: 4 }}>
                <Text style={{ color: matrixViewsRemaining > 0 ? GREEN : theme.error, fontSize: MIN_TEXT, fontWeight: '700' }}>{matrixViewsRemaining} left</Text>
              </View>
            ) : null}
          </Pressable>
        ) : null}
      </View>

      {selectedForGroup.size > 0 ? (
        <View style={st.groupBar}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <Feather name="users" size={14} color={ACCENT_TEXT} />
            <Text style={{ fontSize: MIN_TEXT, fontWeight: '600', color: ACCENT_TEXT }}>Group: {selectedForGroup.size} selected</Text>
            <Pressable onPress={() => { setSelectedForGroup(new Set()); setGroupInviteSent(false); }} style={{ marginLeft: 'auto' }}>
              <Text style={{ color: MUTED, fontSize: MIN_TEXT }}>Clear</Text>
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {renters.filter(r => selectedForGroup.has(r.id)).map(r => (
                <View key={r.id} style={st.groupChip}>
                  {r.photos?.[0] ? (
                    <Image source={{ uri: r.photos[0] }} style={{ width: 24, height: 24, borderRadius: 12 }} />
                  ) : (
                    <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: theme.backgroundDefault, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ fontSize: MIN_TEXT, color: MUTED }}>{r.name?.charAt(0)}</Text>
                    </View>
                  )}
                  <Text style={{ fontSize: MIN_TEXT, color: theme.textSecondary }}>{r.name?.split(' ')[0]}</Text>
                  <Pressable onPress={() => toggleGroup(r.id)}>
                    <Feather name="x" size={12} color={theme.textFaint} />
                  </Pressable>
                </View>
              ))}
            </View>
          </ScrollView>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable
              onPress={() => openGroupNamePrompt('build')}
              disabled={sendingNow || selectedForGroup.size < 2}
              style={[st.sendInviteBtn, { flex: 1, backgroundColor: 'transparent', borderWidth: 1.5, borderColor: ACCENT }]}
            >
              <Feather name="folder-plus" size={15} color={ACCENT_TEXT} />
              <Text style={[st.sendInviteBtnText, { color: ACCENT_TEXT }]}>
                Build Group ({selectedForGroup.size})
              </Text>
            </Pressable>
            <Pressable
              onPress={() => openGroupNamePrompt('invite')}
              disabled={sendingNow || selectedForGroup.size < 2}
              style={[st.sendInviteBtn, { flex: 1 }]}
            >
              {sendingNow ? <ActivityIndicator color={theme.text} size="small" /> : (
                <>
                  <Feather name="send" size={15} color={theme.text} />
                  <Text style={st.sendInviteBtnText}>
                    Send Invite ({selectedForGroup.size})
                  </Text>
                </>
              )}
            </Pressable>
          </View>
        </View>
      ) : null}

      {transitFilterSummary && selectedListing ? (
        <View style={st.transitSummary}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <Feather name="cpu" size={14} color={ACCENT_TEXT} />
            <Text style={{ color: ACCENT_TEXT, fontSize: MIN_TEXT, fontWeight: '600', flex: 1 }}>
              Filtered for "{selectedListing.bedrooms}BR {selectedListing.neighborhood ?? selectedListing.city} - ${selectedListing.price?.toLocaleString()}/mo"
            </Text>
          </View>
          <Text style={{ color: theme.textMuted, fontSize: MIN_TEXT }}>Started with {transitFilterSummary.total} renters</Text>
          {transitFilterSummary.afterTransit < transitFilterSummary.total ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
              <Feather name="check" size={12} color={GREEN} />
              <Text style={{ color: theme.textMuted, fontSize: MIN_TEXT }}>
                {transitFilterSummary.afterTransit} have {(NEIGHBORHOOD_TRAINS[selectedListing.neighborhood ?? ''] ?? []).slice(0, 4).join('/')} train access
              </Text>
            </View>
          ) : null}
          {transitFilterSummary.afterBudget < transitFilterSummary.afterTransit ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
              <Feather name="check" size={12} color={GREEN} />
              <Text style={{ color: theme.textMuted, fontSize: MIN_TEXT }}>
                {transitFilterSummary.afterBudget} can afford ${Math.round(selectedListing.price / selectedListing.bedrooms).toLocaleString()}/person share
              </Text>
            </View>
          ) : null}
          <Text style={{ color: theme.text, fontSize: MIN_TEXT, fontWeight: '700', marginTop: 8 }}>
            Showing {transitFilterSummary.afterDate} pre-qualified renters
          </Text>
        </View>
      ) : null}

      {HOST_PI_RANKING_ENABLED && piQuotaLimit !== 0 && selectedListing ? (() => {
        const planRemaining = piQuotaLimit === -1 ? -1 : Math.max(0, piQuotaLimit - piQuotaUsed);
        const totalRemaining = piQuotaLimit === -1 ? -1 : planRemaining + piBonusCalls;
        const hasCallsLeft = piQuotaLimit === -1 || totalRemaining > 0;
        const subtitleText = piQuotaLimit === -1
          ? 'Unlimited calls'
          : piBonusCalls > 0
            ? `${planRemaining}/${piQuotaLimit} plan + ${piBonusCalls} purchased`
            : `${planRemaining}/${piQuotaLimit} calls remaining this month`;
        return (
          <View style={{ marginBottom: 10 }}>
            <Pressable
              onPress={triggerPiCall}
              disabled={piLoading}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: hasCallsLeft ? 'rgba(255,90,74,0.12)' : 'rgba(255,90,74,0.05)', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: hasCallsLeft ? '#FF5A4A' : 'rgba(255,90,74,0.15)' }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {piLoading ? (
                  <ActivityIndicator color={theme.pi} size="small" />
                ) : (
                  <Feather name="cpu" size={14} color={hasCallsLeft ? theme.pi : MUTED} />
                )}
                <View>
                  <Text style={{ color: hasCallsLeft ? theme.pi : MUTED, fontSize: MIN_TEXT, fontWeight: '700' }}>
                    {piLoading ? 'Pi is analyzing...' : hasCallsLeft ? 'Ask Pi for Recommendations' : 'No Pi calls left'}
                  </Text>
                  <Text style={{ color: hasCallsLeft ? theme.textSecondary : MUTED, fontSize: MIN_TEXT, marginTop: 2 }}>
                    {subtitleText}
                  </Text>
                </View>
              </View>
              {!piLoading ? (
                <View style={{ backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FF5A4A', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 }}>
                  <Text style={{ color: '#C62F28', fontSize: MIN_TEXT, fontWeight: '700' }}>{hasCallsLeft ? 'Run' : 'Buy'}</Text>
                </View>
              ) : null}
            </Pressable>
          </View>
        );
      })() : null}

      {renderAIPanel()}
    </View>
  );

  return (
    <View style={[st.container, { paddingTop: 0 }]}>
      <AppHeader
        title="Browse Renters"
        hideSeparator
        rightActions={
          selectedForGroup.size > 0 ? (
            <HeaderActionButton
              label={`Build Group (${selectedForGroup.size})`}
              icon="users"
              onPress={() => openGroupNamePrompt('build')}
            />
          ) : null
        }
      />

      {loading ? (
        <ActivityIndicator size="large" color={ACCENT_TEXT} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={loadError ? [] : shownRenters}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadData({ pull: true })} tintColor={ACCENT} colors={[ACCENT]} accessibilityLabel="Pull to refresh renters" />}
          keyExtractor={item => item.id}
          renderItem={renderRenterCard}
          ListHeaderComponent={renderHeader}
          contentContainerStyle={{ paddingBottom: 100, paddingHorizontal: 16 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={loadError ? (
            <View style={{ alignItems: 'center', paddingVertical: 60, paddingHorizontal: 24 }} testID="browse-renters-error">
              <Feather name="wifi-off" size={48} color={MUTED} />
              <Text style={{ color: theme.text, fontSize: 18, fontWeight: '700', marginTop: 16, textAlign: 'center' }} accessibilityRole="header">
                Couldn't load renters
              </Text>
              <Text style={{ color: MUTED, fontSize: MIN_TEXT, marginTop: 8, textAlign: 'center' }}>
                Check your connection, then try again or pull down to refresh.
              </Text>
              <Pressable onPress={() => loadData()} testID="browse-renters-retry" accessibilityRole="button" accessibilityLabel="Retry loading renters"
                style={{ marginTop: 20, minHeight: MIN_TAP, justifyContent: 'center', paddingHorizontal: 24, backgroundColor: ACCENT, borderRadius: 10 }}>
                <Text style={{ color: tokens.onHostAccent, fontWeight: '700', fontSize: 16 }}>Retry</Text>
              </Pressable>
            </View>
          ) :
            <View style={{ alignItems: 'center', paddingVertical: 60, paddingHorizontal: 24 }}>
              <Feather name="search" size={48} color={theme.textFaint} />
              <Text style={{ color: theme.text, fontSize: 18, fontWeight: '700', marginTop: 16, textAlign: 'center' }}>
                No renters match your filters
              </Text>
              <Text style={{ color: theme.textFaint, fontSize: 14, marginTop: 8, textAlign: 'center' }}>
                Try adjusting your search or selecting a different listing
              </Text>
              {(selectedListing || neighborhoodFilter || activeFilters.size > 0 || searchText) ? (
                <Pressable
                  onPress={() => { setSelectedListing(null); setRoomTypeFilter('entire_apartment'); setNeighborhoodFilter(''); setSearchText(''); setActiveFilters(new Set()); }}
                  style={{ marginTop: 20, paddingVertical: 10, paddingHorizontal: 20, backgroundColor: ACCENT, borderRadius: 10 }}
                >
                  <Text style={{ color: tokens.onHostAccent, fontWeight: '600', fontSize: 14 }}>Clear all filters</Text>
                </Pressable>
              ) : null}
            </View>
          }
        />
      )}

      <Modal visible={showListingPicker} transparent animationType="slide">
        <View style={st.modalOverlay}>
          <View style={st.modalContent}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <Text style={{ color: theme.text, fontSize: 18, fontWeight: '700' }}>Your Listings</Text>
              <Pressable onPress={() => setShowListingPicker(false)} style={{ padding: 4 }}>
                <Feather name="x" size={22} color={theme.textSecondary} />
              </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} style={{ paddingHorizontal: 16 }}>
              <Pressable
                style={[st.listingPickerRow, !selectedListing ? { borderColor: GREEN + '50', backgroundColor: GREEN + '08' } : null]}
                onPress={() => { setSelectedListing(null); setShowListingPicker(false); }}
              >
                <View style={[st.listingPickerThumb, { backgroundColor: theme.border, alignItems: 'center', justifyContent: 'center' }]}>
                  <Feather name="globe" size={14} color={theme.textSecondary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: tokens.onHostAccent, fontSize: 15, fontWeight: '600' }}>All Renters</Text>
                  <Text style={{ color: MUTED, fontSize: MIN_TEXT }}>No listing filter applied</Text>
                </View>
                {!selectedListing ? <Feather name="check-circle" size={18} color={GREEN} /> : null}
              </Pressable>

              {listings.map(l => {
                const isActive = selectedListing?.id === l.id;
                return (
                  <Pressable
                    key={l.id}
                    style={[st.listingPickerRow, isActive ? { borderColor: ACCENT + '50', backgroundColor: ACCENT + '08' } : null]}
                    onPress={() => {
                      setSelectedListing(l);
                      setShowListingPicker(false);
                      const isEntire = l.roomType === 'entire' || l.listing_type === 'entire_apartment';
                      setRoomTypeFilter(isEntire ? 'entire_apartment' : 'room');
                    }}
                  >
                    {l.photos?.[0] ? (
                      <Image source={{ uri: l.photos[0] }} style={st.listingPickerPhoto} />
                    ) : (
                      <View style={[st.listingPickerPhoto, { backgroundColor: theme.border, alignItems: 'center', justifyContent: 'center' }]}>
                        <Feather name="home" size={20} color={theme.textFaint} />
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: theme.text, fontSize: 15, fontWeight: '600' }} numberOfLines={1}>{l.title}</Text>
                      <Text style={{ color: ACCENT_TEXT, fontSize: 14, fontWeight: '600', marginTop: 2 }}>${l.price?.toLocaleString()}/mo</Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
                        <Text style={{ color: MUTED, fontSize: MIN_TEXT }}>{l.bedrooms}BR{l.bathrooms ? ` ${l.bathrooms}BA` : ''}</Text>
                        {l.neighborhood ? <Text style={{ color: MUTED, fontSize: MIN_TEXT }}>{l.neighborhood}</Text> : null}
                      </View>
                    </View>
                    {isActive ? <Feather name="check-circle" size={18} color={GREEN} /> : null}
                  </Pressable>
                );
              })}
              {listings.length === 0 ? (
                <View style={{ alignItems: 'center', paddingVertical: 30 }}>
                  <Feather name="home" size={32} color={theme.textFaint} />
                  <Text style={{ color: MUTED, fontSize: 14, marginTop: 8 }}>No active listings</Text>
                </View>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <InvitePreviewSheet
        visible={inviteSheetVisible}
        onClose={() => setInviteSheetVisible(false)}
        onSend={handleInviteSheetSend}
        members={inviteSheetMembers}
        groupName={inviteSheetGroupName}
        listing={selectedListing ? { id: selectedListing.id, title: selectedListing.title, price: selectedListing.price, bedrooms: selectedListing.bedrooms, neighborhood: selectedListing.neighborhood } : null}
        agentName={user?.name || 'Your Agent'}
      />

      <Modal visible={showGroupNameModal} transparent animationType="fade" onRequestClose={() => setShowGroupNameModal(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', alignItems: 'center', padding: 24 }}>
          <View style={{ backgroundColor: theme.card, borderRadius: 18, width: '100%', maxWidth: 360, padding: 24, borderWidth: 1, borderColor: theme.border }}>
            <Text style={{ color: theme.text, fontSize: 18, fontWeight: '700', marginBottom: 4 }}>
              {groupNameAction === 'build' ? 'Name Your Group' : 'Name & Send Invites'}
            </Text>
            <Text style={{ color: MUTED, fontSize: MIN_TEXT, marginBottom: 16 }}>
              {groupNameAction === 'build'
                ? 'Save this group to Assembling. You can add more members and send invites later.'
                : `Create group and send invites to ${selectedForGroup.size} renters immediately.`}
            </Text>
            <TextInput
              value={groupNameInput}
              onChangeText={setGroupNameInput}
              placeholder="Group name..."
              placeholderTextColor="#555"
              style={{ backgroundColor: theme.background, borderRadius: 10, borderWidth: 1, borderColor: theme.border, color: theme.text, fontSize: 15, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 16 }}
              autoFocus
              selectTextOnFocus
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable
                onPress={() => setShowGroupNameModal(false)}
                style={{ flex: 1, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.border, alignItems: 'center' }}
              >
                <Text style={{ color: MUTED, fontSize: 14, fontWeight: '600' }}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleGroupNameConfirm}
                disabled={!groupNameInput.trim() || sendingNow}
                style={{ flex: 1, paddingVertical: 12, borderRadius: 10, backgroundColor: groupNameAction === 'build' ? ACCENT : ACCENT, alignItems: 'center', opacity: !groupNameInput.trim() ? 0.5 : 1 }}
              >
                {sendingNow ? (
                  <ActivityIndicator color={tokens.onHostAccent} size="small" />
                ) : (
                  <Text style={{ color: tokens.onHostAccent, fontSize: 14, fontWeight: '700' }}>
                    {groupNameAction === 'build' ? 'Save Group' : 'Send Invites'}
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={showPiPurchase} transparent animationType="slide" onRequestClose={() => setShowPiPurchase(false)}>
        <Pressable style={st.modalOverlay} onPress={() => setShowPiPurchase(false)}>
          <View style={{ backgroundColor: theme.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24 }} onStartShouldSetResponder={() => true}>
            <View style={{ alignItems: 'center', marginBottom: 16 }}>
              <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(255,90,74,0.15)', alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}>
                <Feather name="cpu" size={24} color={theme.pi} />
              </View>
              <Text style={{ color: theme.text, fontSize: 20, fontWeight: '800', textAlign: 'center' }}>Buy More Pi Calls</Text>
              <Text style={{ color: MUTED, fontSize: MIN_TEXT, textAlign: 'center', marginTop: 6 }}>
                You've used all {piQuotaLimit} plan calls this month.{'\n'}Purchase extra calls to keep finding matches.
              </Text>
            </View>
            {PI_CALL_PACKAGES.map(pkg => {
              const perCall = (pkg.priceCents / pkg.calls / 100).toFixed(2);
              return (
                <Pressable
                  key={pkg.id}
                  disabled={piPurchasing !== null}
                  onPress={async () => {
                    if (!user?.id) return;
                    setPiPurchasing(pkg.id);
                    try {
                      const newTotal = await addPiBonusCalls(user.id, pkg.calls);
                      setPiBonusCalls(newTotal);
                      setShowPiPurchase(false);
                      showAlert({ title: 'Pi Calls Added', message: `${pkg.calls} Pi calls have been added to your account.` });
                    } catch {
                      showAlert({ title: 'Error', message: 'Purchase failed. Please try again.' });
                    } finally {
                      setPiPurchasing(null);
                    }
                  }}
                  style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: theme.cardElevated, borderRadius: 14, padding: 16, marginBottom: 10, borderWidth: 1, borderColor: piPurchasing === pkg.id ? 'rgba(255,90,74,0.5)' : theme.border }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.text, fontSize: 15, fontWeight: '700' }}>{pkg.label}</Text>
                    <Text style={{ color: MUTED, fontSize: MIN_TEXT, marginTop: 2 }}>${perCall}/call</Text>
                  </View>
                  {piPurchasing === pkg.id ? (
                    <ActivityIndicator size="small" color={theme.pi} />
                  ) : (
                    <View style={{ backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FF5A4A', borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 }}>
                      <Text style={{ color: '#C62F28', fontSize: 14, fontWeight: '800' }}>${(pkg.priceCents / 100).toFixed(2)}</Text>
                    </View>
                  )}
                </Pressable>
              );
            })}
            <Pressable onPress={() => setShowPiPurchase(false)} style={{ alignItems: 'center', paddingVertical: 14, marginTop: 4 }}>
              <Text style={{ color: MUTED, fontSize: 14, fontWeight: '600' }}>Not Now</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
          <QuickMatchQuestionPrompt surface="host_renters" isLiveInHost={listings.some((l: any) => (l.hostLivesIn === true || l.host_lives_in === true) && l.roomType !== 'entire' && l.listingType !== 'entire_apartment')} />
    </View>
  );
};

const createSt = (theme: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12 },
  title: { fontSize: 28, fontWeight: '800', color: theme.text },
  buildGroupGradient: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 24 },
  matrixNavBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(34,197,94,0.08)', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },

  searchRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  searchInput: { flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: theme.card, borderRadius: 14, paddingHorizontal: 14, borderWidth: 1},
  searchField: { flex: 1, color: theme.text, paddingVertical: 13, paddingHorizontal: 10, fontSize: 14 },
  filterBtn: { width: 48, height: 48, borderRadius: 14, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.card, alignItems: 'center', justifyContent: 'center' },
  filterBtnActive: { borderColor: ACCENT, backgroundColor: 'rgba(245,158,11,0.15)' },
  filterBadge: { position: 'absolute', top: -4, right: -4, width: 18, height: 18, borderRadius: 9, backgroundColor: ACCENT, alignItems: 'center', justifyContent: 'center' },

  filterPanel: { backgroundColor: theme.card, borderRadius: 16, borderWidth: 1, borderColor: theme.cardElevated, padding: 16, marginBottom: 14 },
  filterCatLabel: { fontSize: MIN_TEXT, fontWeight: '600', color: MUTED, letterSpacing: 1, marginBottom: 8 },
  filterChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.card },
  filterChipActive: { borderColor: ACCENT, backgroundColor: 'rgba(245,158,11,0.15)' },
  filterChipText: { fontSize: MIN_TEXT, color: theme.textSecondary },
  filterChipTextActive: { color: ACCENT_TEXT },

  listingSelector: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: theme.card, borderRadius: 14, borderWidth: 1, borderColor: theme.cardElevated, padding: 12, marginBottom: 14 },

  piGroupsBanner: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: 'rgba(255,90,74,0.08)', borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255,90,74,0.3)', padding: 14, marginBottom: 14 },
  piGroupsIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(255,90,74,0.2)', alignItems: 'center', justifyContent: 'center' },

  controlsRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  roomToggle: { flexDirection: 'row', backgroundColor: theme.card, borderRadius: 10, padding: 3 },
  roomToggleBtn: { paddingHorizontal: 16, paddingVertical: 7, borderRadius: 8 },
  roomToggleBtnActive: { backgroundColor: ACCENT },
  roomToggleBtnText: { fontSize: MIN_TEXT, fontWeight: '600', color: MUTED },
  roomToggleBtnTextActive: { color: tokens.onHostAccent },
  sortBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: theme.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  viewToggle: { flexDirection: 'row', backgroundColor: theme.card, borderRadius: 8, padding: 2 },
  viewToggleBtn: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6 },
  viewToggleBtnActive: { backgroundColor: theme.border },

  sortDropdown: { backgroundColor: theme.card, borderRadius: 10, borderWidth: 1, borderColor: theme.border, overflow: 'hidden', marginBottom: 12 },
  sortOption: { padding: 12, borderBottomWidth: 1, borderBottomColor: theme.cardElevated },

  groupBar: { backgroundColor: theme.card, borderRadius: 14, borderWidth: 1, borderColor: theme.cardElevated, padding: 14, marginBottom: 10 },
  groupChip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: theme.card, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 },
  sendInviteBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: ACCENT, borderRadius: 10, paddingVertical: 11 },
  sendInviteBtnSent: { backgroundColor: '#1a3a1a' },
  sendInviteBtnText: { fontWeight: '700', fontSize: MIN_TEXT, color: tokens.onHostAccent },

  card: { backgroundColor: theme.card, borderRadius: 18, borderWidth: 1, borderColor: theme.cardElevated, marginBottom: 14, overflow: 'hidden' },
  cardAvatar: { width: 64, height: 64, borderRadius: 16 },
  cardName: { fontWeight: '700', fontSize: 16, color: tokens.onHostAccent },

  quickTag: { backgroundColor: theme.card, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },

  matrixToggle: { alignItems: 'center', gap: 2, borderWidth: 1, borderColor: 'transparent', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 6 },
  matrixToggleActive: { backgroundColor: 'rgba(34,197,94,0.1)', borderColor: 'rgba(34,197,94,0.3)' },

  actionBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 10, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border },
  actionBtnText: { fontSize: MIN_TEXT, fontWeight: '600', color: theme.textSecondary },
  actionBtnAccent: { backgroundColor: ACCENT, borderColor: ACCENT },
  actionBtnAccentOutline: { backgroundColor: 'rgba(245,158,11,0.12)', borderColor: ACCENT + '40' },

  detailItem: { flexDirection: 'row', alignItems: 'center', gap: 6, width: '48%' },
  detailText: { fontSize: MIN_TEXT, color: theme.textSecondary },

  compactRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: theme.card },
  compactAvatar: { width: 40, height: 40, borderRadius: 20 },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: MUTED, alignItems: 'center', justifyContent: 'center' },
  checkboxActive: { backgroundColor: ACCENT, borderColor: ACCENT },

  transitSummary: { backgroundColor: 'rgba(245,158,11,0.06)', borderRadius: 14, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: 'rgba(245,158,11,0.15)' },
  aiPanel: { backgroundColor: 'rgba(26,26,46,1)', borderRadius: 16, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: 'rgba(255,90,74,0.2)' },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: theme.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, maxHeight: '60%' },
  listingPickerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, marginBottom: 8, backgroundColor: theme.card, borderWidth: 1},
  listingPickerThumb: { width: 36, height: 36, borderRadius: 8, overflow: 'hidden' },
  listingPickerPhoto: { width: 56, height: 56, borderRadius: 10, overflow: 'hidden' },
});
