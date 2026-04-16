import React, { useState, useCallback } from 'react';
import {
  View, Text, FlatList, StyleSheet, Pressable, Modal,
  ActivityIndicator, TextInput,
} from 'react-native';
import { Feather } from '../../components/VectorIcons';
import { AppHeader } from '../../components/AppHeader';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { StorageService } from '../../utils/storage';
import { PiAutoGroup, PiAutoMatchStatus, Property } from '../../types/models';
import {
  getAvailableGroups,
  getClaimsUsedThisMonth,
  getGroupAcceptanceProgress,
} from '../../services/piAutoMatchService';
import {
  getOutreachQuotaStatus,
  sendProactiveOutreach,
  getRecentlySentGroupIds,
  OutreachQuotaStatus,
} from '../../services/hostOutreachService';
import { supabase } from '../../lib/supabase';
import { withTimeout } from '../../utils/asyncHelpers';
import { getAutoClaimLimits, type AgentPlan } from '../../constants/planLimits';
import { resolveEffectiveAgentPlan } from '../../utils/planResolver';
import { Image } from 'expo-image';
import { BETA_MODE } from '../../constants/betaConfig';
import { useTheme } from '@/hooks/useTheme';
const ACCENT = '#FF6B6B';

const GREEN = '#2ecc71';
const PURPLE = '#a855f7';
const GOLD = '#ffd700';

type TabFilter = 'all' | 'pi' | 'renter';
type SortOption = 'score' | 'budget' | 'newest';

interface UnifiedGroup {
  id: string;
  origin: 'pi' | 'renter' | 'preformed';
  status: PiAutoMatchStatus | 'ready';
  memberCount: number;
  maxMembers: number;
  desiredBedrooms: number;
  city: string;
  neighborhoods: string[];
  budgetMin: number;
  budgetMax: number;
  moveInWindow: string | null;
  matchScore: number;
  genderComposition?: string;
  amenityPreferences?: string[];
  locationPreferences?: string[];
  piRationale?: string;
  trainLines?: string[];
  members?: any[];
  unlockStatus: 'locked' | 'unlocked';
  unlockFeeCents: number;
  isForming: boolean;
  rawPiGroup?: PiAutoGroup;
  createdAt: string;
}

