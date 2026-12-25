import { getTransitLinesForListing } from '../utils/transitLineParser';
import { petFactsFromRow, hasPet, type PetFacts } from '../supabase/functions/_shared/matching/pets';
import { scoreRenterForListing, renterFactsFromRow, type RenterFacts, type HostListingFacts, HOST_PET_CONFLICT_SCORE } from '../supabase/functions/_shared/matching/listingFit';
import { budgetAnswerOf } from '../supabase/functions/_shared/matching/moveBasics';
import { sanitizeIdealRenterPrefs } from '../supabase/functions/_shared/matching/idealRenter';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Property, RoommateProfile, AgentGroupInvite, AgentGroupCompletion } from '../types/models';
import { calculateCompatibility } from '../utils/matchingAlgorithm';
import { consumeDailyAction } from './topUpService';
import { AgentPlan, getAgentPlanLimits, canAgentShortlist, canAgentCreateGroup, canAgentPlace } from '../constants/planLimits';
import { assertLicensedFor } from './licenseService';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { shouldLoadMockData } from '../utils/dataUtils';
import { withTimeout } from '../utils/asyncHelpers';
import { isNearbyNeighborhood, isSameCity } from '../utils/locationData';

import { PROFILE_HOST_SAFE_SELECT } from '../lib/publicColumns';
import { displayNameOf } from '../utils/displayName';
import { acceptsAgentOffers } from '../utils/agentOffers';
const useLocalData = () => shouldLoadMockData() || !isSupabaseConfigured;

const SHORTLIST_KEY = '@rhome/agent_shortlists';
const AGENT_GROUPS_KEY = '@rhome/agent_groups';
const AGENT_INVITES_KEY = '@rhome/agent_invites';
const AGENT_GROUP_COMPLETIONS_KEY = '@rhome/agent_group_completions';

export interface AgentRenter {
  id: string;
  name: string;
  /** Host/agent flows never load age, gender or occupation (R2/R5/R8, Addendum A6). Kept optional for old callers. */
  age?: number;
  occupation?: string;
  /** "18+ verified" is all a host sees about age. */
  adultVerified?: boolean;
  workHours?: string;
  wfhDays?: number;
  photos: string[];
  city?: string;
  neighborhood?: string;
  preferred_neighborhoods?: string[];
  budgetMin?: number;
  budgetMax?: number;
  moveInDate?: string;
  cleanliness?: number;
  sleepSchedule?: string;
  smoking?: string | boolean;
  pets?: boolean;
  hasPets?: boolean;
  noPetsAllergy?: boolean;
  interests?: string[];
  roomType?: string;
  gender?: string;
  bio?: string;
  compatibility?: number;
  isShortlisted?: boolean;
  acceptAgentOffers?: boolean;
  guestPolicy?: string;
  noiseTolerance?: number;
  workLocation?: string;
  commuteAddress?: string;
  /** Public preferred train lines (not the private work location; hosts never see that). */
  preferredTrains?: string[];
  lastActiveAt?: string;
  desiredBedrooms?: number;
  locationFlexible?: boolean;
  apartmentPrefsComplete?: boolean;
  /** Gender the renter chose to share, Legal labels (draft 90). null = blank / Prefer not to say. */
  genderLabel?: 'Female' | 'Male' | null;
  /** Matching gaps (Dec 15 2026): pet facts from the new pet fields (draft 170) with the legacy text as fallback. */
  petFacts?: PetFacts;
  petsOkay?: 'yes' | 'no' | 'depends';
  /** "No limit" on the budget slider (draft 193). */
  budgetNoLimit?: boolean;
  leaseDuration?: string;
  leaseFlexible?: boolean | null;
  homeDuringDay?: boolean | null;
  listingTypePreference?: string;
  apartmentSearchType?: string;
}

export interface AgentGroup {
  id: string;
  name: string;
  agentId: string;
  targetListingId?: string;
  targetListing?: Property;
  members: AgentRenter[];
  memberIds: string[];
  groupStatus: 'assembling' | 'invited' | 'active' | 'complete' | 'dissolved';
  avgCompatibility: number;
  combinedBudgetMin: number;
  combinedBudgetMax: number;
  coversRent: boolean;
  invites: AgentGroupInvite[];
  createdAt: string;
  agentMessage?: string;
  isDiscoverable?: boolean;
}

export async function getShortlistedRenterIds(agentId: string): Promise<string[]> {
  if (useLocalData()) {
    const data = await AsyncStorage.getItem(SHORTLIST_KEY);
    const list = data ? JSON.parse(data) : [];
    return list.filter((s: any) => s.agentId === agentId).map((s: any) => s.renterId);
  }

  const { data, error } = await supabase
    .from('agent_shortlists')
    .select('renter_id')
    .eq('agent_id', agentId);

  if (error) {
    console.warn('[AgentService] getShortlistedRenterIds error:', error.message);
    return [];
  }
  return (data || []).map(s => s.renter_id);
}

export async function addToShortlist(agentId: string, renterId: string, listingId?: string): Promise<{ success: boolean; error?: string }> {
  if (useLocalData()) {
    const data = await AsyncStorage.getItem(SHORTLIST_KEY);
    const list = data ? JSON.parse(data) : [];
    const exists = list.find((s: any) => s.agentId === agentId && s.renterId === renterId);
    if (exists) return { success: false, error: 'Already shortlisted' };
    list.push({ id: `sl_${Date.now()}`, agentId, renterId, listingId, createdAt: new Date().toISOString() });
    await AsyncStorage.setItem(SHORTLIST_KEY, JSON.stringify(list));
    return { success: true };
  }

  const { data: renter } = await supabase
    .from('users')
    .select('accept_agent_offers')
    .eq('id', renterId)
    .maybeSingle();

  if (!renter || !acceptsAgentOffers(renter.accept_agent_offers)) {
    return { success: false, error: 'This renter is not accepting offers from agents' };
  }

  const { data, error } = await supabase
    .from('agent_shortlists')
    .upsert(
      { agent_id: agentId, renter_id: renterId, listing_id: listingId || null },
      { onConflict: 'agent_id,renter_id', ignoreDuplicates: true }
    )
    .select()
    .single();

  if (error) {
    console.warn('[AgentService] addToShortlist error:', error.message);
    return { success: false, error: error.message };
  }
  return { success: true };
}

export async function removeFromShortlist(agentId: string, renterId: string): Promise<void> {
  if (useLocalData()) {
    const data = await AsyncStorage.getItem(SHORTLIST_KEY);
    const list = data ? JSON.parse(data) : [];
    const filtered = list.filter((s: any) => !(s.agentId === agentId && s.renterId === renterId));
    await AsyncStorage.setItem(SHORTLIST_KEY, JSON.stringify(filtered));
    return;
  }

  await supabase
    .from('agent_shortlists')
    .delete()
    .eq('agent_id', agentId)
    .eq('renter_id', renterId);
}

async function getAgentGroupsFromLocal(agentId: string): Promise<AgentGroup[]> {
  const data = await AsyncStorage.getItem(AGENT_GROUPS_KEY);
  const groups = data ? JSON.parse(data) : [];
  return groups.filter((g: AgentGroup) => g.agentId === agentId);
}

export interface AgentGroupsResult {
  groups: AgentGroup[];
  isStale: boolean;
}

