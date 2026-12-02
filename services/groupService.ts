import { supabase } from '../lib/supabase';
import { withRetry } from '../utils/retry';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { GroupType, GroupMember } from '../types/models';
import { isWithinActivityCutoff, getRecencyMultiplier } from '../utils/activityDecay';
import { shouldLoadMockData } from '../utils/dataUtils';
import { withTimeout } from '../utils/asyncHelpers';
import { validateAndSanitize } from '../utils/inputValidation';

interface SupabaseGroupMessageRow {
  id: string;
  group_id: string;
  sender_id: string;
  content: string;
  created_at: string;
  read?: boolean;
}

interface SupabaseUserRef {
  id: string;
  full_name?: string;
  avatar_url?: string;
}

interface GroupWithListing {
  listings?: { bedrooms?: number };
  [key: string]: unknown;
}

export interface GroupData {
  name: string;
  description?: string;
  city?: string;
  state?: string;
  max_members?: number;
  budget_min?: number;
  budget_max?: number;
  move_in_date?: string;
  photo_url?: string;
  type?: GroupType;
  listing_id?: string;
  host_id?: string;
  listing_address?: string;
  is_archived?: boolean;
  is_visible_to_hosts?: boolean;
  address_revealed?: boolean;
  inquiry_status?: 'pending' | 'accepted' | 'declined';
}

export async function getGroups(city?: string, type?: GroupType) {
  let query = supabase
    .from('groups')
    .select(`
      *,
      members:group_members(user_id, role, status)
    `)
    .order('created_at', { ascending: false });

  if (city) query = query.eq('city', city);

  let { data, error } = await query;

  if (error && error.message?.includes('column') && error.message?.includes('type')) {
    const fallbackQuery = supabase
      .from('groups')
      .select(`
        *,
        members:group_members(user_id, role, status)
      `)
      .order('created_at', { ascending: false });
    if (city) fallbackQuery.eq('city', city);
    const fallback = await fallbackQuery;
    data = fallback.data;
    error = fallback.error;
  }

  if (error) {
    console.error('[getGroups] Query error:', error.message);
    throw error;
  }

  let groups = data || [];
  if (type) {
    groups = groups.filter((g: any) => g.type === type);
  }
  return groups
    .filter((g: any) => isWithinActivityCutoff(g.updated_at || g.created_at))
    .sort((a: any, b: any) => {
      const scoreA = getRecencyMultiplier(a.updated_at || a.created_at);
      const scoreB = getRecencyMultiplier(b.updated_at || b.created_at);
      return scoreB - scoreA;
    });
}

export async function getGroup(id: string) {
  const { data, error } = await withRetry(() =>
    supabase
      .from('groups')
      .select(`
        *,
        members:group_members(*, user:users!group_members_user_id_fkey(id, full_name, avatar_url, age, occupation)),
        creator:users!created_by(id, full_name, avatar_url)
      `)
      .eq('id', id)
      .single()
  );

  if (error) throw error;
  return data;
}

export async function getGroupDetails(userId: string, groupId: string) {
  const { data, error } = await supabase
    .from('groups')
    .select(`
      *,
      members:group_members(
        user_id, role, status,
        user:users!group_members_user_id_fkey(id, full_name, avatar_url, age, role)
      ),
      listing:listings!groups_listing_id_fkey(id, title, address, city, state, rent, bedrooms, photos, is_active)
    `)
    .eq('id', groupId)
    .single();

  if (error) throw error;

  const members = (data.members || [])
    .filter((m: any) => m.status === 'active')
    .map((m: any) => ({
      id: m.user_id || m.user?.id,
      name: m.user?.full_name || 'Unknown',
      photo: m.user?.avatar_url || null,
      age: m.user?.age || null,
      role: m.user?.role || m.role || 'renter',
      isAdmin: m.role === 'admin',
      isHost: m.is_host || false,
      isCouple: m.is_couple || false,
      partnerUserId: m.partner_user_id || null,
    }));

  const listing = data.listing;

  return {
    id: data.id,
    name: data.name,
    description: data.description || '',
    type: data.type || 'roommate',
    adminId: data.created_by || members.find((m: any) => m.isAdmin)?.id,
    members,
    memberCount: members.length,
    memberLimit: listing ? (listing.bedrooms || 1) + 1 : (data.max_members || 4),
    linkedListing: listing ? {
      id: listing.id,
      title: listing.title,
      address: listing.address,
      city: listing.city,
      state: listing.state,
      rent: listing.rent,
      bedrooms: listing.bedrooms,
      photos: listing.photos || [],
      status: listing.is_active === false ? 'inactive' : 'active',
    } : null,
    discoverable: data.is_discoverable || false,
    visibleToHosts: data.is_visible_to_hosts !== false,
    minBudget: data.budget_min || null,
    targetNeighborhood: data.city || null,
    createdAt: data.created_at,
  };
}

export async function getMyGroups(userId: string, type?: GroupType) {
  const uid = userId;
  if (!uid) return [];

  const { data: memberships, error: memberError } = await supabase
    .from('group_members')
    .select('group_id')
    .eq('user_id', uid)
    .eq('status', 'active');

  if (memberError) {
    console.error('[getMyGroups] Membership query error:', memberError);
    throw memberError;
  }

  if (!memberships || memberships.length === 0) return [];

  const groupIds = memberships.map(m => m.group_id);

  let query = supabase
    .from('groups')
    .select(`
      *,
      members:group_members(user_id, role, status),
      listing:listings!groups_listing_id_fkey(id, title, photos, rent)
    `)
    .in('id', groupIds);

  if (type) query = query.eq('type', type);

  const { data, error } = await query;
  if (error) {
    console.error('[getMyGroups] Groups query error:', error.message);
    throw error;
  }
  return data || [];
}

export async function getMyRoommateGroups(userId: string) {
  return getMyGroups(userId, 'roommate');
}

export async function getMyInquiryGroups(userId: string) {
  return getMyGroups(userId, 'listing_inquiry');
}

async function checkEmailVerifiedForGroups() {
  const { data: { user: authUser } } = await supabase.auth.getUser();
  if (authUser && !authUser.email_confirmed_at) {
    throw new Error('Please verify your email to create or join groups.');
  }
}