export const HostGroupMatchesScreen = () => {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const { user, getHostPlan } = useAuth();
  const { confirm, alert: showAlert } = useConfirm();

  const listingId = route.params?.listingId;
  const passedListing = route.params?.listing;
  const hostPlan = getHostPlan();
  const hostType = user?.hostType || 'individual';
  const agentPlan = (hostType === 'agent' ? resolveEffectiveAgentPlan(user) : undefined) as AgentPlan | undefined;
  const isFreePlan = hostType === 'agent'
    ? (!agentPlan || agentPlan === 'pay_per_use' || agentPlan === 'free')
    : (hostPlan === 'free' || hostPlan === 'none');

  const [allGroups, setAllGroups] = useState<UnifiedGroup[]>([]);
  const [filteredGroups, setFilteredGroups] = useState<UnifiedGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [unlockingId, setUnlockingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('score');

  const [unlocksUsed, setUnlocksUsed] = useState(0);
  const [freeUnlocksTotal, setFreeUnlocksTotal] = useState(0);
  const [freeRemaining, setFreeRemaining] = useState(0);

  const [acceptanceProgress, setAcceptanceProgress] = useState<Record<string, { total: number; accepted: number; pending: number }>>({});
  const [agentListings, setAgentListings] = useState<Property[]>([]);
  const [groupListingMatches, setGroupListingMatches] = useState<Record<string, Property[]>>({});

  const [showFilterModal, setShowFilterModal] = useState(false);
  const [cityFilter, setCityFilter] = useState('');
  const [neighborhoodFilter, setNeighborhoodFilter] = useState('');
  const [sizeFilter, setSizeFilter] = useState<number | null>(null);
  const [budgetMinFilter, setBudgetMinFilter] = useState('');
  const [budgetMaxFilter, setBudgetMaxFilter] = useState('');

  const [composeTarget, setComposeTarget] = useState<UnifiedGroup | null>(null);
  const [outreachMessage, setOutreachMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sentGroupIds, setSentGroupIds] = useState<Set<string>>(new Set());
  const [outreachQuota, setOutreachQuota] = useState<OutreachQuotaStatus | null>(null);
  const MIN_MSG_LENGTH = 50;

  const isTabRoot = route.name === 'GroupMatchesRoot';
  const [tempCity, setTempCity] = useState('');
  const [tempNeighborhood, setTempNeighborhood] = useState('');
  const [tempSize, setTempSize] = useState<number | null>(null);
  const [tempBudgetMin, setTempBudgetMin] = useState('');
  const [tempBudgetMax, setTempBudgetMax] = useState('');

  const getUnlockFee = (): number => {
    if (BETA_MODE) return 0;
    const limits = getAutoClaimLimits(agentPlan || hostPlan, hostType);
    return limits.extraPriceCents;
  };

  const loadData = useCallback(async () => {
    if (!user) return;
    try {
      const unified: UnifiedGroup[] = [];

      const [piGroups, usage, preformedResult] = await Promise.all([
        withTimeout(
          getAvailableGroups({ city: cityFilter || undefined, includeForming: true }),
          5000, 'getAvailableGroups'
        ).catch(() => [] as PiAutoGroup[]),
        withTimeout(
          getClaimsUsedThisMonth(user.id),
          5000, 'getClaimsUsedThisMonth'
        ).catch(() => ({ total: 0, free: 0 })),
        withTimeout(
          supabase
            .from('preformed_groups')
            .select('*')
            .in('status', ['ready', 'searching'])
            .then(r => r.data || []),
          5000, 'preformed_groups'
        ).catch(() => []),
      ]);

      for (const pg of piGroups) {
        unified.push({
          id: pg.id,
          origin: 'pi',
          status: pg.status,
          memberCount: pg.member_count,
          maxMembers: pg.max_members,
          desiredBedrooms: pg.desired_bedrooms || 0,
          city: pg.city || '',
          neighborhoods: pg.neighborhoods || [],
          budgetMin: pg.budget_min || 0,
          budgetMax: pg.budget_max || 0,
          moveInWindow: pg.move_in_window_start
            ? new Date(pg.move_in_window_start).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
            : null,
          matchScore: pg.match_score || 0,
          genderComposition: pg.gender_composition,
          amenityPreferences: pg.amenity_preferences,
          locationPreferences: pg.location_preferences,
          piRationale: pg.pi_rationale,
          unlockStatus: 'locked',
          unlockFeeCents: getUnlockFee(),
          isForming: pg.status === 'forming',
          rawPiGroup: pg,
          createdAt: pg.created_at,
        });
      }

      if (piGroups.length === 0 && BETA_MODE) {
        const piMocks: Partial<UnifiedGroup>[] = [
          {
            id: 'pi-mock-1',
            memberCount: 3, maxMembers: 3, desiredBedrooms: 3,
            city: 'New York', neighborhoods: ['East Village', 'Lower East Side', 'Alphabet City'],
            budgetMin: 1200, budgetMax: 1800,
            moveInWindow: 'Jun 1',
            matchScore: 92,
            genderComposition: 'Mixed (2M/1F)',
            amenityPreferences: ['Dishwasher', 'Laundry', 'Elevator', 'Gym'],
            piRationale: 'All three share similar schedules, lifestyle preferences, and budget range. Strong compatibility on cleanliness and noise tolerance.',
            status: 'matched',
            isForming: false,
          },
          {
            id: 'pi-mock-2',
            memberCount: 2, maxMembers: 2, desiredBedrooms: 2,
            city: 'New York', neighborhoods: ['Williamsburg', 'Greenpoint', 'Bushwick'],
            budgetMin: 1400, budgetMax: 2000,
            moveInWindow: 'May 15',
            matchScore: 87,
            genderComposition: 'All Female',
            amenityPreferences: ['Pets', 'Balcony', 'Natural Light'],
            piRationale: 'Both are creative professionals with pet-friendly needs and overlapping neighborhood preferences. High lifestyle alignment score.',
            status: 'matched',
            isForming: false,
          },
          {
            id: 'pi-mock-3',
            memberCount: 4, maxMembers: 4, desiredBedrooms: 4,
            city: 'New York', neighborhoods: ['Astoria', 'Long Island City', 'Sunnyside'],
            budgetMin: 900, budgetMax: 1400,
            moveInWindow: 'Jul 1',
            matchScore: 78,
            genderComposition: 'All Male',
            amenityPreferences: ['Parking', 'Storage', 'AC', 'Rooftop'],
            piRationale: 'Budget-conscious group with similar work schedules. All prefer Queens for commute to Midtown. Compatible on guest and noise policies.',
            status: 'forming',
            isForming: true,
          },
          {
            id: 'pi-mock-4',
            memberCount: 2, maxMembers: 3, desiredBedrooms: 3,
            city: 'Jersey City', neighborhoods: ['Jersey City', 'Hoboken'],
            budgetMin: 1100, budgetMax: 1600,
            moveInWindow: 'Jun 15',
            matchScore: 84,
            genderComposition: 'Mixed (1M/1F)',
            amenityPreferences: ['Gym', 'Doorman', 'Laundry'],
            piRationale: 'Strong match on cleanliness standards and work-from-home schedules. Both prioritize quiet living and proximity to PATH train.',
            status: 'forming',
            isForming: true,
          },
          {
            id: 'pi-mock-5',
            memberCount: 3, maxMembers: 3, desiredBedrooms: 3,
            city: 'New York', neighborhoods: ['Upper West Side', 'Harlem', 'Morningside Heights'],
            budgetMin: 1000, budgetMax: 1500,
            moveInWindow: 'Aug 1',
            matchScore: 81,
            genderComposition: 'All Female',
            amenityPreferences: ['Laundry', 'Elevator', 'Natural Light', 'Storage'],
            piRationale: 'Graduate students with aligned academic schedules. All three value quiet study hours and shared cooking. High compatibility on guest policies.',
            status: 'matched',
            isForming: false,
          },
        ];

        for (const mock of piMocks) {
          unified.push({
            ...mock,
            origin: 'pi',
            unlockStatus: 'locked',
            unlockFeeCents: getUnlockFee(),
            trainLines: mock.id === 'pi-mock-1' ? ['F', 'L'] : mock.id === 'pi-mock-2' ? ['L', 'G'] : mock.id === 'pi-mock-3' ? ['N', 'W', 'R'] : mock.id === 'pi-mock-5' ? ['1', '2', '3'] : undefined,
            createdAt: new Date(Date.now() - Math.random() * 7 * 86400000).toISOString(),
          } as UnifiedGroup);
        }
      }

      for (const pf of preformedResult) {
        unified.push({
          id: pf.id,
          origin: 'preformed',
          status: 'ready',
          memberCount: (pf.group_size as number) || 2,
          maxMembers: (pf.group_size as number) || 2,
          desiredBedrooms: (pf.desired_bedroom_count as number) || 0,
          city: (pf.city as string) || '',
          neighborhoods: (pf.preferred_neighborhoods as string[]) || [],
          budgetMin: (pf.combined_budget_min as number) || 0,
          budgetMax: (pf.combined_budget_max as number) || 0,
          moveInWindow: null,
          matchScore: 0,
          unlockStatus: 'locked',
          unlockFeeCents: getUnlockFee(),
          isForming: false,
          createdAt: pf.created_at as string,
        });
      }

      if (preformedResult.length === 0 && BETA_MODE) {
        const preformedMocks = [
          {
            id: 'pf-mock-1', memberCount: 2, maxMembers: 2, desiredBedrooms: 2,
            city: 'New York', neighborhoods: ['Hell\'s Kitchen', 'Chelsea', 'Midtown West'],
            budgetMin: 1600, budgetMax: 2200,
            matchScore: 74,
          },
          {
            id: 'pf-mock-2', memberCount: 3, maxMembers: 3, desiredBedrooms: 3,
            city: 'New York', neighborhoods: ['Prospect Heights', 'Park Slope', 'Crown Heights'],
            budgetMin: 1100, budgetMax: 1500,
            matchScore: 68,
          },
        ];
        for (const pf of preformedMocks) {
          unified.push({
            ...pf,
            origin: 'preformed',
            status: 'ready',
            moveInWindow: null,
            unlockStatus: 'locked',
            unlockFeeCents: getUnlockFee(),
            isForming: false,
            createdAt: new Date(Date.now() - Math.random() * 5 * 86400000).toISOString(),
          } as UnifiedGroup);
        }
      }

      const renterGroups = await StorageService.getGroups();
      const allProfiles = await StorageService.getRoommateProfiles()
        .then(p => p.length > 0 ? p : StorageService.getUsers());
      const listings = await StorageService.getProperties();
      const targetListing = listingId ? listings.find((l: any) => l.id === listingId) : null;

      for (const group of renterGroups) {
        const rawMembers = group.members || [];
        const memberIds: string[] = rawMembers.map((m: any) =>
          typeof m === 'string' ? m : m.id || m.user_id
        ).filter(Boolean);
        if (memberIds.length < 2) continue;

        const memberProfiles = memberIds
          .map(id => allProfiles.find((p: any) => p.id === id))
          .filter(Boolean);

        const budgets = memberProfiles.map((p: any) => p.budget || p.budgetMax || p.apartmentPrefs?.budgetPerPersonMax || 1200);
        const budgetMin = budgets.reduce((a: number, b: number) => a + b, 0);
        const budgetMax = Math.round(budgetMin * 1.2);
        const trains = [...new Set(memberProfiles.flatMap((p: any) =>
          p.apartmentPrefs?.preferredTrains || []
        ))];

        unified.push({
          id: `renter-${group.id}`,
          origin: 'renter',
          status: 'ready',
          memberCount: memberIds.length,
          maxMembers: memberIds.length,
          desiredBedrooms: targetListing?.bedrooms || memberIds.length,
          city: '',
          neighborhoods: [],
          budgetMin,
          budgetMax,
          moveInWindow: 'Next 1-2 months',
          matchScore: 65 + Math.floor(Math.random() * 30),
          trainLines: trains.length > 0 ? trains.slice(0, 4) : undefined,
          members: memberProfiles,
          unlockStatus: 'locked',
          unlockFeeCents: getUnlockFee(),
          isForming: false,
          createdAt: new Date().toISOString(),
        });
      }

      if (unified.filter(g => g.origin === 'renter').length === 0 && BETA_MODE && allProfiles.length >= 2) {
        const groupNames = ['Downtown Professionals', 'Brooklyn Creatives', 'Midtown Duo', 'Village Seekers', 'UWS Roommates'];
        const trainSets = [['A', 'C', 'E'], ['L', 'G'], ['1', '2', '3'], ['N', 'Q', 'R'], ['B', 'D', 'F']];
        const shuffled = [...allProfiles].sort(() => Math.random() - 0.5);

        for (let i = 0; i < Math.min(4, Math.floor(shuffled.length / 2)); i++) {
          const memberCount = 2 + Math.floor(Math.random() * 2);
          const members = shuffled.slice(i * memberCount, i * memberCount + memberCount);
          if (members.length < 2) break;

          const perPerson = members.map((m: any) => m.budget || m.budgetMax || 1200);
          const budgetMin = perPerson.reduce((a: number, b: number) => a + b, 0);

          unified.push({
            id: `beta-renter-${i}`,
            origin: 'renter',
            status: 'ready',
            memberCount: members.length,
            maxMembers: members.length,
            desiredBedrooms: targetListing?.bedrooms || members.length,
            city: 'New York',
            neighborhoods: [],
            budgetMin,
            budgetMax: Math.round(budgetMin * 1.2),
            moveInWindow: ['Next 1-2 months', 'Flexible', 'Next 2-4 weeks'][i % 3],
            matchScore: 70 + Math.floor(Math.random() * 25),
            trainLines: trainSets[i % trainSets.length],
            members,
            unlockStatus: 'locked',
            unlockFeeCents: getUnlockFee(),
            isForming: false,
            createdAt: new Date().toISOString(),
          });
        }
      }

      const limits = getAutoClaimLimits(agentPlan || hostPlan, hostType);
      setFreeUnlocksTotal(limits.freePerMonth);
      setUnlocksUsed(usage.total);
      setFreeRemaining(
        limits.freePerMonth === -1 ? -1 : Math.max(0, limits.freePerMonth - usage.free)
      );

      let myListings: Property[] = [];
      try {
        const { data: supaListings } = await withTimeout(
          supabase
            .from('listings')
            .select('*')
            .eq('host_id', user.id)
            .eq('is_active', true)
            .eq('is_rented', false),
          5000, 'host listings'
        );
        if (supaListings && supaListings.length > 0) {
          myListings = supaListings.map((l: any) => ({
            id: l.id, title: l.title, price: l.rent || l.price || 0,
            bedrooms: l.bedrooms, bathrooms: l.bathrooms, city: l.city,
            neighborhood: l.neighborhood, address: l.address,
            photos: l.photos || [], amenities: l.amenities || [],
            available: l.is_active, hostId: l.host_id,
          } as Property));
        } else {
          myListings = listings.filter((p: any) => p.hostId === user.id && p.available !== false);
        }
      } catch {
        myListings = listings.filter((p: any) => p.hostId === user.id && p.available !== false);
      }
      setAgentListings(myListings);

      const matchMap: Record<string, Property[]> = {};
      for (const group of unified) {
        if (group.origin === 'renter') continue;
        const matched = myListings.filter(listing => {
          const targetSize = group.desiredBedrooms || group.maxMembers;
          const bedroomMatch = listing.bedrooms === targetSize;
          const listingPrice = listing.price || 0;
          const perPersonCost = listing.bedrooms > 0 ? Math.ceil(listingPrice / listing.bedrooms) : listingPrice;
          const budgetMatch = !group.budgetMax || !group.budgetMin || (
            perPersonCost <= group.budgetMax * 1.1 && perPersonCost >= group.budgetMin * 0.7
          );
          return bedroomMatch && budgetMatch;
        });
        if (matched.length > 0) matchMap[group.id] = matched;
      }
      setGroupListingMatches(matchMap);

      const seen = new Set<string>();
      const deduped = unified.filter(g => {
        if (seen.has(g.id)) return false;
        seen.add(g.id);
        return true;
      });

      setAllGroups(deduped);
      applyFiltersAndSort(deduped, activeTab, sizeFilter, sortBy, neighborhoodFilter, budgetMinFilter, budgetMaxFilter);

      const formingGroups = piGroups.filter(g => g.status === 'forming');
      if (formingGroups.length > 0) {
        const progressEntries = await Promise.all(
          formingGroups.map(async (g) => {
            const progress = await getGroupAcceptanceProgress(g.id);
            return [g.id, progress] as const;
          })
        );
        const progressMap: Record<string, { total: number; accepted: number; pending: number }> = {};
        for (const [id, p] of progressEntries) progressMap[id] = p;
        setAcceptanceProgress(progressMap);
      }
      if (user) {
        try {
          const [quotaResult, recentIds] = await Promise.all([
            Promise.race([getOutreachQuotaStatus(user.id, hostPlan), new Promise<null>(r => setTimeout(() => r(null), 5000))]),
            Promise.race([getRecentlySentGroupIds(user.id), new Promise<string[]>(r => setTimeout(() => r([]), 5000))]),
          ]);
          if (quotaResult) setOutreachQuota(quotaResult as OutreachQuotaStatus);
          if (recentIds && (recentIds as string[]).length > 0) setSentGroupIds(new Set(recentIds as string[]));
        } catch {}
      }
    } catch (err) {
      console.warn('[GroupMatches] Error loading:', err);
      setAllGroups([]);
      setFilteredGroups([]);
    }
    setLoading(false);
    setRefreshing(false);
  }, [user, cityFilter, sizeFilter, sortBy, agentPlan, hostPlan, hostType, neighborhoodFilter, budgetMinFilter, budgetMaxFilter, listingId, activeTab]);

  const openCompose = (group: UnifiedGroup) => {
    if (sentGroupIds.has(group.id)) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setComposeTarget(group);
    setOutreachMessage('');
  };

  const handleSendOutreach = async () => {
    if (!composeTarget || !user) return;
    if (outreachMessage.trim().length < MIN_MSG_LENGTH) {
      await showAlert({ title: 'Too Short', message: `Your message must be at least ${MIN_MSG_LENGTH} characters.`, variant: 'warning' });
      return;
    }
    setSending(true);
    try {
      await sendProactiveOutreach(user.id, composeTarget.id, outreachMessage.trim(), hostPlan);
      setSentGroupIds(prev => new Set([...prev, composeTarget.id]));
      setComposeTarget(null);
      setOutreachMessage('');
      try {
        const newQuota = await getOutreachQuotaStatus(user.id, hostPlan);
        setOutreachQuota(newQuota);
      } catch {}
      await showAlert({ title: 'Message Sent', message: 'Your message was delivered to the group.', variant: 'success' });
    } catch (e: any) {
      const errMsg = e.message || '';
      if (errMsg === 'DAILY_LIMIT_REACHED') {
        setComposeTarget(null);
        await showAlert({ title: 'Daily Limit Reached', message: 'You\'ve used all your outreach messages for today.', variant: 'warning' });
      } else if (errMsg === 'HOURLY_LIMIT_REACHED') {
        await showAlert({ title: 'Slow Down', message: 'You can only send a few messages per hour. Try again shortly.', variant: 'warning' });
      } else if (errMsg === 'GROUP_COOLDOWN') {
        await showAlert({ title: 'Already Contacted', message: 'You messaged this group recently. Wait 30 days before reaching out again.', variant: 'warning' });
      } else if (errMsg === 'SUSPENDED') {
        await showAlert({ title: 'Outreach Suspended', message: 'Your outreach privileges have been suspended. Contact support to appeal.', variant: 'danger' });
      } else {
        await showAlert({ title: 'Error', message: 'Could not send message. Please try again.', variant: 'warning' });
      }
    } finally {
      setSending(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      loadData();
    }, [loadData])
  );

  const applyFiltersAndSort = (
    data: UnifiedGroup[],
    tab: TabFilter,
    size: number | null,
    sort: SortOption,
    neighborhood: string,
    budMin: string,
    budMax: string,
  ) => {
    let result = [...data];

    if (tab === 'pi') result = result.filter(g => g.origin === 'pi');
    else if (tab === 'renter') result = result.filter(g => g.origin === 'renter' || g.origin === 'preformed');

    if (cityFilter) {
      const cf = cityFilter.toLowerCase();
      result = result.filter(g => g.city?.toLowerCase().includes(cf));
    }
    if (size) result = result.filter(g => g.maxMembers === size);
    if (neighborhood) {
      const nfLower = neighborhood.toLowerCase();
      result = result.filter(g =>
        g.neighborhoods?.some(n => n.toLowerCase().includes(nfLower)) ||
        g.city?.toLowerCase().includes(nfLower)
      );
    }
    const parsedMin = budMin ? parseInt(budMin, 10) : 0;
    const parsedMax = budMax ? parseInt(budMax, 10) : 0;
    if (parsedMin > 0) result = result.filter(g => (g.budgetMax || 0) >= parsedMin);
    if (parsedMax > 0) result = result.filter(g => (g.budgetMin || 0) <= parsedMax);

    if (passedListing?.bedrooms) {
      result = result.filter(g => {
        const target = g.desiredBedrooms || g.maxMembers;
        return target === passedListing.bedrooms;
      });
    }

    switch (sort) {
      case 'score': result.sort((a, b) => b.matchScore - a.matchScore); break;
      case 'budget': result.sort((a, b) => (a.budgetMin || 0) - (b.budgetMin || 0)); break;
      case 'newest': result.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()); break;
    }
    setFilteredGroups(result);
  };

  const handleTabChange = (tab: TabFilter) => {
    setActiveTab(tab);
    applyFiltersAndSort(allGroups, tab, sizeFilter, sortBy, neighborhoodFilter, budgetMinFilter, budgetMaxFilter);
  };

  const handleUnlock = async (group: UnifiedGroup) => {
    if (!user) return;

    const isFreeUnlock = group.unlockFeeCents === 0 || freeRemaining > 0 || freeRemaining === -1;
    const feeLabel = isFreeUnlock
      ? 'free (included in your plan)'
      : `$${(group.unlockFeeCents / 100).toFixed(0)}`;
    const remainingNote = isFreeUnlock && freeRemaining > 0
      ? ` You have ${freeRemaining - 1} free unlock${freeRemaining - 1 !== 1 ? 's' : ''} remaining after this.`
      : '';

    const proceed = await confirm({
      title: 'Unlock Group',
      message: `Unlock this group of ${group.memberCount} renters for ${feeLabel}? You'll see their full profiles and can message them directly.${remainingNote}`,
    });
    if (!proceed) return;

    setUnlockingId(group.id);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await new Promise(r => setTimeout(r, 1000));

    setAllGroups(prev => prev.map(g =>
      g.id === group.id ? { ...g, unlockStatus: 'unlocked' as const } : g
    ));
    setFilteredGroups(prev => prev.map(g =>
      g.id === group.id ? { ...g, unlockStatus: 'unlocked' as const } : g
    ));
    setUnlocksUsed(prev => prev + 1);
    if (freeRemaining > 0) setFreeRemaining(prev => prev - 1);
    setUnlockingId(null);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

    if (group.origin === 'pi' && group.rawPiGroup) {
      navigation.navigate('PiClaimedGroupDetail', { groupId: group.id });
    }
  };

  const hasActiveFilters = cityFilter || neighborhoodFilter || sizeFilter || budgetMinFilter || budgetMaxFilter;

  const getScoreColor = (score: number) => {
    if (score >= 80) return GREEN;
    if (score >= 60) return GOLD;
    return ACCENT;
  };

  const formatBudget = (min: number, max: number) => {
    if (!min && !max) return '';
    const fmt = (v: number) => v >= 1000 ? `$${(v / 1000).toFixed(1)}k` : `$${v}`;
    return `${fmt(min)} - ${fmt(max)}`;
  };

  const AMENITY_ICONS: Record<string, string> = {
    laundry: 'wind', dishwasher: 'circle', parking: 'grid',
    gym: 'zap', pool: 'droplet', doorman: 'shield',
    elevator: 'arrow-up', ac: 'wind', pets: 'heart',
    wifi: 'globe', storage: 'archive', balcony: 'maximize',
    rooftop: 'layers',
  };

  const FORMING_COLOR = '#f59e0b';

  const renderGroupCard = ({ item }: { item: UnifiedGroup }) => {
    const score = item.matchScore;
    const scoreColor = getScoreColor(score);
    const isUnlocking = unlockingId === item.id;
    const isUnlocked = item.unlockStatus === 'unlocked';
    const progress = acceptanceProgress[item.id];

    const originBadge = item.origin === 'pi'
      ? { label: 'Pi Match', color: PURPLE, icon: 'cpu' as const }
      : item.origin === 'preformed'
        ? { label: 'Pre-formed', color: GREEN, icon: 'check-circle' as const }
        : { label: 'Renter Group', color: '#3b82f6', icon: 'users' as const };

    return (
      <View style={[styles.card, item.isForming ? { borderColor: FORMING_COLOR + '30', borderWidth: 1 } : null]}>
        <View style={styles.cardHeader}>
          <View style={styles.cardHeaderLeft}>
            <View style={[styles.badge, { backgroundColor: originBadge.color + '20' }]}>
              <Feather name={originBadge.icon} size={12} color={originBadge.color} />
              <Text style={[styles.badgeText, { color: originBadge.color }]}>{originBadge.label}</Text>
            </View>
            <View style={[styles.badge, { backgroundColor: PURPLE + '20' }]}>
              <Feather name="users" size={12} color={PURPLE} />
              <Text style={[styles.badgeText, { color: PURPLE }]}>
                {item.isForming && item.memberCount < item.maxMembers
                  ? `${item.memberCount}/${item.maxMembers}`
                  : `${item.maxMembers}`} {item.maxMembers === 1 ? 'person' : 'people'}
              </Text>
            </View>
            {item.desiredBedrooms > 0 ? (
              <View style={[styles.badge, { backgroundColor: '#3b82f6' + '20' }]}>
                <Feather name="home" size={11} color="#3b82f6" />
                <Text style={[styles.badgeText, { color: '#3b82f6' }]}>
                  {item.desiredBedrooms === -1 ? 'Studio' : `${item.desiredBedrooms}BR`}
                </Text>
              </View>
            ) : null}
            {item.isForming ? (
              <View style={[styles.badge, { backgroundColor: FORMING_COLOR + '20' }]}>
                <Feather name="clock" size={11} color={FORMING_COLOR} />
                <Text style={[styles.badgeText, { color: FORMING_COLOR }]}>Forming</Text>
              </View>
            ) : null}
          </View>
          {score > 0 ? (
            <View style={[styles.scoreRing, { borderColor: scoreColor }]}>
              <Text style={[styles.scoreText, { color: scoreColor }]}>{score}</Text>
            </View>
          ) : null}
        </View>

        {item.city || (item.neighborhoods && item.neighborhoods.length > 0) ? (
          <View style={styles.infoRow}>
            <Feather name="map-pin" size={12} color="rgba(255,255,255,0.5)" />
            <Text style={styles.infoText} numberOfLines={1}>
              {item.neighborhoods && item.neighborhoods.length > 0
                ? item.neighborhoods.slice(0, 3).join(', ')
                : item.city}
            </Text>
          </View>
        ) : null}

        {item.budgetMin > 0 && item.budgetMax > 0 ? (
          <View style={styles.infoRow}>
            <Feather name="dollar-sign" size={12} color="rgba(255,255,255,0.5)" />
            <Text style={styles.infoText}>{formatBudget(item.budgetMin, item.budgetMax)}/mo</Text>
          </View>
        ) : null}

        {item.moveInWindow ? (
          <View style={styles.infoRow}>
            <Feather name="calendar" size={12} color="rgba(255,255,255,0.5)" />
            <Text style={styles.infoText}>Move-in: {item.moveInWindow}</Text>
          </View>
        ) : null}

        {item.trainLines && item.trainLines.length > 0 ? (
          <View style={styles.infoRow}>
            <Feather name="navigation" size={12} color="rgba(255,255,255,0.5)" />
            <Text style={styles.infoText}>Trains: {item.trainLines.join(', ')}</Text>
          </View>
        ) : null}

        {item.genderComposition ? (
          <View style={styles.infoRow}>
            <Feather name="user" size={12} color="rgba(255,255,255,0.5)" />
            <Text style={styles.infoText}>{item.genderComposition}</Text>
          </View>
        ) : null}

        {item.amenityPreferences && item.amenityPreferences.length > 0 ? (
          <View style={styles.amenityRow}>
            {item.amenityPreferences.slice(0, 6).map(amenity => {
              const iconName = AMENITY_ICONS[amenity.toLowerCase()] || 'check';
              return (
                <View key={amenity} style={styles.amenityChip}>
                  <Feather name={iconName as string} size={10} color="rgba(255,255,255,0.5)" />
                  <Text style={styles.amenityChipText}>{amenity}</Text>
                </View>
              );
            })}
          </View>
        ) : null}

        {groupListingMatches[item.id] && groupListingMatches[item.id].length > 0 ? (
          <View style={styles.listingMatchBox}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
              <Feather name="home" size={12} color={ACCENT} />
              <Text style={{ color: ACCENT, fontSize: 12, fontWeight: '600' }}>
                Matches {groupListingMatches[item.id].length} of your listing{groupListingMatches[item.id].length > 1 ? 's' : ''}
              </Text>
            </View>
            {groupListingMatches[item.id].slice(0, 2).map(listing => (
              <View key={listing.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                {listing.photos && listing.photos.length > 0 ? (
                  <Image source={{ uri: listing.photos[0] }} style={{ width: 32, height: 32, borderRadius: 6 }} />
                ) : (
                  <View style={{ width: 32, height: 32, borderRadius: 6, backgroundColor: theme.border, alignItems: 'center', justifyContent: 'center' }}>
                    <Feather name="home" size={14} color="#555" />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text, fontSize: 12, fontWeight: '500' }} numberOfLines={1}>{listing.title}</Text>
                  <Text style={{ color: '#888', fontSize: 11 }}>{listing.bedrooms}BR · ${listing.price ? listing.price.toLocaleString() : '?'}/mo</Text>
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {item.piRationale ? (
          <Text style={styles.rationale} numberOfLines={2}>{item.piRationale}</Text>
        ) : null}

        {item.isForming && progress ? (
          <View style={styles.progressSection}>
            <View style={styles.progressHeader}>
              <Feather name="loader" size={12} color={FORMING_COLOR} />
              <Text style={styles.progressLabel}>
                {progress.accepted}/{progress.total} members accepted
              </Text>
            </View>
            <View style={styles.progressBar}>
              <View style={[styles.progressFill, {
                width: `${progress.total > 0 ? (progress.accepted / progress.total) * 100 : 0}%`,
                backgroundColor: FORMING_COLOR,
              }]} />
            </View>
          </View>
        ) : null}

        {isUnlocked ? (
          <View style={{ marginTop: 8 }}>
            {(item.members || []).map((member: any, idx: number) => (
              <View key={idx} style={styles.memberRow}>
                <LinearGradient colors={['#667eea', '#764ba2']} style={styles.memberAvatar}>
                  <Text style={styles.memberInitial}>{(member.name || 'R').charAt(0).toUpperCase()}</Text>
                </LinearGradient>
                <View style={{ flex: 1 }}>
                  <Text style={styles.memberName}>{member.name || 'Renter'}</Text>
                  <Text style={styles.memberOccupation}>{member.occupation || member.bio || ''}</Text>
                </View>
              </View>
            ))}
            <View style={styles.unlockedActions}>
              <Pressable
                style={[styles.messageGroupBtn, sentGroupIds.has(item.id) ? { backgroundColor: '#1a3a1a' } : null]}
                onPress={() => sentGroupIds.has(item.id) ? null : openCompose(item)}
                disabled={sentGroupIds.has(item.id) || outreachQuota?.suspended === true}
              >
                <Feather name={sentGroupIds.has(item.id) ? "check-circle" : "message-circle"} size={16} color={sentGroupIds.has(item.id) ? "#22c55e" : "#fff"} />
                <Text style={[styles.messageGroupText, sentGroupIds.has(item.id) ? { color: '#22c55e' } : null]}>
                  {sentGroupIds.has(item.id) ? 'Sent' : 'Message Group'}
                </Text>
              </Pressable>
              <Pressable style={styles.inviteBtn} onPress={() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)}>
                <Feather name="send" size={16} color={ACCENT} />
                <Text style={styles.inviteText}>Invite to Apply</Text>
              </Pressable>
            </View>
          </View>
        ) : item.isForming ? (
          <View style={styles.formingFooter}>
            <Feather name="eye" size={14} color={FORMING_COLOR} />
            <Text style={[styles.formingFooterText, { color: FORMING_COLOR }]}>
              Group is still forming — unlockable once all members accept
            </Text>
          </View>
        ) : (
          <View>
            {!isUnlocked && item.members ? (
              <View style={styles.blurredProfiles}>
                {Array.from({ length: Math.min(item.memberCount, 3) }).map((_, i) => (
                  <View key={i} style={styles.blurredAvatar}>
                    <Feather name="user" size={18} color="#555" />
                  </View>
                ))}
                <Text style={styles.blurredLabel}>Profiles hidden until unlocked</Text>
              </View>
            ) : null}
            <Pressable
              style={[styles.unlockBtn, isUnlocking ? { opacity: 0.5 } : null]}
              onPress={() => handleUnlock(item)}
              disabled={isUnlocking}
            >
              {isUnlocking ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <>
                  <Feather name="unlock" size={16} color="#fff" />
                  <Text style={styles.unlockBtnText}>
                    {item.unlockFeeCents === 0 || freeRemaining > 0 || freeRemaining === -1
                      ? 'Unlock Group — Free'
                      : `Unlock Group — $${(item.unlockFeeCents / 100).toFixed(0)}`}
                  </Text>
                </>
              )}
            </Pressable>
          </View>
        )}
      </View>
    );
  };

  const renderListHeader = () => (
    <View>
      {freeUnlocksTotal !== 0 ? (
        <View style={styles.allowanceBanner}>
          <Feather name="info" size={14} color={PURPLE} />
          <Text style={styles.allowanceText}>
            {freeRemaining === -1
              ? 'Unlimited unlocks on your plan'
              : freeRemaining > 0
                ? `${unlocksUsed} of ${freeUnlocksTotal} unlocks used this month`
                : `All ${freeUnlocksTotal} free unlocks used. Additional unlocks are paid.`}
          </Text>
        </View>
      ) : null}

      {passedListing ? (
        <View style={styles.listingFilterBanner}>
          <Feather name="home" size={14} color={ACCENT} />
          <Text style={{ color: '#ccc', fontSize: 12, flex: 1 }}>
            Showing groups of <Text style={{ color: theme.text, fontWeight: '700' }}>{passedListing.bedrooms}</Text> for{' '}
            <Text style={{ color: theme.text, fontWeight: '600' }}>{passedListing.title}</Text>
          </Text>
          <Pressable onPress={() => navigation.setParams({ listing: undefined })}>
            <Feather name="x" size={14} color="#666" />
          </Pressable>
        </View>
      ) : null}

      <View style={styles.tabRow}>
        {([
          { key: 'all' as TabFilter, label: 'All Groups' },
          { key: 'pi' as TabFilter, label: 'Pi Assembled' },
          { key: 'renter' as TabFilter, label: 'Renter Groups' },
        ]).map(tab => (
          <Pressable
            key={tab.key}
            style={[styles.tabChip, activeTab === tab.key ? styles.tabChipActive : null]}
            onPress={() => handleTabChange(tab.key)}
          >
            <Text style={[styles.tabChipText, activeTab === tab.key ? styles.tabChipTextActive : null]}>
              {tab.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.sortRow}>
        {(['score', 'budget', 'newest'] as SortOption[]).map(opt => (
          <Pressable
            key={opt}
            style={[styles.sortChip, sortBy === opt ? styles.sortChipActive : null]}
            onPress={() => {
              setSortBy(opt);
              applyFiltersAndSort(allGroups, activeTab, sizeFilter, opt, neighborhoodFilter, budgetMinFilter, budgetMaxFilter);
            }}
          >
            <Text style={[styles.sortChipText, sortBy === opt ? styles.sortChipTextActive : null]}>
              {opt === 'score' ? 'Best Match' : opt === 'budget' ? 'Budget' : 'Newest'}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );

  const renderEmpty = () => (
    <View style={styles.emptyContainer}>
      <View style={[styles.emptyIconWrap, { backgroundColor: PURPLE + '15' }]}>
        <Feather name="users" size={36} color={PURPLE} />
      </View>
      <Text style={styles.emptyTitle}>No groups found</Text>
      <Text style={styles.emptySubtitle}>
        {hasActiveFilters || activeTab !== 'all'
          ? 'No groups match your current filters. Try adjusting them.'
          : 'No renter groups available yet. Check back soon!'}
      </Text>
    </View>
  );

  const applyFilterModal = () => {
    setCityFilter(tempCity);
    setNeighborhoodFilter(tempNeighborhood);
    setSizeFilter(tempSize);
    setBudgetMinFilter(tempBudgetMin);
    setBudgetMaxFilter(tempBudgetMax);
    setShowFilterModal(false);
    applyFiltersAndSort(allGroups, activeTab, tempSize, sortBy, tempNeighborhood, tempBudgetMin, tempBudgetMax);
  };

  return (
    <View style={styles.container}>
      <AppHeader title="Group Matches" mode={isTabRoot ? undefined : "back"} role="host" rightActions={
        <Pressable
          style={styles.filterBtn}
          onPress={() => {
            setTempCity(cityFilter);
            setTempNeighborhood(neighborhoodFilter);
            setTempSize(sizeFilter);
            setTempBudgetMin(budgetMinFilter);
            setTempBudgetMax(budgetMaxFilter);
            setShowFilterModal(true);
          }}
        >
          <Feather name="sliders" size={18} color={hasActiveFilters ? PURPLE : '#888'} />
        </Pressable>
      } />

      {outreachQuota && !outreachQuota.suspended && outreachQuota.dailyCap > 0 ? (
        <View style={styles.quotaBar}>
          <Feather name="send" size={14} color={outreachQuota.remaining > 0 ? '#22c55e' : '#ef4444'} />
          <Text style={styles.quotaText}>
            {outreachQuota.remaining} of {outreachQuota.dailyCap + (outreachQuota.paidExtra || 0)} messages left today
          </Text>
          <View style={styles.quotaTrack}>
            <View style={[styles.quotaFill, {
              flex: Math.min(1, outreachQuota.used / (outreachQuota.dailyCap + (outreachQuota.paidExtra || 0))),
              backgroundColor: outreachQuota.remaining > 0 ? '#22c55e' : '#ef4444',
            }]} />
            <View style={{ flex: 1 - Math.min(1, outreachQuota.used / (outreachQuota.dailyCap + (outreachQuota.paidExtra || 0))) }} />
          </View>
        </View>
      ) : null}

      {outreachQuota?.suspended ? (
        <View style={styles.suspendedBar}>
          <Feather name="alert-triangle" size={14} color="#ef4444" />
          <Text style={styles.suspendedText}>Outreach suspended due to reports. Contact support to appeal.</Text>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={PURPLE} />
          <Text style={styles.loadingText}>Finding groups...</Text>
        </View>
      ) : (
        <FlatList
          data={filteredGroups}
          renderItem={renderGroupCard}
          keyExtractor={(item) => `${item.origin}-${item.id}`}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 100 }}
          ListHeaderComponent={renderListHeader}
          ListEmptyComponent={renderEmpty}
          showsVerticalScrollIndicator={false}
          refreshing={refreshing}
          onRefresh={() => { setRefreshing(true); loadData(); }}
        />
      )}

      <Modal visible={showFilterModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Filter Groups</Text>

            <Text style={styles.modalLabel}>City</Text>
            <TextInput
              style={styles.modalInput}
              value={tempCity}
              onChangeText={setTempCity}
              placeholder="e.g. New York"
              placeholderTextColor="rgba(255,255,255,0.3)"
            />

            <Text style={styles.modalLabel}>Neighborhood</Text>
            <TextInput
              style={styles.modalInput}
              value={tempNeighborhood}
              onChangeText={setTempNeighborhood}
              placeholder="e.g. Williamsburg"
              placeholderTextColor="rgba(255,255,255,0.3)"
            />

            <Text style={styles.modalLabel}>Budget Range</Text>
            <View style={styles.budgetRow}>
              <TextInput
                style={[styles.modalInput, { flex: 1, marginBottom: 0 }]}
                value={tempBudgetMin}
                onChangeText={setTempBudgetMin}
                placeholder="Min"
                placeholderTextColor="rgba(255,255,255,0.3)"
                keyboardType="numeric"
              />
              <Text style={{ color: 'rgba(255,255,255,0.3)', paddingHorizontal: 8 }}>-</Text>
              <TextInput
                style={[styles.modalInput, { flex: 1, marginBottom: 0 }]}
                value={tempBudgetMax}
                onChangeText={setTempBudgetMax}
                placeholder="Max"
                placeholderTextColor="rgba(255,255,255,0.3)"
                keyboardType="numeric"
              />
            </View>

            <Text style={[styles.modalLabel, { marginTop: 16 }]}>Group Size</Text>
            <View style={styles.sizeFilterRow}>
              {[null, 2, 3, 4].map(size => (
                <Pressable
                  key={size ?? 'any'}
                  style={[styles.sizeChip, tempSize === size ? styles.sizeChipActive : null]}
                  onPress={() => setTempSize(size)}
                >
                  <Text style={[styles.sizeChipText, tempSize === size ? styles.sizeChipTextActive : null]}>
                    {size === null ? 'Any' : `${size}`}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.modalActions}>
              <Pressable
                style={styles.modalClearBtn}
                onPress={() => {
                  setTempCity('');
                  setTempNeighborhood('');
                  setTempSize(null);
                  setTempBudgetMin('');
                  setTempBudgetMax('');
                }}
              >
                <Text style={styles.modalClearText}>Clear All</Text>
              </Pressable>
              <Pressable style={styles.modalApplyBtn} onPress={applyFilterModal}>
                <Text style={styles.modalApplyText}>Apply</Text>
              </Pressable>
            </View>

            <Pressable style={styles.modalCloseBtn} onPress={() => setShowFilterModal(false)}>
              <Text style={styles.modalCloseText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal visible={!!composeTarget} transparent animationType="slide" onRequestClose={() => setComposeTarget(null)}>
        <Pressable style={styles.modalOverlay} onPress={() => setComposeTarget(null)}>
          <View style={styles.composeSheet} onStartShouldSetResponder={() => true}>
            <View style={styles.composeHeader}>
              <Text style={styles.composeTitle}>Message Group</Text>
              <Pressable onPress={() => setComposeTarget(null)}>
                <Feather name="x" size={20} color="rgba(255,255,255,0.4)" />
              </Pressable>
            </View>

            <Text style={styles.composeHint}>
              Introduce your listing and why it's a great fit for this group. Be specific and personal — groups respond better to tailored messages.
            </Text>

            <TextInput
              style={styles.composeInput}
              multiline
              placeholder="Hi! I have a beautiful apartment that I think would be perfect for your group..."
              placeholderTextColor="rgba(255,255,255,0.2)"
              value={outreachMessage}
              onChangeText={setOutreachMessage}
              maxLength={500}
            />

            <View style={styles.charRow}>
              <Text style={[
                styles.charCount,
                outreachMessage.trim().length < MIN_MSG_LENGTH ? { color: '#ef4444' } : { color: 'rgba(255,255,255,0.3)' },
              ]}>
                {outreachMessage.trim().length}/{MIN_MSG_LENGTH} min
              </Text>
              <Text style={styles.charMax}>{outreachMessage.length}/500</Text>
            </View>

            {outreachMessage.trim().length > 0 && outreachMessage.trim().length < MIN_MSG_LENGTH ? (
              <View style={styles.warningRow}>
                <Feather name="alert-circle" size={14} color="#f59e0b" />
                <Text style={styles.warningText}>
                  {MIN_MSG_LENGTH - outreachMessage.trim().length} more characters needed
                </Text>
              </View>
            ) : null}

            <Pressable
              style={[styles.sendBtn, { opacity: outreachMessage.trim().length < MIN_MSG_LENGTH || sending ? 0.5 : 1 }]}
              onPress={handleSendOutreach}
              disabled={outreachMessage.trim().length < MIN_MSG_LENGTH || sending}
            >
              {sending ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <>
                  <Feather name="send" size={15} color="#fff" />
                  <Text style={styles.sendBtnText}>Send Message</Text>
                </>
              )}
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  filterBtn: { padding: 6 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  loadingText: { color: 'rgba(255,255,255,0.5)', fontSize: 14 },
  allowanceBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: PURPLE + '12', borderRadius: 10, padding: 12, marginBottom: 12,
  },
  allowanceText: { flex: 1, color: 'rgba(255,255,255,0.6)', fontSize: 12 },
  listingFilterBanner: {
    backgroundColor: theme.card, borderRadius: 10, padding: 10, marginBottom: 10,
    flexDirection: 'row', alignItems: 'center', gap: 10,
    borderWidth: 1, borderColor: ACCENT + '30',
  },
  tabRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  tabChip: {
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  tabChipActive: { backgroundColor: ACCENT + '20', borderColor: ACCENT + '40' },
  tabChipText: { color: 'rgba(255,255,255,0.5)', fontSize: 13, fontWeight: '600' },
  tabChipTextActive: { color: ACCENT },
  sortRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  sortChip: {
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  sortChipActive: { backgroundColor: PURPLE + '20', borderColor: PURPLE + '40' },
  sortChipText: { color: 'rgba(255,255,255,0.5)', fontSize: 12, fontWeight: '600' },
  sortChipTextActive: { color: PURPLE },
  card: {
    backgroundColor: theme.card, borderRadius: 14, padding: 16, marginBottom: 12,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)',
  },
  cardHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginBottom: 10,
  },
  cardHeaderLeft: { flexDirection: 'row', gap: 6, flex: 1, flexWrap: 'wrap' },
  badge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8,
  },
  badgeText: { fontSize: 11, fontWeight: '600' },
  scoreRing: {
    width: 42, height: 42, borderRadius: 21, borderWidth: 2.5,
    alignItems: 'center', justifyContent: 'center',
  },
  scoreText: { fontSize: 14, fontWeight: '700' },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  infoText: { color: 'rgba(255,255,255,0.5)', fontSize: 12 },
  amenityRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  amenityChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 6,
    paddingHorizontal: 6, paddingVertical: 3,
  },
  amenityChipText: { color: 'rgba(255,255,255,0.4)', fontSize: 10 },
  listingMatchBox: {
    backgroundColor: '#0d1117', borderRadius: 8, padding: 10, marginTop: 8,
    borderWidth: 1, borderColor: ACCENT + '25',
  },
  rationale: {
    color: 'rgba(255,255,255,0.4)', fontSize: 12, lineHeight: 17,
    marginTop: 6, marginBottom: 8, fontStyle: 'italic',
  },
  progressSection: { marginTop: 8, marginBottom: 4 },
  progressHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  progressLabel: { color: 'rgba(255,255,255,0.6)', fontSize: 12, fontWeight: '500' },
  progressBar: {
    height: 4, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 2,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 2 },
  blurredProfiles: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    marginTop: 8, marginBottom: 8, paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.borderLight,
  },
  blurredAvatar: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: theme.borderLight, alignItems: 'center', justifyContent: 'center',
  },
  blurredLabel: { color: theme.textSecondary, fontSize: 12, fontStyle: 'italic', flex: 1 },
  unlockBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: ACCENT, borderRadius: 10, paddingVertical: 12, marginTop: 4,
  },
  unlockBtnText: { color: theme.text, fontSize: 14, fontWeight: '700' },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 },
  memberAvatar: {
    width: 38, height: 38, borderRadius: 19,
    alignItems: 'center', justifyContent: 'center',
  },
  memberInitial: { color: theme.text, fontSize: 15, fontWeight: '700' },
  memberName: { color: theme.text, fontSize: 14, fontWeight: '600' },
  memberOccupation: { color: '#888', fontSize: 12 },
  unlockedActions: { flexDirection: 'row', gap: 12, marginTop: 8 },
  messageGroupBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, backgroundColor: ACCENT, borderRadius: 12, paddingVertical: 13,
  },
  messageGroupText: { color: theme.text, fontSize: 14, fontWeight: '700' },
  inviteBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, backgroundColor: ACCENT + '15', borderRadius: 12, paddingVertical: 13,
    borderWidth: 1, borderColor: ACCENT + '33',
  },
  inviteText: { color: ACCENT, fontSize: 14, fontWeight: '700' },
  formingFooter: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 10, paddingHorizontal: 4, marginTop: 4,
  },
  formingFooterText: { fontSize: 12, flex: 1 },
  emptyContainer: { alignItems: 'center', paddingTop: 80, paddingHorizontal: 32 },
  emptyIconWrap: {
    width: 72, height: 72, borderRadius: 36,
    alignItems: 'center', justifyContent: 'center', marginBottom: 16,
  },
  emptyTitle: { color: theme.text, fontSize: 17, fontWeight: '600', marginBottom: 8 },
  emptySubtitle: {
    color: 'rgba(255,255,255,0.4)', fontSize: 13, textAlign: 'center', lineHeight: 19,
  },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalContent: {
    backgroundColor: theme.card, borderTopLeftRadius: 20, borderTopRightRadius: 20,
    padding: 20, paddingBottom: 40,
  },
  modalTitle: { color: theme.text, fontSize: 18, fontWeight: '700', marginBottom: 20 },
  modalLabel: { color: 'rgba(255,255,255,0.6)', fontSize: 13, fontWeight: '600', marginBottom: 8 },
  modalInput: {
    backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 10, padding: 12,
    color: theme.text, fontSize: 14, marginBottom: 16, borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  budgetRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 0 },
  sizeFilterRow: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  sizeChip: {
    paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  sizeChipActive: { backgroundColor: PURPLE + '20', borderColor: PURPLE },
  sizeChipText: { color: 'rgba(255,255,255,0.5)', fontSize: 13 },
  sizeChipTextActive: { color: PURPLE, fontWeight: '600' },
  modalActions: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  modalClearBtn: {
    flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  modalClearText: { color: 'rgba(255,255,255,0.6)', fontSize: 14, fontWeight: '600' },
  modalApplyBtn: {
    flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center',
    backgroundColor: PURPLE,
  },
  modalApplyText: { color: theme.text, fontSize: 14, fontWeight: '600' },
  modalCloseBtn: { alignItems: 'center', paddingVertical: 10 },
  modalCloseText: { color: 'rgba(255,255,255,0.4)', fontSize: 14 },
  quotaBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: theme.card, marginHorizontal: 16, marginTop: 8,
    borderRadius: 10, padding: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)',
  },
  quotaText: { color: 'rgba(255,255,255,0.6)', fontSize: 12, marginRight: 4 },
  quotaTrack: {
    flex: 1, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.08)',
    flexDirection: 'row', overflow: 'hidden',
  },
  quotaFill: { height: '100%', borderRadius: 2 },
  suspendedBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#2a1515', marginHorizontal: 16, marginTop: 8,
    borderRadius: 10, padding: 10, borderWidth: 1, borderColor: 'rgba(239,68,68,0.2)',
  },
  suspendedText: { flex: 1, color: '#ef4444', fontSize: 12 },
  composeSheet: {
    backgroundColor: theme.card, borderTopLeftRadius: 20, borderTopRightRadius: 20,
    padding: 20, paddingBottom: 40,
  },
  composeHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginBottom: 16,
  },
  composeTitle: { color: theme.text, fontSize: 18, fontWeight: '700' },
  composeHint: {
    color: 'rgba(255,255,255,0.4)', fontSize: 13, lineHeight: 18, marginBottom: 14,
  },
  composeInput: {
    backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 12, padding: 14,
    color: theme.text, fontSize: 14, height: 120, textAlignVertical: 'top',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
  },
  charRow: {
    flexDirection: 'row', justifyContent: 'space-between', marginTop: 8, marginBottom: 4,
  },
  charCount: { fontSize: 12 },
  charMax: { color: 'rgba(255,255,255,0.3)', fontSize: 12 },
  warningRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8,
  },
  warningText: { color: '#f59e0b', fontSize: 12 },
  sendBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: ACCENT, borderRadius: 12, paddingVertical: 14, marginTop: 8,
  },
  sendBtnText: { color: theme.text, fontSize: 15, fontWeight: '700' },
});