export async function getAgentGroups(agentId: string): Promise<AgentGroupsResult> {
  if (useLocalData()) {
    return { groups: await getAgentGroupsFromLocal(agentId), isStale: false };
  }

  try {
    const queryPromise = supabase
      .from('groups')
      .select(`
        id,
        name,
        created_by_agent,
        target_listing_id,
        group_status,
        is_discoverable,
        created_at,
        group_members(
          user_id,
          role,
          user:users!user_id(id, display_name, avatar_url, adult_verified,
            profile:profiles(budget_min, budget_max)
          )
        ),
        listing:listings!target_listing_id(id, title, rent, bedrooms, neighborhood)
      `)
      .eq('created_by_agent', agentId)
      .eq('agent_assembled', true)
      .order('created_at', { ascending: false });

    let queryFinished = false;
    const wrappedQuery = queryPromise.then(result => { queryFinished = true; return result; });
    const timeout = new Promise<null>((resolve) => setTimeout(() => {
      if (!queryFinished) console.warn('[AgentService] getAgentGroups query timed out');
      resolve(null);
    }, 5000));
    const result = await Promise.race([wrappedQuery, timeout]);
    if (!result) {
      console.warn('[AgentService] getAgentGroups timed out, falling back to local');
      return { groups: await getAgentGroupsFromLocal(agentId), isStale: true };
    }
    const { data: groups, error } = result;

    if (error || !groups) {
      console.warn('[AgentService] getAgentGroups error, falling back to local:', error?.message);
      return { groups: await getAgentGroupsFromLocal(agentId), isStale: true };
    }

    if (groups.length === 0) {
      return { groups: await getAgentGroupsFromLocal(agentId), isStale: false };
    }

    const mapped = groups.map(g => {
      const rawMembers = g.group_members || [];
      const memberProfiles = rawMembers.map((m: any) => ({
        id: m.user?.id ?? m.user_id,
        name: displayNameOf(m.user, 'Unknown'),
        adultVerified: m.user?.adult_verified === true,
        photos: m.user?.avatar_url ? [m.user.avatar_url] : [],
      }));

      const listing = Array.isArray(g.listing) ? g.listing[0] : g.listing;
      const listingPrice = listing?.rent ?? 0;

      const avgCompatibility = (g as any).avg_compatibility ?? 0;
      const combinedBudgetMin = memberProfiles.reduce((sum: number, _m: any, i: number) => {
        const rawMember = rawMembers[i] as any;
        const profile = rawMember?.user?.profile;
        const p = Array.isArray(profile) ? profile[0] : profile;
        return sum + (p?.budget_min ?? 0);
      }, 0);
      const combinedBudgetMax = memberProfiles.reduce((sum: number, _m: any, i: number) => {
        const rawMember = rawMembers[i] as any;
        const profile = rawMember?.user?.profile;
        const p = Array.isArray(profile) ? profile[0] : profile;
        return sum + (p?.budget_max ?? 0);
      }, 0);

      return {
        id: g.id,
        name: g.name || 'Untitled Group',
        agentId: g.created_by_agent,
        targetListingId: g.target_listing_id,
        targetListing: listing ? {
          id: listing.id,
          title: listing.title,
          price: listing.rent || 0,
          bedrooms: listing.bedrooms,
          neighborhood: listing.neighborhood,
        } as any : undefined,
        members: memberProfiles,
        memberIds: rawMembers.map((m: any) => m.user_id),
        groupStatus: g.group_status || 'assembling',
        avgCompatibility,
        combinedBudgetMin,
        combinedBudgetMax,
        coversRent: listingPrice > 0 ? combinedBudgetMax >= listingPrice : false,
        invites: [],
        createdAt: g.created_at,
        isDiscoverable: (g as any).is_discoverable ?? false,
      };
    });
    return { groups: mapped, isStale: false };
  } catch (e) {
    console.warn('[AgentService] getAgentGroups exception, falling back to local:', e);
    return { groups: await getAgentGroupsFromLocal(agentId), isStale: true };
  }
}

export async function createAgentGroup(group: AgentGroup): Promise<AgentGroup> {
  if (useLocalData()) {
    const data = await AsyncStorage.getItem(AGENT_GROUPS_KEY);
    const groups = data ? JSON.parse(data) : [];
    groups.push(group);
    await AsyncStorage.setItem(AGENT_GROUPS_KEY, JSON.stringify(groups));
    return group;
  }

  // G-03: groups are created on the server (create_agent_group checks the caller is an agent/company account and owns the target listing).
  const { data: newGroup, error } = await supabase.rpc('create_agent_group', {
    p_name: group.name,
    p_target_listing_id: group.targetListingId || null,
    p_group_status: group.groupStatus || 'assembling',
  });

  if (error || !newGroup) {
    console.error('[AgentService] createAgentGroup error:', error?.message);
    throw new Error(error?.message || 'Failed to create group');
  }

  return { ...group, id: newGroup.id };
}

export async function updateAgentGroupStatus(
  groupId: string,
  status: 'assembling' | 'invited' | 'active' | 'complete' | 'dissolved'
): Promise<void> {
  if (useLocalData()) {
    const data = await AsyncStorage.getItem(AGENT_GROUPS_KEY);
    const groups = data ? JSON.parse(data) : [];
    const idx = groups.findIndex((g: AgentGroup) => g.id === groupId);
    if (idx >= 0) {
      groups[idx].groupStatus = status;
      await AsyncStorage.setItem(AGENT_GROUPS_KEY, JSON.stringify(groups));
    }
    return;
  }

  await supabase
    .from('groups')
    .update({ group_status: status })
    .eq('id', groupId);
}

export async function getAgentInvitesForRenter(renterId: string): Promise<AgentGroupInvite[]> {
  if (useLocalData()) {
    const data = await AsyncStorage.getItem(AGENT_INVITES_KEY);
    const invites = data ? JSON.parse(data) : [];
    return invites.filter((i: AgentGroupInvite) => i.renterId === renterId);
  }

  const { data, error } = await supabase
    .from('agent_group_invites')
    .select('id, agent_id, renter_id, group_id, status, sent_at, responded_at, listing_id, message')
    .eq('renter_id', renterId)
    .order('sent_at', { ascending: false });

  if (error || !data) return [];

  return data.map(inv => ({
    id: inv.id,
    agentId: inv.agent_id,
    renterId: inv.renter_id,
    groupId: inv.group_id,
    listingId: inv.listing_id,
    status: inv.status,
    message: inv.message,
    sentAt: inv.sent_at,
    respondedAt: inv.responded_at,
    agentName: inv.agent_name,
    listingTitle: inv.listing_title,
    listingRent: inv.listing_rent,
    listingBedrooms: inv.listing_bedrooms,
    listingNeighborhood: inv.listing_neighborhood,
    listingAvailableDate: inv.listing_available_date,
    groupMembers: inv.group_members || [],
  }));
}

/**
 * Local/mock-mode invite eligibility: keep only renter ids whose stored user has
 * acceptAgentOffers / accept_agent_offers === true. Unknown ids are excluded (strict opt-in).
 */
export function filterLocalInviteRenterIds(
  renterIds: readonly string[] | null | undefined,
  users: readonly any[] | null | undefined,
): string[] {
  const byId = new Map<string, any>();
  for (const u of users || []) if (u && u.id != null) byId.set(String(u.id), u);
  return (renterIds || []).filter((id) => {
    const u = byId.get(String(id));
    return !!u && acceptsAgentOffers(u.acceptAgentOffers ?? u.accept_agent_offers);
  });
}

export async function sendAgentInvites(
  agentId: string,
  agentName: string,
  groupId: string,
  renterIds: string[],
  listing: Property | null | undefined,
  message: string,
  memberNames: Array<{ id: string; name: string; photo?: string }>
): Promise<void> {
  if (useLocalData()) {
    const data = await AsyncStorage.getItem(AGENT_INVITES_KEY);
    const invites = data ? JSON.parse(data) : [];

    // Strict opt-in, same as the server branch (.eq('accept_agent_offers', true)).
    const { StorageService } = await import('../utils/storage');
    const localUsers = await StorageService.getUsers().catch(() => [] as any[]);
    const eligibleLocalIds = filterLocalInviteRenterIds(renterIds, localUsers as any[]);

    for (const renterId of eligibleLocalIds) {
      invites.push({
        id: `inv_${Date.now()}_${renterId}`,
        agentId,
        renterId,
        groupId,
        listingId: listing?.id || null,
        status: 'pending',
        message,
        sentAt: new Date().toISOString(),
        agentName,
        listingTitle: listing?.title || 'No listing assigned yet',
        listingRent: listing?.price,
        listingBedrooms: listing?.bedrooms,
        listingNeighborhood: listing?.neighborhood,
        listingAvailableDate: listing?.availableDate?.toString(),
        groupMembers: memberNames.map(m => ({ ...m, compatibility: 0 })),
      });
    }

    await AsyncStorage.setItem(AGENT_INVITES_KEY, JSON.stringify(invites));
    return;
  }

  // License gate: agents need a verified, active license before any outreach (server trigger too).
  await assertLicensedFor('outreach', agentId, 'agent');

  const { data: eligibleRenters } = await supabase
    .from('users')
    .select('id')
    .in('id', renterIds)
    .eq('accept_agent_offers', true);

  const eligibleIds = (eligibleRenters || []).map(r => r.id);
  if (eligibleIds.length === 0) {
    console.warn('[AgentService] No eligible renters accept agent offers');
    return;
  }

  // Abuse limit: outreach is capped per day (DAILY_ACTION_LIMITS.outreach, server RPC
  // consume_daily_action). One unit per renter contacted; top-ups never raise it. Fails closed.
  const allowedIds: string[] = [];
  for (const id of eligibleIds) {
    if (!(await consumeDailyAction('outreach'))) break;
    allowedIds.push(id);
  }
  if (allowedIds.length < eligibleIds.length) {
    console.warn('[AgentService] Daily outreach limit reached; sent', allowedIds.length, 'of', eligibleIds.length);
  }
  if (allowedIds.length === 0) throw new Error('Daily outreach limit reached. Try again tomorrow.');

  const rows = allowedIds.map(renterId => ({
    agent_id: agentId,
    renter_id: renterId,
    group_id: groupId,
    listing_id: listing?.id || null,
    status: 'pending',
    message,
    agent_name: agentName,
    listing_title: listing?.title || 'No listing assigned yet',
    listing_rent: listing?.price || null,
    listing_bedrooms: listing?.bedrooms || null,
    listing_neighborhood: listing?.neighborhood || null,
    listing_available_date: listing?.availableDate?.toString() || null,
    group_members: memberNames.map(m => ({ ...m, compatibility: 0 })),
  }));

  const { data: insertedInvites, error } = await supabase
    .from('agent_group_invites')
    .insert(rows)
    .select('id, renter_id');

  if (error) {
    console.warn('[AgentService] sendAgentInvites error:', error.message);
  }

  // Renter notifications for these invites are created by the DB trigger notify_agent_group_invite (drafts/fixes/05):
  // `notifications` only accepts service-role inserts, so the old client-side insert always failed.

  await supabase
    .from('groups')
    .update({ group_status: 'invited' })
    .eq('id', groupId);
}