export async function createGroup(userId: string, group: GroupData) {
  if (!userId) throw new Error('Not authenticated');

  await checkEmailVerifiedForGroups();

  const ALLOWED_GROUP_FIELDS = [
    'name', 'description', 'city', 'state', 'max_members', 'budget_min', 'budget_max',
    'move_in_date', 'photo_url', 'type', 'listing_id', 'host_id', 'listing_address',
    'is_archived', 'is_visible_to_hosts', 'address_revealed', 'inquiry_status',
  ];
  const GROUP_RULES: Record<string, { required?: boolean; maxLength?: number; allowedValues?: string[] }> = {
    name: { required: true, maxLength: 100 },
    description: { maxLength: 500 },
    max_members: { allowedValues: [2, 3, 4, 5, 6] },
  };
  const g: any = validateAndSanitize(group as unknown as Record<string, unknown>, ALLOWED_GROUP_FIELDS, GROUP_RULES);

  // Server-side RPC creates the group and the creator's admin membership in one transaction.
  const { data, error } = await supabase.rpc('create_group', {
    p_name: g.name,
    p_description: g.description ?? null,
    p_city: g.city ?? null,
    p_state: g.state ?? null,
    p_max_members: g.max_members ?? 4,
    p_budget_min: g.budget_min ?? null,
    p_budget_max: g.budget_max ?? null,
    p_move_in_date: g.move_in_date || null,
    p_photo_url: g.photo_url ?? null,
    p_is_visible_to_hosts: g.is_visible_to_hosts ?? true,
  });
  if (error) throw new Error(error.message);
  return data as any;
}

export async function createListingInquiryGroup(
  userId: string,
  listingId: string,
  hostId: string,
  listingAddress: string,
  sourceGroupId: string | null,
  groupName: string
) {
  try {
    if (!userId) throw new Error('Not authenticated');

    let effectiveHostId = hostId;
    let hostType: 'individual' | 'company' | 'agent' = 'individual';
    try {
      const { data: listing } = await supabase
        .from('listings')
        .select('assigned_agent_id, host_type')
        .eq('id', listingId)
        .single();
      if (listing?.assigned_agent_id) {
        effectiveHostId = listing.assigned_agent_id;
        hostType = 'agent';
      } else if (listing?.host_type) {
        hostType = listing.host_type;
      }
    } catch (e) { console.warn('[groupService] Agent lookup failed:', e); }

    if (hostType === 'individual') {
      try {
        const { data: hostUser } = await supabase
          .from('users')
          .select('host_type')
          .eq('id', effectiveHostId)
          .single();
        if (hostUser?.host_type) {
          hostType = hostUser.host_type;
        }
      } catch (err) { console.error('[groupService] Error:', err); }
    }

    let renterIds: string[] = [];

    if (sourceGroupId) {
      const { data: sourceMembers } = await supabase
        .from('group_members')
        .select('user_id')
        .eq('group_id', sourceGroupId)
        .eq('status', 'active');

      renterIds = (sourceMembers || []).map(m => m.user_id);
    } else {
      renterIds = [userId];
    }

    const { data: group, error } = await supabase
      .from('groups')
      .insert({
        name: groupName,
        type: 'listing_inquiry',
        listing_id: listingId,
        host_id: effectiveHostId,
        host_type: hostType,
        listing_address: listingAddress,
        source_group_id: sourceGroupId,
        created_by: userId,
        is_archived: false,
      })
      .select()
      .single();

    if (error) throw error;

    const memberInserts = renterIds.map(uid => ({
      group_id: group.id,
      user_id: uid,
      role: 'member',
      status: 'active',
    }));

    memberInserts.push({
      group_id: group.id,
      user_id: effectiveHostId,
      role: 'host',
      status: 'active',
    });

    const { error: insertError } = await supabase.from('group_members').insert(memberInserts);
    if (insertError) { console.error('[groupService] Insert failed:', insertError); throw insertError; }

    return group;
  } catch (supaError) {
    console.warn('[groupService] Supabase createListingInquiryGroup failed, using local fallback:', supaError);
    const { StorageService } = await import('../utils/storage');
    let fallbackHostId = hostId;
    let fallbackHostType: 'individual' | 'company' | 'agent' = 'individual';
    try {
      const listings = await StorageService.getListings();
      const listing = listings.find((l: any) => l.id === listingId);
      if (listing?.assigned_agent_id) {
        fallbackHostId = listing.assigned_agent_id;
        fallbackHostType = 'agent';
      } else if (listing?.host_type) {
        fallbackHostType = listing.host_type;
      }
    } catch (e) { console.warn('[groupService] Fallback listing lookup failed:', e); }
    const localGroup = {
      id: `local-inquiry-${Date.now()}`,
      name: groupName,
      type: 'listing_inquiry' as const,
      listing_id: listingId,
      host_id: fallbackHostId,
      host_type: fallbackHostType,
      listing_address: listingAddress,
      source_group_id: sourceGroupId,
      created_by: 'local',
      is_archived: false,
      created_at: new Date().toISOString(),
      members: [],
      inquiry_status: 'pending',
    };
    const existingGroups = await StorageService.getGroups();
    existingGroups.push(localGroup as unknown as typeof existingGroups[0]);
    await StorageService.setGroups(existingGroups);
    return localGroup;
  }
}

/**
 * Direct member inserts are blocked by RLS (group_members has no client INSERT grant). People join
 * through an invite code (joinGroupByCode), an accepted invite (respondToInvite) or an open group
 * (joinGroup). Kept so legacy callers get a clear message instead of an RLS error.
 */
export async function addMemberToGroup(
  _groupId: string,
  _userId: string,
  _userRole: 'renter' | 'host' = 'renter',
  _options?: { isCouple?: boolean; partnerUserId?: string }
): Promise<never> {
  throw new Error('Members join a group with an invite link or code. Share the invite from the group page.');
}