export async function respondToInvite(inviteId: string, accept: boolean): Promise<void> {
  if (useLocalData()) {
    const data = await AsyncStorage.getItem(AGENT_INVITES_KEY);
    const invites = data ? JSON.parse(data) : [];
    const idx = invites.findIndex((i: AgentGroupInvite) => i.id === inviteId);
    if (idx >= 0) {
      invites[idx].status = accept ? 'accepted' : 'declined';
      invites[idx].respondedAt = new Date().toISOString();
      await AsyncStorage.setItem(AGENT_INVITES_KEY, JSON.stringify(invites));

      if (accept) {
        const invite = invites[idx];
        const groupData = await AsyncStorage.getItem(AGENT_GROUPS_KEY);
        const groups = groupData ? JSON.parse(groupData) : [];
        const gIdx = groups.findIndex((g: AgentGroup) => g.id === invite.groupId);
        if (gIdx >= 0) {
          const pendingInvites = invites.filter(
            (i: AgentGroupInvite) => i.groupId === invite.groupId && i.status === 'pending'
          );
          if (pendingInvites.length === 0) {
            groups[gIdx].groupStatus = 'active';
            await AsyncStorage.setItem(AGENT_GROUPS_KEY, JSON.stringify(groups));
          }
        }
      }
    }
    return;
  }

  const newStatus = accept ? 'accepted' : 'declined';

  const { data: rpcResult, error: rpcError } = await supabase.rpc('respond_to_invite', {
    p_invite_id: inviteId,
    p_status: newStatus,
  });

  if (rpcError) {
    // The old direct-write fallback (agent_group_invites update + group_members upsert + groups update) was removed: renters
    // have no UPDATE policy on agent_group_invites and group_members has no INSERT policy, so it could never succeed.
    // respond_to_invite is the only path; failures are reported to the caller.
    console.warn('[AgentService] respondToInvite error:', rpcError.message);
    throw new Error(rpcError.message || 'Could not respond to this invite. Please try again.');
  }
  // respond_to_invite answers { success: false, error } for a missing/answered invite or a full/archived group.
  if (rpcResult && (rpcResult as any).success === false) {
    const msg = String((rpcResult as any).error || 'Could not respond to this invite.');
    console.warn('[AgentService] respondToInvite error:', msg);
    throw new Error(msg);
  }
}

export async function recordGroupCompletion(
  agentId: string,
  groupId: string,
  listingId: string
): Promise<AgentGroupCompletion> {
  if (useLocalData()) {
    const completion: AgentGroupCompletion = {
      id: `pl_${Date.now()}`,
      agentId,
      groupId,
      listingId,
      completedAt: new Date().toISOString(),
    };
    const data = await AsyncStorage.getItem(AGENT_GROUP_COMPLETIONS_KEY);
    const completions = data ? JSON.parse(data) : [];
    completions.push(completion);
    await AsyncStorage.setItem(AGENT_GROUP_COMPLETIONS_KEY, JSON.stringify(completions));
    return completion;
  }

  const { data, error } = await supabase
    .from('agent_group_completions') // was agent_placements (migration 0960)
    .insert({
      agent_id: agentId,
      group_id: groupId,
      listing_id: listingId,
    })
    .select()
    .single();

  if (error || !data) {
    console.error('[AgentService] recordGroupCompletion error:', error?.message);
    throw new Error(error?.message || 'Failed to record group completion');
  }

  return {
    id: data.id,
    agentId: data.agent_id,
    groupId: data.group_id,
    listingId: data.listing_id,
    completedAt: data.completed_at,
  };
}

// chargePlatformAccessFee was removed (Errol, Nov 30 2026 6:54 PM ET: flat subscription + top-ups;
// no fee may depend on a placement or rental outcome). There is no client path that charges on completion.

export async function getMonthlyCompletedGroupCount(agentId: string): Promise<number> {
  if (useLocalData()) {
    const data = await AsyncStorage.getItem(AGENT_GROUP_COMPLETIONS_KEY);
    const completions: AgentGroupCompletion[] = data ? JSON.parse(data) : [];
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    return completions.filter(
      p => p.agentId === agentId && new Date(p.completedAt) >= startOfMonth
    ).length;
  }

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

  const { count, error } = await supabase
    .from('agent_group_completions')
    .select('*', { count: 'exact', head: true })
    .eq('agent_id', agentId)
    .gte('completed_at', startOfMonth);

  if (error) {
    console.warn('[AgentService] getMonthlyCompletedGroupCount error:', error.message);
    return 0;
  }
  return count || 0;
}

const CONFLICTING_TAGS: Record<string, string[]> = {
  early_bird: ['night_owl', 'late_sleeper'],
  night_owl: ['early_bird', 'early_sleeper'],
  early_sleeper: ['night_owl', 'late_sleeper'],
  late_sleeper: ['early_bird', 'early_sleeper'],
  introvert: ['social_butterfly', 'extrovert'],
  extrovert: ['introvert'],
  social_butterfly: ['introvert'],
  super_clean: ['relaxed_clean'],
  relaxed_clean: ['super_clean'],
  quiet_hours: ['host_gatherings'],
  host_gatherings: ['quiet_hours', 'rarely_guests'],
  rarely_guests: ['host_gatherings'],
  pet_friendly: ['no_pets_tag'],
  no_pets_tag: ['pet_friendly'],
  smoker: ['non_smoker'],
  non_smoker: ['smoker'],
};

function computeTagCompatibility(hostTags: string[], renterTags: string[]): { score: number; sharedTags: string[]; conflicts: string[] } {
  if (!hostTags.length || !renterTags.length) return { score: 50, sharedTags: [], conflicts: [] };

  const hostSet = new Set(hostTags);
  const renterSet = new Set(renterTags);
  const sharedTags = hostTags.filter(t => renterSet.has(t));

  const conflicts: string[] = [];
  for (const ht of hostTags) {
    const conflictList = CONFLICTING_TAGS[ht];
    if (conflictList) {
      for (const ct of conflictList) {
        if (renterSet.has(ct) && !conflicts.includes(ct)) conflicts.push(ct);
      }
    }
  }

  const allUnique = new Set([...hostTags, ...renterTags]);
  const overlapRatio = sharedTags.length / allUnique.size;

  let score = 40 + Math.round(overlapRatio * 50);
  score += Math.min(10, sharedTags.length * 3);
  score -= conflicts.length * 12;
  return { score: Math.max(0, Math.min(100, score)), sharedTags, conflicts };
}