export async function updateMemberCouple(
  groupId: string,
  userId: string,
  isCouple: boolean,
  partnerUserId?: string
) {
  const updateData: any = {};
  if (isCouple) {
    updateData.is_couple = true;
    if (partnerUserId) updateData.partner_user_id = partnerUserId;
  } else {
    updateData.is_couple = false;
    updateData.partner_user_id = null;
  }
  const { data, error } = await supabase
    .from('group_members')
    .update(updateData)
    .eq('group_id', groupId)
    .eq('user_id', userId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateGroup(id: string, updates: Partial<GroupData>) {
  const ALLOWED_UPDATE_FIELDS = [
    'name', 'description', 'city', 'state', 'max_members', 'budget_min', 'budget_max',
    'move_in_date', 'photo_url', 'is_archived', 'is_visible_to_hosts',
    'address_revealed', 'inquiry_status',
  ];
  const UPDATE_RULES: Record<string, { maxLength?: number }> = {
    name: { maxLength: 100 },
    description: { maxLength: 500 },
  };
  const sanitizedUpdates = validateAndSanitize(updates as unknown as Record<string, unknown>, ALLOWED_UPDATE_FIELDS, UPDATE_RULES);

  const { data, error } = await supabase
    .from('groups')
    .update(sanitizedUpdates)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function joinGroup(userId: string, groupId: string) {
  if (!userId) throw new Error('Not authenticated');

  await checkEmailVerifiedForGroups();

  // Open (discoverable) groups only; private groups need an invite code.
  const { data, error } = await supabase.rpc('join_open_group', { p_group_id: groupId });
  if (error) throw new Error(error.message);
  return data as any;
}

export async function leaveGroup(userId: string, groupId: string): Promise<'deleted' | 'left'> {
  if (!userId) throw new Error('Not authenticated');

  // 'PROMOTE_REQUIRED' = the admin must hand over admin before leaving a group that still has members.
  const { data, error } = await supabase.rpc('leave_group', { p_group_id: groupId });
  if (error) throw new Error(error.message);
  return data === 'deleted' ? 'deleted' : 'left';
}

export async function archiveGroup(groupId: string) {
  const { data, error } = await supabase
    .from('groups')
    .update({ is_archived: true })
    .eq('id', groupId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteGroup(id: string) {
  const { error } = await supabase
    .from('groups')
    .delete()
    .eq('id', id);

  if (error) throw error;
}

export function mapGroupMember(row: any): GroupMember {
  return {
    id: row.id,
    groupId: row.group_id,
    userId: row.user_id,
    role: row.role || 'member',
    isHost: row.is_host || false,
    isCouple: row.is_couple || false,
    partnerUserId: row.partner_user_id || undefined,
    status: row.status || 'active',
    joinedAt: row.joined_at || row.created_at,
    user: row.user,
  };
}

export async function acceptInquiry(groupId: string, hostUserId: string) {
  const { data: group } = await supabase
    .from('groups')
    .select('host_id, type, inquiry_status')
    .eq('id', groupId)
    .single();
  if (!group || group.host_id !== hostUserId) throw new Error('Only the host can accept inquiries');
  if (group.type !== 'listing_inquiry') throw new Error('Not an inquiry group');
  if (group.inquiry_status !== 'pending') throw new Error('Inquiry already resolved');

  const { data, error } = await supabase
    .from('groups')
    .update({
      inquiry_status: 'accepted',
      address_revealed: true,
    })
    .eq('id', groupId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function declineInquiry(groupId: string, hostUserId: string) {
  const { data: group } = await supabase
    .from('groups')
    .select('host_id, type, inquiry_status')
    .eq('id', groupId)
    .single();
  if (!group || group.host_id !== hostUserId) throw new Error('Only the host can decline inquiries');
  if (group.type !== 'listing_inquiry') throw new Error('Not an inquiry group');
  if (group.inquiry_status !== 'pending') throw new Error('Inquiry already resolved');

  const { data, error } = await supabase
    .from('groups')
    .update({
      inquiry_status: 'declined',
    })
    .eq('id', groupId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function getInquiryStatus(groupId: string): Promise<{ inquiryStatus: string; addressRevealed: boolean }> {
  const { data } = await supabase
    .from('groups')
    .select('inquiry_status, address_revealed')
    .eq('id', groupId)
    .single();
  return {
    inquiryStatus: data?.inquiry_status ?? 'pending',
    addressRevealed: data?.address_revealed ?? false,
  };
}

export async function getGroupMembers(groupId: string): Promise<GroupMember[]> {
  const { data, error } = await supabase
    .from('group_members')
    .select(`
      *,
      user:users!group_members_user_id_fkey(id, full_name, avatar_url, age, occupation, role)
    `)
    .eq('group_id', groupId)
    .eq('status', 'active')
    .order('joined_at', { ascending: true });

  if (error) throw error;
  return (data || []).map(mapGroupMember);
}

export interface GroupMessage {
  id: string;
  groupId: string;
  senderId: string;
  senderName: string;
  senderPhoto?: string;
  content: string;
  createdAt: string;
}

export async function getGroupMessages(groupId: string, options?: { limit?: number; beforeCursor?: string }): Promise<GroupMessage[]> {
  const pageLimit = options?.limit || 50;
  let query = supabase
    .from('group_messages')
    .select(`
      id, group_id, sender_id, content, created_at,
      users ( full_name, avatar_url )
    `)
    .eq('group_id', groupId)
    .order('created_at', { ascending: true })
    .limit(pageLimit);

  if (options?.beforeCursor) {
    query = query.lt('created_at', options.beforeCursor);
  }

  const { data, error } = await query;
  if (error) throw error;

  return (data || []).map((msg: any) => ({
    id: msg.id,
    groupId: msg.group_id,
    senderId: msg.sender_id,
    senderName: msg.users?.full_name || 'Unknown',
    senderPhoto: msg.users?.avatar_url,
    content: msg.content,
    createdAt: msg.created_at,
  }));
}

export async function sendGroupMessage(userId: string, groupId: string, content: string, messageType?: string, metadata?: any): Promise<void> {
  if (!userId) throw new Error('Not authenticated');

  const row: any = {
    group_id: groupId,
    sender_id: userId,
    content,
  };
  if (messageType) row.message_type = messageType;
  if (metadata) row.metadata = metadata;

  const { error } = await supabase.from('group_messages').insert(row);
  if (error) throw error;
}

export function subscribeToGroupMessages(
  groupId: string,
  onMessage: (msg: GroupMessage) => void
) {
  return supabase
    .channel(`group-messages-${groupId}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'group_messages', filter: `group_id=eq.${groupId}` },
      async (payload) => {
        const msg = payload.new as SupabaseGroupMessageRow;
        const { data: senderData } = await supabase
          .from('users')
          .select('full_name, avatar_url')
          .eq('id', msg.sender_id)
          .single();

        onMessage({
          id: msg.id,
          groupId: msg.group_id,
          senderId: msg.sender_id,
          senderName: senderData?.full_name || 'Unknown',
          senderPhoto: senderData?.avatar_url,
          content: msg.content,
          createdAt: msg.created_at,
        });
      }
    )
    .subscribe();
}

export function getGroupLimit(plan: string): number {
  const limits: Record<string, number> = {
    basic: 1,
    plus: 3,
    elite: 10,
    starter: 1,
    pro: 3,
    business: 999,
  };
  return limits[plan] || 1;
}

export function getMemberLimit(plan: string, linkedListingBedrooms?: number | null): number {
  if (linkedListingBedrooms != null && linkedListingBedrooms > 0) {
    return linkedListingBedrooms + 1;
  }
  const limits: Record<string, number> = {
    basic: 3,
    plus: 5,
    elite: 6,
    starter: 4,
    pro: 6,
    business: 6,
  };
  return limits[plan] || 3;
}

// ─── METHOD A: Invite from Matches ───────────────────────────────────────────

export async function getInvitableMates(userId: string, groupId: string): Promise<{
  id: string;
  name: string;
  photo?: string;
  alreadyInGroup: boolean;
  alreadyInvited: boolean;
}[]> {
  if (!userId) return [];

  const { data: conversations } = await supabase
    .from('conversations')
    .select('participant_ids')
    .contains('participant_ids', [userId]);

  if (!conversations?.length) return [];

  const userIds = [...new Set(
    conversations.flatMap((c: any) => c.participant_ids)
  )].filter(id => id !== userId);

  if (!userIds.length) return [];

  const { data: profiles } = await supabase
    .from('users')
    .select('id, full_name, avatar_url')
    .in('id', userIds);

  const { data: members } = await supabase
    .from('group_members')
    .select('user_id')
    .eq('group_id', groupId);

  const { data: pendingInvites } = await supabase
    .from('group_invites')
    .select('invitee_id')
    .eq('group_id', groupId)
    .eq('status', 'pending');

  const memberIds = new Set((members || []).map((m: any) => m.user_id));
  const invitedIds = new Set((pendingInvites || []).map((i: any) => i.invitee_id));

  return (profiles || []).map((p: any) => ({
    id: p.id,
    name: p.full_name || 'Unknown',
    photo: p.avatar_url,
    alreadyInGroup: memberIds.has(p.id),
    alreadyInvited: invitedIds.has(p.id),
  }));
}

export async function sendGroupInvite(userId: string, groupId: string, invitedUserId: string): Promise<void> {
  if (!userId) throw new Error('Not authenticated');

  const { data: group } = await supabase
    .from('groups')
    .select('max_members')
    .eq('id', groupId)
    .single();

  const { count } = await supabase
    .from('group_members')
    .select('id', { count: 'exact', head: true })
    .eq('group_id', groupId)
    .eq('status', 'active');

  const limit = (group as any)?.max_members ?? 4;
  if ((count || 0) >= limit) throw new Error(`This group has reached its member limit of ${limit}.`);

  // RLS: only active members can invite (inviter_id must be you).
  const { error } = await supabase.from('group_invites').insert({
    group_id: groupId,
    inviter_id: userId,
    invitee_id: invitedUserId,
    status: 'pending',
  });
  if (error && error.code !== '23505') throw new Error(error.message);
}

export async function respondToInvite(
  userId: string,
  inviteId: string,
  response: 'accepted' | 'declined'
): Promise<void> {
  if (!userId) throw new Error('Not authenticated');
  const { error } = await supabase.rpc('respond_to_group_invite', { p_invite_id: inviteId, p_accept: response === 'accepted' });
  if (error) throw new Error(error.message);
}

export async function getMyPendingInvites(userId: string): Promise<{
  id: string;
  groupId: string;
  groupName: string;
  invitedByName: string;
  listingTitle?: string;
  createdAt: string;
}[]> {
  if (!userId) return [];

  const { data, error } = await supabase
    .from('group_invites')
    .select('id, created_at, group_id, inviter_id, groups ( name, listing:listings!groups_listing_id_fkey ( title ) )')
    .eq('invitee_id', userId)
    .eq('status', 'pending');

  if (error) throw error;

  const inviterIds = [...new Set((data || []).map((r: any) => r.inviter_id).filter(Boolean))];
  const names = new Map<string, string>();
  if (inviterIds.length) {
    const { data: users } = await supabase.from('users').select('id, full_name, first_name').in('id', inviterIds);
    (users || []).forEach((u: any) => names.set(u.id, u.full_name || u.first_name || ''));
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    groupId: row.group_id,
    groupName: row.groups?.name || 'Unknown Group',
    invitedByName: names.get(row.inviter_id) || 'Someone',
    listingTitle: row.groups?.listing?.title,
    createdAt: row.created_at,
  }));
}

export async function getMyPendingCompanyInvites(userId: string): Promise<{
  id: string;
  listingId: string;
  groupId: string;
  groupName: string;
  matchScore: number;
  aiReason?: string;
  address?: string;
  neighborhood?: string;
  price?: number;
  bedrooms?: number;
  companyName?: string;
}[]> {
  if (!userId) return [];

  const { data: memberRows } = await supabase
    .from('group_members')
    .select('group_id')
    .eq('user_id', userId);

  const groupIds = (memberRows || []).map((r: any) => r.group_id);
  if (groupIds.length === 0) return [];

  const { data, error } = await supabase
    .from('company_group_invites')
    .select(`
      id, listing_id, group_id, match_score, ai_reason, status,
      listing:listings(address, neighborhood, rent, bedrooms),
      group:groups(name),
      host:users!company_group_invites_company_host_id_fkey(full_name, company_name)
    `)
    .in('group_id', groupIds)
    .eq('status', 'pending');

  if (error) throw error;

  return (data || []).map((row: any) => ({
    id: row.id,
    listingId: row.listing_id,
    groupId: row.group_id,
    groupName: row.group?.name || 'Your Group',
    matchScore: row.match_score || 0,
    aiReason: row.ai_reason,
    address: row.listing?.address,
    neighborhood: row.listing?.neighborhood,
    price: row.listing?.rent || 0,
    bedrooms: row.listing?.bedrooms,
    companyName: row.host?.company_name || row.host?.full_name || 'A property manager',
  }));
}

// ─── METHOD C: Shareable Invite Code ─────────────────────────────────────────

function generateInviteCode(): string {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

async function manageInviteCode(groupId: string, action: 'get' | 'regenerate' | 'disable'): Promise<{ code: string | null; enabled: boolean }> {
  const { data, error } = await supabase.rpc('manage_group_invite_code', { p_group_id: groupId, p_action: action });
  if (error) throw new Error(error.message);
  return data as any;
}

export async function getInviteCode(groupId: string): Promise<string> {
  const r = await manageInviteCode(groupId, 'get');
  if (!r.code) throw new Error(r.enabled === false ? 'The invite link is turned off. Create a new one to turn it back on.' : 'Could not get an invite code.');
  return r.code;
}

export async function regenerateInviteCode(groupId: string): Promise<string> {
  const r = await manageInviteCode(groupId, 'regenerate');
  if (!r.code) throw new Error('Could not create a new invite code.');
  return r.code;
}

export async function disableInviteCode(groupId: string): Promise<void> {
  await manageInviteCode(groupId, 'disable');
}

export async function joinGroupByCode(userId: string, code: string): Promise<{ groupId: string; groupName: string }> {
  if (!userId) throw new Error('Not authenticated');
  await checkEmailVerifiedForGroups();

  const { data, error } = await supabase.rpc('join_group_by_code', { p_code: code });
  if (error) throw new Error(error.message);
  return { groupId: (data as any).group_id, groupName: (data as any).group_name };
}

// ─── METHOD D: Host Invites from Listing Interest ────────────────────────────

export async function getRentersInterestedInListing(userId: string, listingId: string): Promise<{
  id: string;
  name: string;
  photo?: string;
  interestedAt: string;
}[]> {
  if (!userId) return [];

  const { data, error } = await supabase
    .from('interest_cards')
    .select(`
      created_at,
      renter:users!renter_id ( id, full_name, avatar_url )
    `)
    .eq('listing_id', listingId)
    .order('created_at', { ascending: false });

  if (error) throw error;

  return (data || []).map((row: any) => ({
    id: row.renter?.id,
    name: row.renter?.full_name || 'Unknown',
    photo: row.renter?.avatar_url,
    interestedAt: row.created_at,
  })).filter((r: any) => r.id);
}

// ─── HELPER ──────────────────────────────────────────────────────────────────

async function getUserPlan(userId: string): Promise<string> {
  const { data } = await supabase
    .from('subscriptions')
    .select('plan')
    .eq('user_id', userId)
    .maybeSingle();
  return data?.plan || 'basic';
}

export async function getGroupWithListing(groupId: string) {
  const { data, error } = await supabase
    .from('groups')
    .select(`
      *,
      members:group_members(user_id),
      listing:listings!groups_listing_id_fkey(id, title, address, city, state, rent, photos)
    `)
    .eq('id', groupId)
    .single();

  if (error) throw error;
  return data;
}

export async function linkListingToGroup(
  groupId: string,
  listingId: string | null
): Promise<void> {
  const { error } = await supabase
    .from('groups')
    .update({ listing_id: listingId, updated_at: new Date().toISOString() })
    .eq('id', groupId);
  if (error) throw error;
}

export async function promoteMember(callerUserId: string, groupId: string, userId: string): Promise<void> {
  if (!callerUserId) throw new Error('Not authenticated');
  const { error } = await supabase.rpc('promote_group_member', { p_group_id: groupId, p_user_id: userId });
  if (error) throw new Error(error.message);
}

export async function removeMember(userId: string, groupId: string, targetUserId: string): Promise<void> {
  if (!userId) throw new Error('Not authenticated');
  if (targetUserId === userId) throw new Error('Use Leave Group to remove yourself.');
  const { error } = await supabase.rpc('remove_group_member', { p_group_id: groupId, p_user_id: targetUserId });
  if (error) throw new Error(error.message);
}

export async function setGroupDiscoverable(groupId: string, discoverable: boolean): Promise<void> {
  const { error } = await supabase
    .from('groups')
    .update({ is_discoverable: discoverable })
    .eq('id', groupId);
  if (error) throw error;
}

export async function getDiscoverableGroupsForListing(listingId: string): Promise<{
  id: string;
  name: string;
  memberCount: number;
}[]> {
  const { data, error } = await supabase
    .from('groups')
    .select('id, name, group_members ( count )')
    .eq('listing_id', listingId)
    .eq('is_discoverable', true);

  if (error) return [];

  return (data || []).map((g: any) => ({
    id: g.id,
    name: g.name,
    memberCount: g.group_members?.[0]?.count || 0,
  }));
}

export async function requestToJoinGroup(userId: string, groupId: string): Promise<void> {
  if (!userId) throw new Error('Not authenticated');
  // Join requests are not part of the private beta (the live group_join_requests table belongs to the
  // pre-formed / Pi group flow). Open groups can be joined directly, private groups by invite code.
  throw new Error('Requesting to join is not available in the beta yet. Ask a member for an invite link.');
}

export async function getJoinRequests(_groupId: string): Promise<{
  id: string;
  userId: string;
  name: string;
  photo?: string;
  requestedAt: string;
}[]> {
  return [];
}

export async function respondToJoinRequest(
  _userId: string,
  _requestId: string,
  _groupId: string,
  _response: 'approved' | 'declined'
): Promise<void> {
  throw new Error('Join requests are not available in the beta yet.');
}

export async function likeGroup(userId: string, groupId: string): Promise<void> {
  if (!userId) throw new Error('Not authenticated');
  const { error } = await supabase
    .from('group_likes')
    .upsert({ group_id: groupId, user_id: userId }, { onConflict: 'group_id,user_id', ignoreDuplicates: true });
  if (error) throw new Error(error.message);
}

export async function unlikeGroupLike(userId: string, groupId: string): Promise<void> {
  if (!userId) throw new Error('Not authenticated');
  const { error } = await supabase
    .from('group_likes')
    .delete()
    .eq('group_id', groupId)
    .eq('user_id', userId);
  if (error) throw error;
}

export async function getLikedGroups(userId: string): Promise<{
  groupId: string;
  mutualInterest: boolean;
  canRequestToJoin: boolean;
}[]> {
  if (!userId) return [];
  const { data, error } = await supabase
    .from('group_likes')
    .select('group_id, admin_liked_back, dismissed')
    .eq('user_id', userId)
    .eq('dismissed', false);
  if (error) throw error;
  return (data || []).map((r: any) => ({
    groupId: r.group_id,
    mutualInterest: r.admin_liked_back,
    canRequestToJoin: r.admin_liked_back,
  }));
}

export async function getGroupLikers(groupId: string): Promise<any[]> {
  const { data, error } = await supabase
    .from('group_likes')
    .select(`
      id, user_id, admin_liked_back, created_at,
      user:users!group_likes_user_id_fkey(full_name, age, bio, avatar_url, zodiac_sign, gender, occupation, identity_verified)
    `)
    .eq('group_id', groupId)
    .eq('dismissed', false)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map((r: any) => ({
    likeId: r.id,
    userId: r.user_id,
    name: r.user?.full_name || 'Unknown',
    age: r.user?.age ?? 0,
    bio: r.user?.bio ?? '',
    avatarUrl: r.user?.avatar_url ?? null,
    zodiacSign: r.user?.zodiac_sign ?? '',
    gender: r.user?.gender ?? '',
    verified: r.user?.identity_verified ?? false,
    occupation: r.user?.occupation ?? '',
    likedAt: r.created_at,
    adminLikedBack: r.admin_liked_back,
  }));
}

export async function adminLikeBack(groupId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('group_likes')
    .update({ admin_liked_back: true, liked_back_at: new Date().toISOString() })
    .eq('group_id', groupId)
    .eq('user_id', userId);
  if (error) throw error;
}

export async function dismissGroupLiker(groupId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('group_likes')
    .update({ dismissed: true })
    .eq('group_id', groupId)
    .eq('user_id', userId);
  if (error) throw error;
}

export async function getGroupLikeCount(groupId: string): Promise<number> {
  const { count } = await supabase
    .from('group_likes')
    .select('id', { count: 'exact', head: true })
    .eq('group_id', groupId)
    .eq('admin_liked_back', false)
    .eq('dismissed', false);
  return count ?? 0;
}

export async function checkMutualInterest(userId: string, groupId: string): Promise<boolean> {
  if (!userId) return false;
  const { data } = await supabase
    .from('group_likes')
    .select('admin_liked_back')
    .eq('group_id', groupId)
    .eq('user_id', userId)
    .maybeSingle();
  return data?.admin_liked_back ?? false;
}

function generateGroupInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

export interface GroupInviteInput {
  email?: string;
  phone?: string;
  isCouple?: boolean;
}

export async function sendGroupInvites(groupId: string, invites: GroupInviteInput[]): Promise<void> {
  const rows = invites.map(inv => ({
    group_id: groupId,
    invite_email: inv.email || null,
    invite_phone: inv.phone || null,
    invite_code: generateGroupInviteCode(),
    delivery_method: inv.email ? 'email' : 'sms',
    delivery_status: 'pending',
    status: 'pending',
  }));
  const { error } = await supabase.from('group_invites').insert(rows);
  if (error) throw error;

  for (const row of rows) {
    try {
      await withTimeout(
    supabase.functions.invoke('send-group-invite', {
        body: {
          groupId,
          inviteCode: row.invite_code,
          email: row.invite_email,
          phone: row.invite_phone,
          isCouple: row.is_couple,
        },
      }),
    30000,
    'send-group-invite'
  );
    } catch (e) {
      console.warn('[sendGroupInvites] Edge function failed for invite:', e);
    }
  }
}

export async function getPendingInvitesForGroup(groupId: string) {
  const { data, error } = await supabase
    .from('group_invites')
    .select('*')
    .eq('group_id', groupId)
    .eq('status', 'pending')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function resendGroupInvite(inviteId: string): Promise<void> {
  const { data: invite, error } = await supabase
    .from('group_invites')
    .select('*')
    .eq('id', inviteId)
    .single();
  if (error || !invite) throw error || new Error('Invite not found');

  await withTimeout(
    supabase.functions.invoke('send-group-invite', {
    body: {
      groupId: invite.group_id,
      inviteCode: invite.invite_code,
      email: invite.invite_email,
      phone: invite.invite_phone,
      isCouple: invite.is_couple,
    },
  }),
    30000,
    'send-group-invite'
  );

  await supabase
    .from('group_invites')
    .update({ delivery_status: 'pending' })
    .eq('id', inviteId);
}

export async function checkPendingInvitesForUser(email?: string, phone?: string) {
  if (!email && !phone) return [];
  let query = supabase.from('group_invites').select('*, group:groups(id, name, created_by)').eq('status', 'pending');
  if (email && phone) {
    query = query.or(`invite_email.eq.${email},invite_phone.eq.${phone}`);
  } else if (email) {
    query = query.eq('invite_email', email);
  } else if (phone) {
    query = query.eq('invite_phone', phone);
  }
  const { data, error } = await query;
  if (error) return [];
  return data || [];
}

export async function acceptGroupInvite(inviteCode: string, userId: string): Promise<{ groupId: string } | null> {
  const { data: invite, error } = await supabase
    .from('group_invites')
    .select('*')
    .eq('invite_code', inviteCode)
    .eq('status', 'pending')
    .maybeSingle();
  if (error || !invite) return null;

  await supabase.from('group_invites').update({ status: 'accepted' }).eq('id', invite.id);

  await addMemberToGroup(invite.group_id, userId, 'renter');
  return { groupId: invite.group_id };
}

export async function declineGroupInvite(inviteCode: string): Promise<void> {
  await supabase
    .from('group_invites')
    .update({ status: 'declined' })
    .eq('invite_code', inviteCode);
}

export async function likeListingForGroup(userId: string, groupId: string, listingId: string): Promise<void> {
  if (!userId) throw new Error('Not authenticated');
  const { error } = await supabase.from('group_listing_likes').upsert({
    group_id: groupId,
    listing_id: listingId,
    user_id: userId,
  }, { onConflict: 'group_id,listing_id,user_id' });
  if (error) throw error;
}

export async function unlikeListingForGroup(userId: string, groupId: string, listingId: string): Promise<void> {
  if (!userId) return;
  await supabase
    .from('group_listing_likes')
    .delete()
    .eq('group_id', groupId)
    .eq('listing_id', listingId)
    .eq('user_id', userId);
}

export interface GroupShortlistListing {
  listing_id: string;
  like_count: number;
  liked_by: { user_id: string; name?: string; avatar_url?: string }[];
  listing?: any;
}

export async function getGroupShortlist(groupId: string): Promise<GroupShortlistListing[]> {
  try {
    const { data: likes, error } = await supabase
      .from('group_listing_likes')
      .select('listing_id, user_id, user:users(id, full_name, avatar_url)')
      .eq('group_id', groupId);
    if (error) throw error;

    const byListing: Record<string, { users: { user_id: string; name: string; avatar_url: string | null }[] }> = {};
    for (const like of (likes || [])) {
      if (!byListing[like.listing_id]) {
        byListing[like.listing_id] = { users: [] };
      }
      const userRef = like.user as SupabaseUserRef | null;
      byListing[like.listing_id].users.push({
        user_id: like.user_id,
        name: userRef?.full_name || 'Unknown',
        avatar_url: userRef?.avatar_url || null,
      });
    }

    const listingIds = Object.keys(byListing);
    if (listingIds.length === 0 && shouldLoadMockData()) {
      return getGroupShortlistFromLocal(groupId);
    }
    if (listingIds.length === 0) return [];

    const { data: listings } = await supabase
      .from('listings')
      .select('id, title, address, city, state, rent, bedrooms, photos')
      .in('id', listingIds);

    const listingMap: Record<string, any> = {};
    for (const l of (listings || [])) {
      listingMap[l.id] = l;
    }

    return listingIds
      .map(lid => ({
        listing_id: lid,
        like_count: byListing[lid].users.length,
        liked_by: byListing[lid].users,
        listing: listingMap[lid] || null,
      }))
      .sort((a, b) => b.like_count - a.like_count);
  } catch {
    if (shouldLoadMockData()) return getGroupShortlistFromLocal(groupId);
    return [];
  }
}

async function getGroupShortlistFromLocal(groupId: string): Promise<GroupShortlistListing[]> {
  try {
    const local = await AsyncStorage.getItem(`@rhome/group_shortlist_${groupId}`);
    if (!local) return [];
    const items = JSON.parse(local);

    let listingMap: Record<string, any> = {};
    try {
      const propsData = await AsyncStorage.getItem('@rhome/properties');
      if (propsData) {
        const props = JSON.parse(propsData);
        for (const p of props) {
          listingMap[p.id] = {
            id: p.id,
            title: p.title || p.address,
            address: p.address,
            city: p.city || p.neighborhood,
            state: p.state,
            rent: p.rent || p.price,
            bedrooms: p.bedrooms,
            photos: p.photos || p.images,
          };
        }
      }
    } catch {
      console.warn('[getGroupShortlist] Failed to load local properties for hydration');
    }

    return items.map((item: any) => ({
      listing_id: item.listing_id,
      like_count: item.vote_count || 1,
      liked_by: [{ user_id: item.added_by, name: 'Group Member' }],
      listing: listingMap[item.listing_id] || { id: item.listing_id, title: 'Listing', rent: 0, bedrooms: 0 },
    }));
  } catch (e) {
    console.warn('[getGroupShortlist] Local fallback failed:', e);
    return [];
  }
}

export interface TourEventInput {
  groupId: string;
  listingId?: string;
  tourDate: string;
  tourTime: string;
  durationMinutes?: number;
  location?: string;
  notes?: string;
}

export async function createTourEvent(userId: string, input: TourEventInput) {
  if (!userId) throw new Error('Not authenticated');

  const { data, error } = await supabase
    .from('group_tour_events')
    .insert({
      group_id: input.groupId,
      listing_id: input.listingId || null,
      created_by: userId,
      tour_date: input.tourDate,
      tour_time: input.tourTime,
      duration_minutes: input.durationMinutes || 30,
      location: input.location || null,
      notes: input.notes || null,
    })
    .select()
    .single();
  if (error) throw error;

  const { data: members } = await supabase
    .from('group_members')
    .select('user_id')
    .eq('group_id', input.groupId)
    .eq('status', 'active');

  const rsvpRows = (members || []).map((m: any) => ({
    tour_id: data.id,
    user_id: m.user_id,
    status: m.user_id === userId ? 'going' : 'pending',
    responded_at: m.user_id === userId ? new Date().toISOString() : null,
  }));

  if (rsvpRows.length > 0) {
    await supabase.from('group_tour_rsvps').insert(rsvpRows);
  }

  return data;
}

export async function getGroupTours(groupId: string) {
  try {
    const { data, error } = await supabase
      .from('group_tour_events')
      .select(`
        *,
        rsvps:group_tour_rsvps(user_id, status, responded_at),
        creator:users!created_by(full_name, avatar_url),
        listing:listings(id, title, address, city, photos)
      `)
      .eq('group_id', groupId)
      .order('tour_date', { ascending: true });
    if (error) throw error;
    if (data && data.length > 0) return data;
  } catch (e) {
    console.warn('[getGroupTours] Supabase query failed, checking local storage');
  }

  if (!shouldLoadMockData()) return [];

  try {
    const local = await AsyncStorage.getItem(`@rhome/group_tours_${groupId}`);
    if (local) return JSON.parse(local);
  } catch (e) {
    console.warn('[getGroupTours] Local fallback failed:', e);
  }

  return [];
}

export async function updateTourRSVP(userId: string, tourId: string, status: 'going' | 'maybe' | 'not_going'): Promise<void> {
  if (!userId) throw new Error('Not authenticated');

  await supabase.from('group_tour_rsvps').upsert({
    tour_id: tourId,
    user_id: userId,
    status,
    responded_at: new Date().toISOString(),
  }, { onConflict: 'tour_id,user_id' });
}

export async function cancelTourEvent(tourId: string): Promise<void> {
  await supabase
    .from('group_tour_events')
    .update({ status: 'cancelled' })
    .eq('id', tourId);
}

export async function transferGroupLead(userId: string, groupId: string, newLeadId: string): Promise<void> {
  if (!userId) throw new Error('Not authenticated');

  await supabase
    .from('preformed_groups')
    .update({ group_lead_id: newLeadId })
    .eq('id', groupId)
    .eq('group_lead_id', userId);
}

export async function sendGroupMessageWithMentions(
  userId: string,
  groupId: string,
  content: string,
  mentionedUserIds: string[],
  replyToId?: string
) {
  const { data: message, error } = await supabase
    .from('group_messages')
    .insert({
      group_id: groupId,
      sender_id: userId,
      content,
      reply_to_id: replyToId || null,
      metadata: mentionedUserIds.length > 0 ? { mentions: mentionedUserIds } : null,
    })
    .select()
    .single();
  if (error) throw error;

  if (mentionedUserIds.length > 0) {
    const mentionRows = mentionedUserIds.map(uid => ({
      message_id: message.id,
      mentioned_user_id: uid,
      group_id: groupId,
    }));
    await supabase.from('message_mentions').insert(mentionRows);
  }

  return message;
}

export async function pinMessage(groupId: string, messageId: string, userId: string) {
  const { error } = await supabase
    .from('pinned_messages')
    .insert({ group_id: groupId, message_id: messageId, pinned_by: userId });
  if (error) throw error;
}

export async function unpinMessage(groupId: string, messageId: string) {
  const { error } = await supabase
    .from('pinned_messages')
    .delete()
    .eq('group_id', groupId)
    .eq('message_id', messageId);
  if (error) throw error;
}

export async function getPinnedMessages(groupId: string) {
  const { data, error } = await supabase
    .from('pinned_messages')
    .select(`
      id, pinned_at, pinned_by,
      message:group_messages!message_id(id, content, sender_id, created_at)
    `)
    .eq('group_id', groupId)
    .order('pinned_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function deleteGroupMessage(messageId: string, userId: string) {
  const { error } = await supabase
    .from('group_messages')
    .update({ deleted_at: new Date().toISOString(), content: 'This message was deleted' })
    .eq('id', messageId)
    .eq('sender_id', userId);
  if (error) throw error;
}

export async function editGroupMessage(messageId: string, userId: string, newContent: string) {
  const { error } = await supabase
    .from('group_messages')
    .update({ content: newContent, edited_at: new Date().toISOString() })
    .eq('id', messageId)
    .eq('sender_id', userId);
  if (error) throw error;
}

export async function adminDeleteGroupMessage(messageId: string, groupId: string, adminId: string) {
  const { data: member } = await supabase
    .from('group_members')
    .select('role')
    .eq('group_id', groupId)
    .eq('user_id', adminId)
    .single();

  if (member?.role !== 'admin') throw new Error('Not an admin');

  const { error } = await supabase
    .from('group_messages')
    .update({ deleted_at: new Date().toISOString(), content: 'This message was removed by an admin' })
    .eq('id', messageId);
  if (error) throw error;
}

export async function muteGroup(groupId: string, userId: string) {
  const { error } = await supabase
    .from('group_members')
    .update({ muted: true })
    .eq('group_id', groupId)
    .eq('user_id', userId);
  if (error) throw error;
}

export async function unmuteGroup(groupId: string, userId: string) {
  const { error } = await supabase
    .from('group_members')
    .update({ muted: false })
    .eq('group_id', groupId)
    .eq('user_id', userId);
  if (error) throw error;
}

export async function updateLastRead(groupId: string, userId: string, messageId: string) {
  const { error } = await supabase
    .from('group_members')
    .update({ last_read_message_id: messageId })
    .eq('group_id', groupId)
    .eq('user_id', userId);
  if (error) throw error;
}

export async function getUnreadMentionCount(userId: string): Promise<number> {
  const { count, error } = await supabase
    .from('message_mentions')
    .select('id', { count: 'exact', head: true })
    .eq('mentioned_user_id', userId)
    .eq('read', false);
  if (error) return 0;
  return count || 0;
}

export async function markMentionsRead(groupId: string, userId: string) {
  await supabase
    .from('message_mentions')
    .update({ read: true })
    .eq('group_id', groupId)
    .eq('mentioned_user_id', userId)
    .eq('read', false);
}

export async function updateGroupSettings(groupId: string, settings: Record<string, any>) {
  const { data: group } = await supabase
    .from('groups')
    .select('settings')
    .eq('id', groupId)
    .single();

  const merged = { ...(group?.settings || {}), ...settings };

  const { error } = await supabase
    .from('groups')
    .update({ settings: merged })
    .eq('id', groupId);
  if (error) throw error;
}

export async function getGroupMessagesEnhanced(groupId: string, limit = 50, offset = 0) {
  const { data, error } = await supabase
    .from('group_messages')
    .select(`
      *,
      sender:users!sender_id(id, full_name, avatar_url)
    `)
    .eq('group_id', groupId)
    .order('created_at', { ascending: true })
    .range(offset, offset + limit - 1);
  if (error) throw error;
  return data || [];
}

export async function getGroupMemberMuteStatus(groupId: string, userId: string): Promise<boolean> {
  const { data } = await supabase
    .from('group_members')
    .select('muted')
    .eq('group_id', groupId)
    .eq('user_id', userId)
    .single();
  return data?.muted || false;
}

export async function getGroupSettings(groupId: string): Promise<Record<string, any>> {
  const { data } = await supabase
    .from('groups')
    .select('settings')
    .eq('id', groupId)
    .single();
  return data?.settings || {};
}

export async function getReadStatusForMessage(groupId: string, messageId: string) {
  const { data } = await supabase
    .from('group_members')
    .select('user_id, last_read_message_id')
    .eq('group_id', groupId);

  if (!data) return [];
  return data.filter(m => m.last_read_message_id === messageId).map(m => m.user_id);
}

export async function markGroupMessagesAsRead(userId: string, groupId: string): Promise<void> {
  if (!userId || !groupId) return;

  const { data: unreadMsgs } = await supabase
    .from('group_messages')
    .select('id, read_by')
    .eq('group_id', groupId)
    .neq('sender_id', userId);

  if (!unreadMsgs || unreadMsgs.length === 0) return;

  const toUpdate = unreadMsgs.filter(
    (m: any) => !m.read_by || !m.read_by.includes(userId)
  );

  for (const msg of toUpdate) {
    const newReadBy = [...(msg.read_by || []), userId];
    await supabase
      .from('group_messages')
      .update({ read_by: newReadBy })
      .eq('id', msg.id);
  }
}

export async function getGroupUnreadCount(userId: string, groupId: string): Promise<number> {
  const { data } = await supabase
    .from('group_messages')
    .select('id, read_by')
    .eq('group_id', groupId)
    .neq('sender_id', userId);

  if (!data) return 0;
  return data.filter((m: any) => !m.read_by || !m.read_by.includes(userId)).length;
}