export function generateAISuggestions(
  renters: AgentRenter[],
  listing: Property,
  hostInterestTags?: string[],
): Array<{
  renter: AgentRenter;
  listingFitScore: number;
  reason: string;
}> {
  const sharePerPerson = listing.bedrooms > 1 ? listing.price / listing.bedrooms : listing.price;
  const listingIsEntire = listing.roomType === 'entire' || listing.listing_type === 'entire_apartment';
  const hostTags = hostInterestTags || [];
  const hasHostProfile = hostTags.length >= 3;

  return renters
    .map(renter => {
      const wantsEntire = renter.roomType === 'entire_apartment' || renter.roomType === 'entire' || renter.roomType === 'apartment';
      if (listingIsEntire && !wantsEntire) return null;
      if (!listingIsEntire && wantsEntire) return null;

      const renterShare = wantsEntire ? listing.price : sharePerPerson;
      const budgetOk = (renter.budgetMax ?? 0) >= renterShare;
      const moveInOk = isMoveInCompatible(renter.moveInDate ?? null, listing.availableDate?.toString() ?? null);

      if (!budgetOk || !moveInOk) return null;

      const budgetRatio = (renter.budgetMax ?? 0) / renterShare;
      let budgetScore: number;
      if (budgetRatio >= 1.3) budgetScore = 100;
      else if (budgetRatio >= 1.15) budgetScore = 90;
      else if (budgetRatio >= 1.05) budgetScore = 80;
      else if (budgetRatio >= 1.0) budgetScore = 70;
      else budgetScore = 55;

      let profileScore = 20;
      if (renter.bio && renter.bio.length > 50) profileScore += 25;
      else if (renter.bio) profileScore += 15;
      if (renter.photos.length >= 3) profileScore += 25;
      else if (renter.photos.length >= 1) profileScore += 15;
      if (renter.interests && renter.interests.length >= 3) profileScore += 15;
      else if (renter.interests && renter.interests.length > 0) profileScore += 8;
      if (renter.workHours || renter.wfhDays != null) profileScore += 10; // was occupation (R5)
      if (renter.apartmentPrefsComplete) profileScore += 5;
      profileScore = Math.min(100, profileScore);

      const renterTags = renter.interests || [];
      const tagResult = computeTagCompatibility(hostTags, renterTags);
      let lifestyleScore: number;

      if (hasHostProfile && renterTags.length >= 3) {
        lifestyleScore = tagResult.score;
      } else {
        lifestyleScore = 30;
        if (renter.cleanliness !== undefined && renter.cleanliness !== null) {
          // stored 1..5 now; the thresholds below were written for a 1..10 scale, so 5-point values never reached them
          const clean10 = renter.cleanliness <= 5 ? renter.cleanliness * 2 : renter.cleanliness;
          if (clean10 >= 8) lifestyleScore += 20;
          else if (clean10 >= 6) lifestyleScore += 12;
          else lifestyleScore += 5;
        }
        if (renter.sleepSchedule) lifestyleScore += 12;
        if (renter.smoking === false || renter.smoking === 'no' || renter.smoking === 'never') lifestyleScore += 15;
        if (renter.guestPolicy) lifestyleScore += 8;
        if (renter.noiseTolerance) lifestyleScore += 8;
        if (renter.workLocation) lifestyleScore += 7;
        lifestyleScore = Math.min(100, lifestyleScore);
      }

      let neighborhoodScore = 0;
      const listingNeighborhood = listing.neighborhood?.toLowerCase() || '';
      const listingCity = listing.city?.toLowerCase() || '';
      if (listingNeighborhood && renter.preferred_neighborhoods?.some(
        n => n.toLowerCase() === listingNeighborhood
      )) {
        neighborhoodScore = 100;
      } else if (listingCity && renter.city?.toLowerCase() === listingCity) {
        neighborhoodScore = 60;
      } else if (renter.preferred_neighborhoods && renter.preferred_neighborhoods.length > 0) {
        neighborhoodScore = 30;
      }

      let moveInScore = 50;
      if (renter.moveInDate && listing.availableDate) {
        const daysDiff = Math.abs(
          (new Date(renter.moveInDate).getTime() - new Date(listing.availableDate.toString()).getTime()) / (1000 * 60 * 60 * 24)
        );
        if (daysDiff <= 7) moveInScore = 100;
        else if (daysDiff <= 14) moveInScore = 85;
        else if (daysDiff <= 30) moveInScore = 65;
        else moveInScore = 40;
      }

      const lifestyleWeight = hasHostProfile ? 0.30 : 0.20;
      const budgetWeight = hasHostProfile ? 0.25 : 0.30;
      const listingFitScore = Math.round(
        (budgetScore * budgetWeight) +
        (lifestyleScore * lifestyleWeight) +
        (neighborhoodScore * 0.20) +
        (profileScore * 0.15) +
        (moveInScore * 0.10)
      );

      const reasons: string[] = [];
      if (hasHostProfile && renterTags.length >= 3) {
        if (tagResult.sharedTags.length >= 4) reasons.push(`${tagResult.sharedTags.length} shared interests`);
        else if (tagResult.sharedTags.length >= 2) reasons.push(`${tagResult.sharedTags.length} common tags`);
        if (tagResult.conflicts.length > 0) reasons.push('some lifestyle conflicts');
      }
      if (budgetRatio >= 1.15) reasons.push('strong budget fit');
      else if (budgetRatio >= 1.0) reasons.push('budget compatible');
      if (neighborhoodScore >= 100) reasons.push('preferred neighborhood');
      else if (neighborhoodScore >= 60) reasons.push('same city');
      if (moveInScore >= 85) reasons.push('move-in aligned');
      if (renter.cleanliness != null && (renter.cleanliness <= 5 ? renter.cleanliness * 2 : renter.cleanliness) >= 8) reasons.push('very clean');
      if (profileScore >= 80) reasons.push('detailed profile');
      const reason = reasons.length > 0
        ? reasons.slice(0, 3).join(', ').replace(/^./, c => c.toUpperCase())
        : (listingFitScore >= 70 ? 'Good overall fit' : 'Possible match — review details');

      return { renter, listingFitScore, reason };
    })
    .filter(Boolean)
    .sort((a, b) => b!.listingFitScore - a!.listingFitScore)
    .slice(0, 5) as Array<{ renter: AgentRenter; listingFitScore: number; reason: string }>;
}

function isMoveInCompatible(renterDate: string | null, listingDate: string | null): boolean {
  if (!renterDate || !listingDate) return true;
  const moveIn = new Date(renterDate);
  const available = new Date(listingDate);
  const diffDays = Math.abs((moveIn.getTime() - available.getTime()) / (1000 * 60 * 60 * 24));
  return diffDays <= 30;
}

export function generateBestGroupSuggestion(
  shortlisted: AgentRenter[],
  listing: Property
): {
  group: AgentRenter[];
  names: string[];
  avgCompatibility: number;
  combinedBudgetMin: number;
  combinedBudgetMax: number;
  coversRent: boolean;
  score: number;
} | null {
  if (shortlisted.length < 2) return null;
  const needed = Math.min(listing.bedrooms, shortlisted.length);
  if (needed < 2) return null;

  const combinations = getCombinations(shortlisted, needed);
  if (combinations.length === 0) return null;

  const sharePerPerson = listing.price / Math.max(needed, 1);

  const scored = combinations.map(group => {
    const combinedMin = group.reduce((sum, r) => sum + (r.budgetMin ?? 0), 0);
    const combinedMax = group.reduce((sum, r) => sum + (r.budgetMax ?? 0), 0);
    const coversRent = combinedMax >= listing.price;
    const allCanAffordShare = group.every(r => (r.budgetMax ?? 0) >= sharePerPerson);

    const pairs = getPairs(group);
    const avgCompatibility = pairs.length > 0
      ? Math.round(pairs.reduce((sum, [a, b]) => sum + calculatePairCompatibility(a, b), 0) / pairs.length)
      : 70;

    const budgetScore = allCanAffordShare ? 1 : coversRent ? 0.75 : 0.5;

    return {
      group,
      names: group.map(r => r.name),
      avgCompatibility,
      combinedBudgetMin: combinedMin,
      combinedBudgetMax: combinedMax,
      coversRent,
      score: avgCompatibility * budgetScore,
    };
  });

  return scored.sort((a, b) => b.score - a.score)[0] ?? null;
}

export function calculatePairCompatibility(a: AgentRenter, b: AgentRenter): number {
  let totalWeighted = 0;
  let totalWeight = 0;

  const w_sleep = 15;
  totalWeight += w_sleep;
  const sa = a.sleepSchedule ?? 'flexible';
  const sb = b.sleepSchedule ?? 'flexible';
  if (sa === sb) totalWeighted += w_sleep;
  else if (sa === 'flexible' || sb === 'flexible') totalWeighted += w_sleep * 0.7;
  else totalWeighted += w_sleep * 0.15;

  const w_clean = 15;
  totalWeight += w_clean;
  const ca = a.cleanliness ?? 5;
  const cb = b.cleanliness ?? 5;
  const cleanDiff = Math.abs(ca - cb);
  if (cleanDiff <= 1) totalWeighted += w_clean;
  else if (cleanDiff <= 2) totalWeighted += w_clean * 0.8;
  else if (cleanDiff <= 3) totalWeighted += w_clean * 0.55;
  else totalWeighted += w_clean * 0.2;

  const w_smoke = 12;
  totalWeight += w_smoke;
  const smokingA = typeof a.smoking === 'string' ? a.smoking : (a.smoking ? 'yes' : 'no');
  const smokingB = typeof b.smoking === 'string' ? b.smoking : (b.smoking ? 'yes' : 'no');
  if (smokingA === smokingB) totalWeighted += w_smoke;
  else if (smokingA === 'outside_only' || smokingB === 'outside_only' || smokingA === 'outside' || smokingB === 'outside')
    totalWeighted += w_smoke * 0.5;

  const w_pets = 8;
  totalWeight += w_pets;
  const hasPetsA = a.hasPets ?? a.pets ?? false;
  const hasPetsB = b.hasPets ?? b.pets ?? false;
  if (hasPetsA === hasPetsB) totalWeighted += w_pets;
  else if ((hasPetsA && b.noPetsAllergy === true) || (hasPetsB && a.noPetsAllergy === true))
    totalWeighted += 0;
  else totalWeighted += w_pets * 0.6;

  const w_guests = 10;
  totalWeight += w_guests;
  if (a.guestPolicy && b.guestPolicy) {
    const gDiff = Math.abs(guestPolicyRank(a.guestPolicy) - guestPolicyRank(b.guestPolicy));
    if (gDiff === 0) totalWeighted += w_guests;
    else if (gDiff <= 1) totalWeighted += w_guests * 0.7;
    else totalWeighted += w_guests * 0.3;
  } else { totalWeighted += w_guests * 0.5; }

  const w_noise = 8;
  totalWeight += w_noise;
  const na = a.noiseTolerance ?? 5;
  const nb = b.noiseTolerance ?? 5;
  const noiseDiff = Math.abs(na - nb);
  if (noiseDiff <= 1) totalWeighted += w_noise;
  else if (noiseDiff <= 2) totalWeighted += w_noise * 0.65;
  else totalWeighted += w_noise * 0.25;

  const w_budget = 10;
  totalWeight += w_budget;
  const aMax = a.budgetMax ?? a.budgetMin ?? 0;
  const bMax = b.budgetMax ?? b.budgetMin ?? 0;
  if (aMax > 0 && bMax > 0) {
    const ratio = Math.min(aMax, bMax) / Math.max(aMax, bMax);
    if (ratio >= 0.85) totalWeighted += w_budget;
    else if (ratio >= 0.65) totalWeighted += w_budget * 0.6;
    else totalWeighted += w_budget * 0.25;
  } else { totalWeighted += w_budget * 0.5; }

  const w_moveIn = 8;
  totalWeight += w_moveIn;
  if (a.moveInDate && b.moveInDate) {
    const daysDiff = Math.abs((new Date(a.moveInDate).getTime() - new Date(b.moveInDate).getTime()) / (1000 * 60 * 60 * 24));
    if (daysDiff <= 14) totalWeighted += w_moveIn;
    else if (daysDiff <= 30) totalWeighted += w_moveIn * 0.6;
    else totalWeighted += w_moveIn * 0.2;
  } else { totalWeighted += w_moveIn * 0.5; }

  return totalWeight > 0 ? Math.round((totalWeighted / totalWeight) * 100) : 50;
}

function guestPolicyRank(policy: string): number {
  const ranks: Record<string, number> = { 'never': 0, 'rarely': 1, 'sometimes': 2, 'often': 3, 'anytime': 4 };
  return ranks[policy] ?? 2;
}

function getCombinations<T>(arr: T[], k: number): T[][] {
  if (k > arr.length || k <= 0) return [];
  if (k === arr.length) return [arr];
  if (k === 1) return arr.map(el => [el]);

  const result: T[][] = [];
  const maxCombinations = 50;

  function combine(start: number, combo: T[]) {
    if (result.length >= maxCombinations) return;
    if (combo.length === k) {
      result.push([...combo]);
      return;
    }
    for (let i = start; i < arr.length && result.length < maxCombinations; i++) {
      combo.push(arr[i]);
      combine(i + 1, combo);
      combo.pop();
    }
  }
  combine(0, []);
  return result;
}

function getPairs<T>(arr: T[]): [T, T][] {
  const pairs: [T, T][] = [];
  for (let i = 0; i < arr.length; i++) {
    for (let j = i + 1; j < arr.length; j++) {
      pairs.push([arr[i], arr[j]]);
    }
  }
  return pairs;
}

export function calculatePairMatrix(renters: AgentRenter[]): { a: string; b: string; score: number }[] {
  const pairs: { a: string; b: string; score: number }[] = [];
  for (let i = 0; i < renters.length; i++) {
    for (let j = i + 1; j < renters.length; j++) {
      pairs.push({
        a: renters[i].id,
        b: renters[j].id,
        score: calculatePairCompatibility(renters[i], renters[j]),
      });
    }
  }
  return pairs;
}

export function analyzeGroupDynamics(renters: AgentRenter[]): {
  avgScore: number;
  minPairScore: number;
  weakestPair: { a: string; b: string; score: number } | null;
  conflicts: string[];
  strengths: string[];
} {
  const pairs = calculatePairMatrix(renters);
  const avgScore = pairs.length > 0
    ? Math.round(pairs.reduce((sum, p) => sum + p.score, 0) / pairs.length)
    : 0;

  const weakest = pairs.length > 0
    ? pairs.reduce((min, p) => p.score < min.score ? p : min, { a: '', b: '', score: 100 })
    : null;
  const minPairScore = weakest?.score ?? 0;

  const conflicts: string[] = [];
  const strengths: string[] = [];

  for (const pair of pairs) {
    if (pair.score < 35) {
      const rA = renters.find(r => r.id === pair.a);
      const rB = renters.find(r => r.id === pair.b);
      conflicts.push(`${rA?.name || 'Unknown'} and ${rB?.name || 'Unknown'} have low compatibility (${pair.score}%)`);
    }
  }

  const smokingValues = renters.map(r => typeof r.smoking === 'string' ? r.smoking : (r.smoking ? 'yes' : 'no'));
  const hasSmokers = smokingValues.some(s => s === 'yes' || s === 'inside');
  const hasNonSmokers = smokingValues.some(s => s === 'no' || s === 'never');
  if (hasSmokers && hasNonSmokers) {
    conflicts.push('Group has both smokers and non-smokers');
  }

  const schedules = renters.map(r => r.sleepSchedule).filter(Boolean);
  if (schedules.includes('early') && schedules.includes('late')) {
    conflicts.push('Group has both early birds and night owls');
  }

  const cleanScores = renters.map(r => r.cleanliness).filter(c => c != null) as number[];
  if (cleanScores.length >= 2) {
    const spread = Math.max(...cleanScores) - Math.min(...cleanScores);
    if (spread >= 4) {
      conflicts.push(`Cleanliness standards vary widely (${Math.min(...cleanScores)}-${Math.max(...cleanScores)}/10)`);
    }
  }

  const petOwners = renters.filter(r => r.hasPets === true || r.pets === true);
  const allergyMembers = renters.filter(r => r.noPetsAllergy === true);
  if (petOwners.length > 0 && allergyMembers.length > 0) {
    conflicts.push('Pet owner + pet allergy conflict');
  }

  if (avgScore >= 80) strengths.push('Excellent overall group compatibility');
  if (minPairScore >= 60) strengths.push('No weak links — all pairs are compatible');

  const budgets = renters.map(r => r.budgetMax).filter(Boolean) as number[];
  if (budgets.length >= 2) {
    const ratio = Math.min(...budgets) / Math.max(...budgets);
    if (ratio >= 0.85) strengths.push('Budgets are well-aligned');
  }

  const moveIns = renters.map(r => r.moveInDate).filter(Boolean);
  if (moveIns.length >= 2) {
    const dates = moveIns.map(d => new Date(d!).getTime());
    const spread = Math.max(...dates) - Math.min(...dates);
    if (spread <= 14 * 24 * 60 * 60 * 1000) {
      strengths.push('Move-in dates are aligned (within 2 weeks)');
    }
  }

  return { avgScore, minPairScore, weakestPair: weakest, conflicts, strengths };
}

export function scoreGroupForListing(
  members: AgentRenter[],
  listing: Property,
  pairMatrix: { a: string; b: string; score: number }[]
): { total: number; compatibility: number; budgetFit: number; locationFit: number; timelineFit: number } {
  const avgPairScore = pairMatrix.length > 0
    ? pairMatrix.reduce((sum, p) => sum + p.score, 0) / pairMatrix.length : 50;
  const minPairScore = pairMatrix.length > 0
    ? Math.min(...pairMatrix.map(p => p.score)) : 50;
  const compatibilityScore = avgPairScore * 0.7 + minPairScore * 0.3;

  const combinedMax = members.reduce((sum, m) => sum + (m.budgetMax ?? 0), 0);
  const combinedMin = members.reduce((sum, m) => sum + (m.budgetMin ?? 0), 0);
  let budgetFit = 50;
  if (combinedMax >= listing.price && combinedMin <= listing.price) budgetFit = 100;
  else if (combinedMax >= listing.price) budgetFit = 80;
  else if (combinedMax >= listing.price * 0.9) budgetFit = 60;
  else budgetFit = 30;

  const neighborhoodMatches = members.filter(m =>
    m.preferred_neighborhoods?.includes(listing.neighborhood ?? '')
  ).length;
  const locationFit = members.length > 0 ? Math.round((neighborhoodMatches / members.length) * 100) : 50;

  let timelineFit = 50;
  if (listing.availableDate) {
    const availDate = new Date(listing.availableDate);
    const avgDaysDiff = members.reduce((sum, m) => {
      if (!m.moveInDate) return sum + 30;
      return sum + Math.abs((availDate.getTime() - new Date(m.moveInDate).getTime()) / (1000 * 60 * 60 * 24));
    }, 0) / members.length;

    if (avgDaysDiff <= 7) timelineFit = 100;
    else if (avgDaysDiff <= 14) timelineFit = 85;
    else if (avgDaysDiff <= 30) timelineFit = 65;
    else if (avgDaysDiff <= 60) timelineFit = 40;
    else timelineFit = 20;
  }

  const total = Math.round(
    compatibilityScore * 0.40 + budgetFit * 0.25 + locationFit * 0.20 + timelineFit * 0.15
  );

  return { total, compatibility: Math.round(compatibilityScore), budgetFit, locationFit, timelineFit };
}

export function getOptimalGroupSize(listing: Property): { recommended: number; reason: string } {
  const bedrooms = listing.bedrooms || 1;
  const price = listing.price || 0;
  if (bedrooms === 1) return { recommended: 1, reason: 'Studio/1BR — best for individual or couple' };
  if (bedrooms === 2) return { recommended: 2, reason: '2BR — ideal for 2 renters sharing' };
  if (bedrooms === 3) {
    const perBedroom = price / bedrooms;
    if (perBedroom > 2000) return { recommended: 2, reason: '3BR luxury — 2 renters each getting more space' };
    return { recommended: 3, reason: '3BR — one renter per room' };
  }
  if (bedrooms >= 4) return { recommended: bedrooms, reason: `${bedrooms}BR — one renter per room` };
  return { recommended: 2, reason: 'Standard group size' };
}

/** Raw relevance points are open-ended (the parts add up past 100 for a perfect fit). Anything shown as a percent goes through this. */
export function renterRelevancePercent(raw: number): number {
  return Number.isFinite(raw) ? Math.max(0, Math.min(100, Math.round(raw))) : 0;
}

/** Renter facts for the shared host-side fit (listingFit.ts) from a mapped AgentRenter. Allergy is never used host-side. */
export function agentRenterFacts(r: AgentRenter): RenterFacts {
  return renterFactsFromRow({
    move_in_date: r.moveInDate, budget_max: r.budgetMax, budget_no_limit: r.budgetNoLimit,
    lease_duration: r.leaseDuration, lease_flexible: r.leaseFlexible,
    has_pets: r.petFacts?.has, pet_kinds: r.petFacts?.kinds, pets_okay: r.petFacts?.okay ?? r.petsOkay,
    pets: r.petFacts ? undefined : (r.hasPets ? 'have_pets' : undefined),
    preferred_neighborhoods: r.preferred_neighborhoods,
    noise_tolerance: r.noiseTolerance, work_location: r.workLocation, wfh_days: r.wfhDays, home_during_day: r.homeDuringDay,
    smoking: r.smoking, guests: r.guestPolicy, cleanliness: r.cleanliness, sleep_schedule: r.sleepSchedule,
    apartment_search_type: r.apartmentSearchType, listing_type_preference: r.listingTypePreference,
  });
}

/** Listing facts for the shared host-side fit from a mapped Property (or a raw listings row). */
export function propertyHostFacts(listing: Property | any): HostListingFacts {
  const l: any = listing ?? {};
  const isWhole = l.roomType === 'entire' || l.listing_type === 'entire_apartment' || l.listingType === 'entire_apartment';
  return {
    rent: Number(l.price ?? l.rent) || null,
    shareDivisor: 1,
    isWhole,
    availableDate: (() => { const d = l.availableDate ?? l.available_date ?? null; return d instanceof Date ? (isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10)) : d; })(),
    leaseTerm: l.leaseTerm ?? l.lease_term ?? null,
    leaseTermsOffered: l.leaseTermsOffered ?? l.lease_terms_offered ?? null,
    petPolicy: l.petPolicy ?? l.pet_policy ?? null,
    homePetKinds: l.homePetKinds ?? l.home_pet_kinds ?? null,
    amenities: Array.isArray(l.amenities) ? l.amenities : null,
    neighborhood: l.neighborhood ?? null,
    hostLivesIn: l.hostLivesIn ?? l.host_lives_in ?? null,
    idealRenterPrefs: sanitizeIdealRenterPrefs(l.idealRenterPrefs ?? l.ideal_renter_prefs),
  };
}

/**
 * Pets bug (wave-1 leftover, fixed Dec 15 2026): host-side ranking ignored the listing's pet policy and read renters' pets from
 * `profiles.pets === 'yes'`, a value nobody stores (real values: 'have_pets', 'has_dogs', ... and the draft-170 has_pets / pet_kinds),
 * so a renter with a dog ranked as a top match for a no-pets listing. Now the shared pets check decides and a conflict caps the score.
 */
export function calculateRenterRelevance(renter: AgentRenter, listing: Property): number {
  const fit = scoreRenterForListing(agentRenterFacts(renter), propertyHostFacts(listing));
  if (fit.status === 'not_a_fit') return HOST_PET_CONFLICT_SCORE;
  const raw = baseRenterRelevance(renter, listing);
  // Matching gaps: lease (terms offered vs wanted + flexible) and the listing's ideal-renter preferences add up to 15 points.
  const part = (k: string) => fit.parts.find((p) => p.factor === k)?.score;
  const lease = part('lease'), ideal = part('ideal');
  return Math.max(0, raw + (lease != null ? Math.round((lease - 0.5) * 10) : 0) + (ideal != null ? Math.round((ideal - 0.5) * 20) : 0));
}

/** One-line host-side "why" for a renter on a listing (Browse renters). Empty when nothing to say. */
export function renterFitReason(renter: AgentRenter, listing: Property): string {
  const fit = scoreRenterForListing(agentRenterFacts(renter), propertyHostFacts(listing));
  return fit.reason;
}

function baseRenterRelevance(renter: AgentRenter, listing: Property): number {
  let score = 0;
  const listingIsEntire = listing.roomType === 'entire' || listing.listing_type === 'entire_apartment';
  const renterWantsEntire = renter.roomType === 'entire_apartment' || renter.roomType === 'entire' || renter.roomType === 'apartment';
  const isRoomMatch = !listingIsEntire;

  if (listingIsEntire && renterWantsEntire) score += 10;
  else if (!listingIsEntire && !renterWantsEntire) score += 10;
  else score -= 40;

  const perPersonRent = listingIsEntire ? listing.price : listing.price / (listing.bedrooms || 1);
  // "No limit" budget (draft 193) is affordable by definition.
  if (renter.budgetNoLimit) score += 25;
  else if ((renter.budgetMax ?? 0) >= perPersonRent) score += 25;
  else if ((renter.budgetMax ?? 0) >= perPersonRent * 0.9) score += 15;
  else if ((renter.budgetMax ?? 0) >= perPersonRent * 0.8) score += 5;

  if (listing.availableDate && renter.moveInDate) {
    const daysDiff = Math.abs((new Date(listing.availableDate).getTime() - new Date(renter.moveInDate).getTime()) / (1000 * 60 * 60 * 24));
    if (daysDiff <= 14) score += 15;
    else if (daysDiff <= 30) score += 8;
    else if (daysDiff <= 60) score += 3;
    // Far mismatch (over 90 days apart): soft penalty, never a filter.
    else if (daysDiff > 90) score -= 5;
  }

  const listingHood = listing.neighborhood ?? '';
  if (listingHood && renter.preferred_neighborhoods?.includes(listingHood)) {
    score += 15;
  } else if (listingHood && renter.preferred_neighborhoods?.some(pn => isNearbyNeighborhood(pn, listingHood))) {
    score += 8;
  } else if (listingHood && renter.city && isSameCity(listingHood, renter.neighborhood ?? '')) {
    score += 3;
  }

  // Transportation: up to +15 when the listing is on a line the renter asked for (public preference only; their work location is private and never used here).
  if (renter.preferredTrains?.length) {
    const want = new Set(renter.preferredTrains.map((t) => String(t).toUpperCase()));
    const have = getTransitLinesForListing(listing.transitInfo, listing.neighborhood || undefined).map((l) => String(l.line).toUpperCase());
    const shared = have.filter((l) => want.has(l));
    if (shared.length >= 2) score += 15;
    else if (shared.length === 1) score += 12;
  }

  const commuteTarget = renter.commuteAddress?.toLowerCase() || '';
  const bio = renter.bio?.toLowerCase() || '';
  const workInfo = `${commuteTarget} ${bio}`;
  if (commuteTarget || bio) {
    const listingHoodLower = listingHood.toLowerCase();
    const listingCity = (listing.city ?? '').toLowerCase();
    if (commuteTarget && (commuteTarget.includes(listingHoodLower) || listingHoodLower.includes(commuteTarget.split(',')[0]?.trim() ?? ''))) {
      score += 20;
    } else if (listingHood && renter.preferred_neighborhoods?.some(pn => isNearbyNeighborhood(listingHood, pn))) {
      score += 12;
    }
    if (renter.workLocation === 'wfh_fulltime') {
      score += 5;
    } else if (renter.workLocation === 'office_fulltime' && commuteTarget) {
      score += 3;
    }
    // Removed: +5 for "student / intern / hospital / law school" keywords in bio/occupation.
    // Occupation and student status are age/occupation proxies (R5, R9). workInfo kept for commute only.
    void workInfo;
  }

  if (isRoomMatch) {
    // cleanliness is stored 1..5 (the old >= 7 test was for a retired 1..10 scale and never fired)
    if (renter.cleanliness != null && (renter.cleanliness > 5 ? renter.cleanliness / 2 : renter.cleanliness) >= 4) score += 5;
    if (renter.sleepSchedule) score += 3;
    if (renter.guestPolicy) score += 2;
    const smokingVal = typeof renter.smoking === 'string' ? renter.smoking : (renter.smoking ? 'yes' : 'no');
    if (smokingVal === 'no' || smokingVal === 'never') score += 3;
    if (renter.bio && renter.bio.length > 40) score += 3;
  }

  if (renter.lastActiveAt) {
    const hoursSince = (Date.now() - new Date(renter.lastActiveAt).getTime()) / (1000 * 60 * 60);
    if (hoursSince < 24) score += 10;
    else if (hoursSince < 72) score += 6;
    else if (hoursSince < 168) score += 3;
  }

  return Math.max(0, score);
}

export async function getGroupInviteStatuses(groupId: string): Promise<{
  renterId: string;
  renterName: string;
  avatarUrl?: string;
  status: 'pending' | 'accepted' | 'declined';
  respondedAt: string | null;
}[]> {
  if (useLocalData()) {
    const data = await AsyncStorage.getItem(AGENT_INVITES_KEY);
    const invites = data ? JSON.parse(data) : [];
    return invites
      .filter((inv: any) => inv.groupId === groupId)
      .map((inv: any) => ({
        renterId: inv.renterId,
        renterName: inv.renterName || 'Unknown',
        status: inv.status || 'pending',
        respondedAt: inv.respondedAt || null,
      }));
  }

  const { data, error } = await supabase
    .from('agent_group_invites')
    .select('renter_id, status, responded_at, user:users!renter_id(display_name, avatar_url)')
    .eq('group_id', groupId)
    .order('created_at', { ascending: true });

  if (error || !data) return [];

  return data.map((inv: any) => ({
    renterId: inv.renter_id,
    renterName: displayNameOf(inv.user, 'Unknown'),
    avatarUrl: inv.user?.avatar_url,
    status: inv.status,
    respondedAt: inv.responded_at,
  }));
}

export async function addMemberToGroup(groupId: string, renterId: string, agentId: string): Promise<{ success: boolean; error?: string }> {
  if (useLocalData()) {
    const data = await AsyncStorage.getItem(AGENT_INVITES_KEY);
    const invites = data ? JSON.parse(data) : [];
    invites.push({ id: `inv_${Date.now()}`, groupId, renterId, status: 'pending', invitedBy: agentId, createdAt: new Date().toISOString() });
    await AsyncStorage.setItem(AGENT_INVITES_KEY, JSON.stringify(invites));
    return { success: true };
  }

  const { data: group, error: groupError } = await supabase.from('groups').select('group_status').eq('id', groupId).single();
  if (groupError || !group) { console.error('[agentMatchmaker] Group not found:', groupId); return { success: false, error: 'Group not found' }; }
  if (!['assembling', 'invited'].includes(group.group_status)) {
    return { success: false, error: 'Group cannot be modified in current status' };
  }

  const { error } = await supabase
    .from('agent_group_invites')
    .insert({ group_id: groupId, renter_id: renterId, status: 'pending', agent_id: agentId });

  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function removeMemberFromGroup(groupId: string, renterId: string): Promise<{ success: boolean; error?: string }> {
  if (useLocalData()) {
    const data = await AsyncStorage.getItem(AGENT_INVITES_KEY);
    const invites = data ? JSON.parse(data) : [];
    const filtered = invites.filter((inv: any) => !(inv.groupId === groupId && inv.renterId === renterId));
    await AsyncStorage.setItem(AGENT_INVITES_KEY, JSON.stringify(filtered));
    return { success: true };
  }

  const { data: group, error: groupError } = await supabase.from('groups').select('group_status').eq('id', groupId).single();
  if (groupError || !group) { console.error('[agentMatchmaker] Group not found:', groupId); return { success: false, error: 'Group not found' }; }
  if (!['assembling', 'invited'].includes(group.group_status)) {
    return { success: false, error: 'Group cannot be modified in current status' };
  }

  await supabase.from('agent_group_invites').delete().eq('group_id', groupId).eq('renter_id', renterId);
  await supabase.from('group_members').delete().eq('group_id', groupId).eq('user_id', renterId);
  return { success: true };
}

export async function changeGroupListing(groupId: string, newListingId: string): Promise<{ success: boolean; error?: string }> {
  if (useLocalData()) {
    const data = await AsyncStorage.getItem(AGENT_GROUPS_KEY);
    const groups = data ? JSON.parse(data) : [];
    const idx = groups.findIndex((g: any) => g.id === groupId);
    if (idx >= 0) { groups[idx].targetListingId = newListingId; await AsyncStorage.setItem(AGENT_GROUPS_KEY, JSON.stringify(groups)); }
    return { success: true };
  }

  const { data: group, error: groupError } = await supabase.from('groups').select('group_status').eq('id', groupId).single();
  if (groupError || !group) { console.error('[agentMatchmaker] Group not found:', groupId); return { success: false, error: 'Group not found' }; }
  if (!['assembling', 'invited', 'active'].includes(group.group_status)) {
    return { success: false, error: 'Group cannot be modified in current status' };
  }

  const { error } = await supabase.from('groups').update({ target_listing_id: newListingId }).eq('id', groupId);
  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function recordGroupFeedback(
  completionId: string,
  agentId: string,
  feedback: { stillTogether: boolean; monthsElapsed: number; satisfaction: 1 | 2 | 3 | 4 | 5; notes?: string }
): Promise<void> {
  if (useLocalData()) {
    const key = '@rhome/group_completion_feedback';
    const data = await AsyncStorage.getItem(key);
    const list = data ? JSON.parse(data) : [];
    list.push({ completionId, agentId, ...feedback, createdAt: new Date().toISOString() });
    await AsyncStorage.setItem(key, JSON.stringify(list));
    return;
  }

  await supabase.from('agent_group_completion_feedback').upsert({
    completion_id: completionId,
    agent_id: agentId,
    still_together: feedback.stillTogether,
    months_elapsed: feedback.monthsElapsed,
    satisfaction_rating: feedback.satisfaction,
    notes: feedback.notes,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'completion_id' });
}

export async function findSimilarRenters(
  targetRenter: AgentRenter,
  existingIds: string[],
  limit: number = 10
): Promise<{ renter: AgentRenter; similarityScore: number; reasons: string[] }[]> {
  if (useLocalData()) return [];

  const excludeIds = [targetRenter.id, ...existingIds];
  const { data: candidates } = await supabase
    .from('users')
    .select(`id, display_name, avatar_url, last_active_at, city, accept_agent_offers, adult_verified, profile:profiles(${PROFILE_HOST_SAFE_SELECT})`)
    .eq('role', 'renter')
    .eq('onboarding_step', 'complete')
    .eq('accept_agent_offers', true)
    .not('id', 'in', `(${excludeIds.join(',')})`)
    .gte('last_active_at', new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString())
    .limit(200);

  if (!candidates) return [];

  const scored = candidates.filter((c: any) => acceptsAgentOffers(c.accept_agent_offers)).map((c: any) => {
    const profile = Array.isArray(c.profile) ? c.profile[0] : c.profile;
    const candidate = mapToAgentRenter(c, profile);
    const similarityScore = calculatePairCompatibility(targetRenter, candidate);
    const reasons: string[] = [];

    if (candidate.sleepSchedule && candidate.sleepSchedule === targetRenter.sleepSchedule) reasons.push('Same sleep schedule');
    const smokingC = typeof candidate.smoking === 'string' ? candidate.smoking : (candidate.smoking ? 'yes' : 'no');
    const smokingT = typeof targetRenter.smoking === 'string' ? targetRenter.smoking : (targetRenter.smoking ? 'yes' : 'no');
    if (smokingC === smokingT) reasons.push('Same smoking preference');
    if (Math.abs((candidate.cleanliness ?? 5) - (targetRenter.cleanliness ?? 5)) <= 1) reasons.push('Similar cleanliness');
    if (Math.abs((candidate.budgetMax ?? 0) - (targetRenter.budgetMax ?? 0)) <= 300) reasons.push('Similar budget');
    if (candidate.guestPolicy && candidate.guestPolicy === targetRenter.guestPolicy) reasons.push('Same guest policy');
    const sharedInterests = (candidate.interests ?? []).filter((i: string) => (targetRenter.interests ?? []).includes(i));
    if (sharedInterests.length >= 2) reasons.push(`${sharedInterests.length} shared interests`);

    return { renter: candidate, similarityScore, reasons };
  });

  return scored
    .filter(s => s.similarityScore >= 60)
    .sort((a, b) => b.similarityScore - a.similarityScore)
    .slice(0, limit);
}

export interface AgentGroupCompletionWithDetails extends AgentGroupCompletion {
  groupName?: string | null;
  listingTitle?: string | null;
  listingCity?: string | null;
}

export async function getCompletedGroups(agentId: string, sinceISO?: string): Promise<AgentGroupCompletionWithDetails[]> {
  if (!agentId) return [];
  if (useLocalData()) {
    const data = await AsyncStorage.getItem(AGENT_GROUP_COMPLETIONS_KEY);
    const completions: AgentGroupCompletion[] = data ? JSON.parse(data) : [];
    return completions
      .filter(p => p.agentId === agentId && (!sinceISO || p.completedAt >= sinceISO))
      .sort((a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime());
  }

  let q = supabase
    .from('agent_group_completions')
    .select('id, agent_id, group_id, listing_id, completed_at, group:agent_groups(name), listing:properties(title, city)')
    .eq('agent_id', agentId)
    .order('completed_at', { ascending: false });
  if (sinceISO) q = q.gte('completed_at', sinceISO);

  const { data, error } = await q;
  if (error || !data) {
    if (error) console.warn('[AgentService] getCompletedGroups error:', error.message);
    return [];
  }
  return (data as any[]).map(r => {
    const g = Array.isArray(r.group) ? r.group[0] : r.group;
    const l = Array.isArray(r.listing) ? r.listing[0] : r.listing;
    return {
      id: r.id,
      agentId: r.agent_id,
      groupId: r.group_id,
      listingId: r.listing_id,
      completedAt: r.completed_at,
      groupName: g?.name ?? null,
      listingTitle: l?.title ?? null,
      listingCity: l?.city ?? null,
    } as AgentGroupCompletionWithDetails;
  });
}

export async function getRentersByIds(ids: string[]): Promise<AgentRenter[]> {
  if (ids.length === 0) return [];
  if (useLocalData()) return [];

  const { data, error } = await supabase
    .from('users')
    .select(`id, display_name, avatar_url, last_active_at, city, accept_agent_offers, adult_verified, profile:profiles(${PROFILE_HOST_SAFE_SELECT})`)
    .in('id', ids);

  if (error || !data) {
    if (error) console.warn('[AgentService] getRentersByIds error:', error.message);
    return [];
  }

  const byId = new Map<string, AgentRenter>();
  for (const u of data as any[]) {
    const p = Array.isArray(u.profile) ? u.profile[0] : u.profile;
    byId.set(u.id, mapToAgentRenter(u, p));
  }
  return ids.map(id => byId.get(id)).filter(Boolean) as AgentRenter[];
}

export interface DiscoverableRentersOpts {
  city?: string;
  budgetMin?: number;
  budgetMax?: number;
  search?: string;
  limit?: number;
  excludeIds?: string[];
}

export async function getDiscoverableRenters(
  agentId: string,
  opts: DiscoverableRentersOpts = {}
): Promise<AgentRenter[]> {
  if (useLocalData()) return [];

  const exclude = [agentId, ...(opts.excludeIds || [])].filter(Boolean);
  let query = supabase
    .from('users')
    .select(`id, display_name, avatar_url, last_active_at, city, accept_agent_offers, adult_verified, profile:profiles(${PROFILE_HOST_SAFE_SELECT})`)
    .eq('role', 'renter')
    .eq('accept_agent_offers', true)
    .gte('last_active_at', new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString())
    .limit(opts.limit ?? 60);

  if (exclude.length > 0) {
    query = query.not('id', 'in', `(${exclude.join(',')})`);
  }
  if (opts.city) query = query.ilike('city', `%${opts.city}%`);
  if (opts.search) query = query.ilike('display_name', `%${opts.search}%`);

  const { data, error } = await query;
  if (error || !data) {
    if (error) console.warn('[AgentService] getDiscoverableRenters error:', error.message);
    return [];
  }

  let mapped = data.filter((u: any) => acceptsAgentOffers(u.accept_agent_offers)).map((u: any) => {
    const p = Array.isArray(u.profile) ? u.profile[0] : u.profile;
    return mapToAgentRenter(u, p);
  });

  if (opts.budgetMin != null) mapped = mapped.filter(r => (r.budgetMax ?? 0) >= (opts.budgetMin as number));
  if (opts.budgetMax != null) mapped = mapped.filter(r => (r.budgetMin ?? 0) <= (opts.budgetMax as number));

  return mapped;
}

/** Pet fields for an AgentRenter from a profiles row (has_pets / pet_kinds / pets_okay, legacy pets text as fallback). Never the allergy. */
export function agentPetFields(p: any): Pick<AgentRenter, 'pets' | 'hasPets' | 'petFacts' | 'petsOkay'> {
  const facts = petFactsFromRow(p ?? {});
  const safe: PetFacts = { ...facts, allergy: undefined };
  return { pets: hasPet(safe), hasPets: hasPet(safe), petFacts: safe, petsOkay: safe.okay };
}

export function mapToAgentRenter(user: any, profile: any): AgentRenter {
  const p = Array.isArray(profile) ? (profile[0] ?? null) : (profile ?? null);
  return {
    id: user.id,
    name: displayNameOf(user, 'Unknown'),
    adultVerified: user.adult_verified === true,
    workHours: p?.work_hours,
    wfhDays: p?.wfh_days ?? undefined,
    photos: p?.photos || (user.avatar_url ? [user.avatar_url] : []),
    city: user.city,
    neighborhood: p?.neighborhood || user.neighborhood,
    preferred_neighborhoods: p?.preferred_neighborhoods || [],
    budgetMin: p?.budget_per_person_min ?? (p?.budget_max ? p.budget_max * 0.8 : undefined),
    budgetMax: p?.budget_per_person_max ?? p?.budget_max,
    moveInDate: p?.move_in_date,
    cleanliness: p?.cleanliness,
    sleepSchedule: p?.sleep_schedule,
    smoking: p?.smoking,
    // Pets bug fix: read the draft-170 fields (legacy 'have_pets' / 'has_dogs' text as fallback). 'yes' was never a stored value.
    ...agentPetFields(p),
    budgetNoLimit: budgetAnswerOf(p)?.kind === 'no_limit',
    leaseDuration: p?.lease_duration ?? undefined,
    leaseFlexible: typeof p?.lease_flexible === 'boolean' ? p.lease_flexible : null,
    homeDuringDay: typeof p?.home_during_day === 'boolean' ? p.home_during_day : null,
    listingTypePreference: p?.listing_type_preference ?? undefined,
    apartmentSearchType: p?.apartment_search_type ?? user?.apartment_search_type ?? undefined,
    interests: p?.interests || p?.interest_tags || [],
    roomType: p?.room_type,
    bio: p?.bio || user.bio,
    acceptAgentOffers: acceptsAgentOffers(user.accept_agent_offers),
    guestPolicy: p?.guest_policy ?? p?.guests,
    noiseTolerance: p?.noise_tolerance,
    workLocation: p?.work_location,
    commuteAddress: undefined, // commute address is private (self-only); never exposed to hosts/agents
    preferredTrains: Array.isArray(p?.preferred_trains) ? p.preferred_trains : undefined,
    lastActiveAt: user.last_active_at,
  };
}
