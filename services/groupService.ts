import { supabase } from '../lib/supabase';
import { getAuthUser } from '../lib/authUser';
import { sortGroupsByActivity } from '../utils/groupInvite';
import { checkMessageText, friendlyMessageError, MESSAGE_MAX_LENGTH, MESSAGE_TOO_LONG_TEXT } from '../utils/messageLimits';
import { withRetry } from '../utils/retry';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { GroupType, GroupMember } from '../types/models';
import { isWithinActivityCutoff, getRecencyMultiplier } from '../utils/activityDecay';
import { shouldLoadMockData } from '../utils/dataUtils';
import { withTimeout } from '../utils/asyncHelpers';
import { validateAndSanitize } from '../utils/inputValidation';
import { displayNameOf } from '../utils/displayName';
import { assertRenterFeature, assertRoommateChatAllowed, handleRenterPaywallError, RenterPlanRequiredError } from './renterPaywallService';
import { RENTER_PAYWALL_ENABLED } from '../constants/renterPaywall';
import { isRenterGroupLimitError } from '../supabase/functions/_shared/renterPaywall.ts';
import { requestRenterPaywall } from '../utils/renterPaywallEvents';

/** Group RPC errors: the paid-plan refusals open the paywall; everything else keeps the old message. */
function throwGroupError(error: any): never {
  if (handleRenterPaywallError(error, 'groups')) throw new RenterPlanRequiredError('groups');
  if (RENTER_PAYWALL_ENABLED && isRenterGroupLimitError(error)) requestRenterPaywall('group_limit');
  throw new Error(error.message);
}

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
  is_discoverable?: boolean;
  address_revealed?: boolean;
  inquiry_status?: 'pending' | 'accepted' | 'declined';
}

/**
 * Open groups for Discover / host browse screens. Draft 133 (B-3, Dec 7 2026): non-members can no longer read groups rows or
 * member ids directly, so this reads list_open_groups (name, city/state, budget, move-in, size, member count, type, last
 * activity; no member ids, no description, no creator). Rows keep the old shape: `members` is empty and `member_count` holds
 * the visible member count.
 */
export async function getGroups(city?: string, type?: GroupType) {
  const rows = await getOpenGroupsPublic(city);
  return rows
    .map((g: any) => ({
      ...g,
      type: (g.type as GroupType) || 'roommate',
      members: [] as any[],
      member_count: Number(g.member_count) || 0,
      updated_at: g.last_activity_at ?? null,
      created_at: g.last_activity_at ?? null,
    }))
    .filter((g: any) => !type || g.type === type)
    .filter((g: any) => !g.updated_at || isWithinActivityCutoff(g.updated_at)); // the RPC already orders by latest activity
}

/**
 * Platform-wide "open groups" list for the Groups tab: minimal public info only (name, city/state, budget range,
 * move-in date, size). No member ids, no description (free text can hold phone/email), no photo, no exact location.
 * Served by the list_open_groups RPC (fixes/14_open_groups_public_list.sql), so the browse list never reads the groups
 * or group_members tables directly.
 */
export interface OpenGroupSummary {
  id: string;
  name: string;
  city: string | null;
  state: string | null;
  budget_min: number | null;
  budget_max: number | null;
  move_in_date: string | null;
  max_members: number;
  member_count: number;
  /** draft 90: true when the caller is an active member (older servers omit it) */
  is_member?: boolean;
}

export async function getOpenGroupsPublic(city?: string): Promise<OpenGroupSummary[]> {
  const { data, error } = await supabase.rpc('list_open_groups', { p_city: city ?? null });
  if (error) throw new Error(error.message);
  return (data as OpenGroupSummary[] | null) ?? [];
}

export async function getGroup(id: string) {
  const { data, error } = await withRetry(() =>
    supabase
      .from('groups')
      .select(`
        *,
        members:group_members(*, user:users!group_members_user_id_fkey(id, display_name, avatar_url, age, occupation)),
        creator:users!created_by(id, display_name, avatar_url)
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
        user:users!group_members_user_id_fkey(id, display_name, avatar_url, age, role)
      ),
      listing:listings!groups_listing_id_fkey(id, title, address, city, state, rent, bedrooms, photos, is_active)
    `)
    .eq('id', groupId)
    .maybeSingle();

  const isInsider = !!data && (
    (data.members || []).some((m: any) => m.user_id === userId && m.status === 'active')
    || data.host_id === userId || data.created_by_agent === userId
  );
  if (error || !data || !isInsider) {
    // Groups Dec 7 2026 (B-3): someone who is not in the group sees only the public preview of an OPEN group
    // (name, city, budget, counts; no member list, no description) from get_open_group_public.
    const preview = await getOpenGroupPublic(groupId);
    if (preview) return preview;
    if (error) throw error;
    if (!data) throw new Error('Group not found');
  }

  const members = (data.members || [])
    .filter((m: any) => m.status === 'active')
    .map((m: any) => ({
      id: m.user_id || m.user?.id,
      name: displayNameOf(m.user, 'Unknown'),
      photo: m.user?.avatar_url || null,
      // Pass 21 (P2-6): member ages are never returned to group viewers (hosts/agents attached via host_id / created_by_agent included).
      age: null,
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
    isPreview: false,
    isMember: (data.members || []).some((m: any) => m.user_id === userId && m.status === 'active'),
  };
}

/** True when PostgREST says the function does not exist yet (server change not applied). */
export function isMissingRpc(error: any): boolean {
  const code = String(error?.code || '');
  return code === 'PGRST202' || code === '42883' || /could not find the function/i.test(String(error?.message || ''));
}

/** B-3 (draft 90): public preview of an OPEN group for someone who is not a member (no member ids, no description). Null when
 *  the group is private, archived, blocked for the caller, or not found. */
export async function getOpenGroupPublic(groupId: string) {
  const { data, error } = await supabase.rpc('get_open_group_public', { p_group_id: groupId });
  if (error || !data || typeof data !== 'object') return null;
  const g: any = data;
  return {
    id: g.id as string,
    name: (g.name as string) || 'Untitled group',
    description: '',
    type: 'roommate' as const,
    adminId: null as string | null,
    members: [] as any[],
    memberCount: Number(g.member_count) || 0,
    memberLimit: Number(g.max_members) || 4,
    linkedListing: null as any,
    discoverable: true,
    visibleToHosts: true,
    minBudget: (g.budget_min as number) || null,
    targetNeighborhood: (g.city as string) || null,
    createdAt: null as string | null,
    isPreview: true,
    isMember: !!g.is_member,
  };
}

export interface ListingGroupSummary { id: string; name: string; members: number; max: number; city?: string; is_member: boolean; is_discoverable: boolean }

/** B-3 (draft 90): groups linked to a listing that the caller may see (open ones, plus their own / hosted), counts only. */
export async function listListingGroups(listingId: string): Promise<ListingGroupSummary[]> {
  const { data, error } = await supabase.rpc('list_listing_groups', { p_listing_id: listingId });
  if (error && isMissingRpc(error)) {
    // Server change not applied yet: the direct read the app used before (open groups for this listing).
    const { data: rows, error: e2 } = await supabase
      .from('groups')
      .select('id, name, city, max_members, is_discoverable, group_members ( count )')
      .eq('listing_id', listingId)
      .eq('is_discoverable', true);
    if (e2 || !rows) return [];
    return (rows as any[]).map((g) => ({
      id: g.id, name: g.name || 'Untitled group', members: g.group_members?.[0]?.count || 0, max: Number(g.max_members) || 4,
      city: g.city || undefined, is_member: false, is_discoverable: true,
    }));
  }
  if (error || !Array.isArray(data)) return [];
  return (data as any[]).map((g) => ({
    id: g.id,
    name: g.name || 'Untitled group',
    members: Number(g.member_count) || 0,
    max: Number(g.max_members) || 4,
    city: g.city || undefined,
    is_member: !!g.is_member,
    is_discoverable: !!g.is_discoverable,
  }));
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
      members:group_members(user_id, role, status, is_couple, is_host, partner_user_id, joined_at, user:users!group_members_user_id_fkey(id, display_name, avatar_url)),
      listing:listings!groups_listing_id_fkey(id, title, photos, rent)
    `)
    .in('id', groupIds);

  if (type) query = query.eq('type', type);

  const { data, error } = await query;
  if (error) {
    console.error('[getMyGroups] Groups query error:', error.message);
    throw error;
  }
  // group-invites-1215: most recently active first (last group message, else when the group was created), so a renter in
  // several groups sees the one they're using at the top (it was database order before).
  const rows = (data || []) as any[];
  const last = await Promise.all(rows.map(async (g) => {
    try {
      const { data: m } = await supabase.from('group_messages').select('created_at').eq('group_id', g.id)
        .order('created_at', { ascending: false }).limit(1);
      return (m && m[0]?.created_at) || null;
    } catch { return null; }
  }));
  rows.forEach((g, i) => { g.last_activity_at = last[i] || g.updated_at || g.created_at || null; });
  return sortGroupsByActivity(rows);
}

export async function getMyRoommateGroups(userId: string) {
  return getMyGroups(userId, 'roommate');
}

export async function getMyInquiryGroups(userId: string) {
  return getMyGroups(userId, 'listing_inquiry');
}

async function checkEmailVerifiedForGroups() {
  const { data: { user: authUser } } = await getAuthUser();
  if (authUser && !authUser.email_confirmed_at) {
    throw new Error('Please verify your email to create or join groups.');
  }
}

export async function createGroup(userId: string, group: GroupData) {
  if (!userId) throw new Error('Not authenticated');
  await assertRenterFeature(userId, 'groups');   // paid renter plans; no-op while RENTER_PAYWALL_ENABLED is OFF

  await checkEmailVerifiedForGroups();

  const ALLOWED_GROUP_FIELDS = [
    'name', 'description', 'city', 'state', 'max_members', 'budget_min', 'budget_max',
    'move_in_date', 'photo_url', 'type', 'listing_id', 'host_id', 'listing_address',
    'is_archived', 'is_visible_to_hosts', 'is_discoverable', 'address_revealed', 'inquiry_status',
  ];
  const GROUP_RULES: Record<string, { required?: boolean; maxLength?: number; allowedValues?: ReadonlyArray<string | number> }> = {
    name: { required: true, maxLength: 100 },
    description: { maxLength: 500 },
    max_members: { allowedValues: [2, 3, 4, 5, 6] },
  };
  // max_members can arrive as text from a form field ("4"); send the server a real number.
  const input: Record<string, unknown> = { ...(group as unknown as Record<string, unknown>) };
  if (typeof input.max_members === 'string' && /^\s*\d+\s*$/.test(input.max_members)) input.max_members = Number(input.max_members);
  let g: any;
  try {
    g = validateAndSanitize(input, ALLOWED_GROUP_FIELDS, GROUP_RULES);
  } catch (e: any) {
    throw new Error(friendlyGroupCreateError(e));
  }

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
    p_is_discoverable: g.is_discoverable ?? g.is_visible_to_hosts ?? true,
  });
  if (error) {
    // Renter plans: paid-plan refusals open the paywall; otherwise show the friendly create message (group fixes).
    if (handleRenterPaywallError(error, 'groups')) throw new RenterPlanRequiredError('groups');
    if (RENTER_PAYWALL_ENABLED && isRenterGroupLimitError(error)) requestRenterPaywall('group_limit');
    throw new Error(friendlyGroupCreateError(error));
  }
  const created = data as any;
  if (created?.id && !created.invite_code && groupSupportsInviteCode(created)) {
    try {
      const code = await getInviteCode(created.id);
      if (code) created.invite_code = code;
    } catch { /* group page will offer Generate invite link */ }
  }
  return created;
}

export const GROUP_CREATE_FALLBACK_ERROR = "We couldn't create your group. Please try again.";

/**
 * Turns a createGroup failure into a sentence a renter can act on. Server messages that are already plain
 * (e.g. "You can have up to 5 active groups.") pass through; field/validation codes, database errors and
 * network failures become friendly text.
 */
export function friendlyGroupCreateError(e: any): string {
  const raw = String(e?.message ?? '').trim();
  const code = String(e?.code ?? '');
  if (/^max_members has invalid value$/i.test(raw)) return 'Choose a group size between 2 and 6 people.';
  if (/^name is required$/i.test(raw)) return 'Please enter a group name.';
  if (/^name has invalid/i.test(raw)) return 'Please check the group name.';
  if (/^[a-z_]+ (has invalid value|has invalid format|is required)$/i.test(raw)) return 'Please check the group details and try again.';
  if (code === '28000' || /^not authenticated$/i.test(raw)) return 'Please sign in again to create a group.';
  if (/network|fetch|timeout|timed out|offline|connection/i.test(raw) || e instanceof TypeError) {
    return "We couldn't reach the server. Check your connection and try again.";
  }
  if (!raw) return GROUP_CREATE_FALLBACK_ERROR;
  // Raw database / PostgREST / internal errors: never show them as-is.
  if (code.startsWith('PGRST') || /^(\d{5}|42|22)/.test(code) || /violates|constraint|permission denied|row-level|schema cache|duplicate key|syntax|JWT|column|relation/i.test(raw)) {
    return GROUP_CREATE_FALLBACK_ERROR;
  }
  return raw;
}

/**
 * Creates (or returns the existing) listing-inquiry group on the server.
 * Renters inquire as a group they belong to (or alone); hosts contact a renter group that opted in
 * to being found. All membership checks live in the create_listing_inquiry_group RPC; the client
 * cannot insert group members directly. `hostId` and `listingAddress` are kept for callers but the
 * server derives the real host and address from the listing.
 */
export async function createListingInquiryGroup(
  userId: string,
  listingId: string,
  _hostId: string,
  _listingAddress: string,
  sourceGroupId: string | null,
  groupName: string
) {
  if (!userId) throw new Error('Not authenticated');
  const { data, error } = await supabase.rpc('create_listing_inquiry_group', {
    p_listing_id: listingId,
    p_source_group_id: sourceGroupId,
    p_group_name: groupName || null,
  });
  if (error) throw new Error(error.message);
  return data as any;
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
  await assertRenterFeature(userId, 'groups');

  await checkEmailVerifiedForGroups();

  // Open (discoverable) groups only; private groups need an invite code.
  const { data, error } = await supabase.rpc('join_open_group', { p_group_id: groupId });
  if (error) throwGroupError(error);
  return data as any;
}

/**
 * CTO-63: Leave Inquiry. Marks the caller as left; when no renter remains, or the admin is the sole member,
 * the server archives the inquiry instead of deleting it. Returns 'left' or 'archived'.
 */
export async function leaveInquiry(groupId: string): Promise<'left' | 'archived'> {
  if (!groupId) throw new Error('Missing inquiry');
  const { data, error } = await supabase.rpc('leave_inquiry', { p_group_id: groupId });
  if (error) throw new Error(error.message);
  return data === 'archived' ? 'archived' : 'left';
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
  // Pass 21 (P2-6): strip age from the joined user row so no group screen (e.g. promote admin) can show a member's age.
  const user = row.user && typeof row.user === 'object' ? (({ age: _age, ...rest }: any) => rest)(row.user) : row.user;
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
    user,
  };
}

/** Host answers a listing inquiry. Server RPC respond_to_inquiry checks that the caller is the host (direct UPDATEs by the host
 *  matched 0 rows, and the renter could accept for the host: groups-e2e G-03 / C-2). */
async function respondToInquiry(groupId: string, accept: boolean) {
  const { error } = await supabase.rpc('respond_to_inquiry', { p_group_id: groupId, p_accept: accept });
  if (error) {
    const msg = String(error.message || '');
    if (msg.includes('Only the host')) throw new Error(accept ? 'Only the host can accept inquiries' : 'Only the host can decline inquiries');
    if (msg.includes('already resolved')) throw new Error('Inquiry already resolved');
    if (msg.includes('Not an inquiry')) throw new Error('Not an inquiry group');
    throw new Error(msg || 'Could not answer the inquiry');
  }
  const { data } = await supabase.from('groups').select('*').eq('id', groupId).maybeSingle();
  return data;
}

export async function acceptInquiry(groupId: string, _hostUserId?: string) {
  return respondToInquiry(groupId, true);
}

export async function declineInquiry(groupId: string, _hostUserId?: string) {
  return respondToInquiry(groupId, false);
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
      user:users!group_members_user_id_fkey(id, display_name, avatar_url, age, occupation, role)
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
  messageType?: string;
  metadata?: any;
}

export async function getGroupMessages(groupId: string, options?: { limit?: number; beforeCursor?: string }): Promise<GroupMessage[]> {
  const pageLimit = options?.limit || 50;
  let query = supabase
    .from('group_messages')
    .select(`
      id, group_id, sender_id, content, created_at, message_type, metadata,
      users ( display_name, avatar_url )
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
    senderName: displayNameOf(msg.users, 'Unknown'),
    senderPhoto: msg.users?.avatar_url,
    content: msg.content,
    createdAt: msg.created_at,
    messageType: msg.message_type || 'text',
    metadata: msg.metadata || undefined,
  }));
}

export async function sendGroupMessage(userId: string, groupId: string, content: string, messageType?: string, metadata?: any): Promise<GroupMessage | null> {
  if (!userId) throw new Error('Not authenticated');
  // Same limits as the server (draft 81): 2,000 characters, no empty text, 20 a minute.
  let text = content;
  if (!messageType || messageType === 'text') {
    const check = checkMessageText(content);
    if (!check.ok) throw new Error(check.error);
    text = check.text;
  } else if ((content ?? '').length > MESSAGE_MAX_LENGTH) {
    throw new Error(MESSAGE_TOO_LONG_TEXT);
  }

  const row: any = {
    group_id: groupId,
    sender_id: userId,
    content: text,
  };
  if (messageType) row.message_type = messageType;
  if (metadata) row.metadata = metadata;

  await assertRoommateChatAllowed(userId, { groupId });   // roommate groups only; host / inquiry groups stay free
  const { data, error } = await supabase
    .from('group_messages')
    .insert(row)
    .select('id, group_id, sender_id, content, created_at, message_type, metadata')
    .single();
  if (error) {
    if (handleRenterPaywallError(error, 'groups')) throw new RenterPlanRequiredError('groups');
    throw new Error(friendlyMessageError(error));
  }
  if (!data?.id) return null;
  return {
    id: data.id,
    groupId: data.group_id || groupId,
    senderId: data.sender_id || userId,
    senderName: 'You',
    content: data.content ?? text,
    createdAt: data.created_at || new Date().toISOString(),
    messageType: data.message_type || messageType || 'text',
    metadata: data.metadata || metadata || undefined,
  };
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
          .select('display_name, avatar_url')
          .eq('id', msg.sender_id)
          .single();

        onMessage({
          id: msg.id,
          groupId: msg.group_id,
          senderId: msg.sender_id,
          senderName: displayNameOf(senderData, 'Unknown'),
          senderPhoto: senderData?.avatar_url,
          content: msg.content,
          createdAt: msg.created_at,
          messageType: (msg as any).message_type || 'text',
          metadata: (msg as any).metadata || undefined,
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

  // Phone check Dec 7 2026: conversations has no participant_ids; people you've matched with come from matches (user_id_1 / user_id_2).
  const { data: conversations } = await supabase
    .from('matches')
    .select('user_id_1, user_id_2')
    .or(`user_id_1.eq.${userId},user_id_2.eq.${userId}`);

  if (!conversations?.length) return [];

  const userIds = [...new Set(
    conversations.flatMap((c: any) => [c.user_id_1, c.user_id_2])
  )].filter(id => id && id !== userId);

  if (!userIds.length) return [];

  const { data: profiles } = await supabase
    .from('users')
    .select('id, display_name, avatar_url')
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
    name: displayNameOf(p, 'Unknown'),
    photo: p.avatar_url,
    alreadyInGroup: memberIds.has(p.id),
    alreadyInvited: invitedIds.has(p.id),
  }));
}

export async function sendGroupInvite(userId: string, groupId: string, invitedUserId: string): Promise<void> {
  if (!userId) throw new Error('Not authenticated');
  await assertRenterFeature(userId, 'groups');
  // invite_to_group (server) checks membership, a full or archived group, a deleted or paused invitee, re-invites someone
  // who declined / left / was removed (the old direct INSERT hit the unique key and the error was swallowed: S7.8 / S4.3),
  // and sends the in-app notification the direct insert never sent.
  const { error } = await supabase.rpc('invite_to_group', { p_group_id: groupId, p_invitee_id: invitedUserId });
  if (error) throw new Error(error.message || 'Could not send the invite');
}

export async function respondToInvite(
  userId: string,
  inviteId: string,
  response: 'accepted' | 'declined'
): Promise<void> {
  if (!userId) throw new Error('Not authenticated');
  if (response === 'accepted') await assertRenterFeature(userId, 'groups');   // declining is always free
  const { error } = await supabase.rpc('respond_to_group_invite', { p_invite_id: inviteId, p_accept: response === 'accepted' });
  if (error) throwGroupError(error);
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
    .eq('status', 'pending')
    .gte('created_at', new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString());   // group-invites-1215: invites expire after 7 days

  if (error) throw error;

  const inviterIds = [...new Set((data || []).map((r: any) => r.inviter_id).filter(Boolean))];
  const names = new Map<string, string>();
  if (inviterIds.length) {
    const { data: users } = await supabase.from('users').select('id, display_name, first_name').in('id', inviterIds);
    (users || []).forEach((u: any) => names.set(u.id, displayNameOf(u, '') || u.first_name || ''));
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
      host:users!company_group_invites_company_host_id_fkey(display_name, company_name)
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
    companyName: row.host?.company_name || displayNameOf(row.host, 'A property manager'),
  }));
}

// ─── METHOD C: Shareable Invite Code ─────────────────────────────────────────

function generateInviteCode(): string {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

/** Inquiry groups (listing_inquiry, e.g. made from a host's group invite) have no admin and no invite link; never ask the server. */
export function groupSupportsInviteCode(group: { type?: string | null } | null | undefined): boolean {
  return !!group && group.type !== 'listing_inquiry';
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
  await assertRenterFeature(userId, 'groups');   // paid renter plans; no-op while OFF

  const { data, error } = await supabase.rpc('join_group_by_code', { p_code: code });
  if (error) throwGroupError(error);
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
      renter:users!interest_cards_sender_id_fkey ( id, display_name, first_name, avatar_url )
    `)
    .eq('listing_id', listingId)
    .order('created_at', { ascending: false });

  if (error) throw error;

  return (data || []).map((row: any) => ({
    id: row.renter?.id,
    name: displayNameOf(row.renter, 'Unknown'),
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

/** fixes-1215b: people an admin removed from this group (admin only; draft fixes-1215b/01). [] before that draft is applied. */
export async function listGroupBans(groupId: string): Promise<{ userId: string; name: string; bannedAt: string | null }[]> {
  const { data, error } = await supabase.rpc('list_group_bans', { p_group_id: groupId });
  if (error) {
    if (error.code === 'PGRST202' || /could not find the function/i.test(String(error.message || ''))) return [];
    throw new Error(error.message);
  }
  return (Array.isArray(data) ? data : []).map((r: any) => ({ userId: r.user_id, name: r.display_name || 'Member', bannedAt: r.banned_at || null }));
}

/** fixes-1215b: let a removed person back in (they still need the current invite link). Admin only (unban_group_member). */
export async function unbanGroupMember(groupId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc('unban_group_member', { p_group_id: groupId, p_user_id: userId });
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
  // B-3 (draft 90): through list_listing_groups (no direct reads of other people's groups / member rows).
  const rows = await listListingGroups(listingId);
  return rows.filter((g) => g.is_discoverable).map((g) => ({ id: g.id, name: g.name, memberCount: g.members }));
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
  await assertRenterFeature(userId, 'groups');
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
      user:users!group_likes_user_id_fkey(display_name, age, bio, avatar_url, zodiac_sign, occupation, identity_verified)
    `)
    .eq('group_id', groupId)
    .eq('dismissed', false)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map((r: any) => ({
    likeId: r.id,
    userId: r.user_id,
    name: displayNameOf(r.user, 'Unknown'),
    age: r.user?.age ?? 0,
    bio: r.user?.bio ?? '',
    avatarUrl: r.user?.avatar_url ?? null,
    zodiacSign: r.user?.zodiac_sign ?? '',
    gender: '', // never read from the API (users.gender is private)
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
  const { data: { user } } = await getAuthUser();
  if (!user?.id) throw new Error('Not authenticated');
  await assertRenterFeature(user.id, 'groups');
  // Make sure the group has a working shareable code: the email/SMS carries it (redeemed by join_group_by_code).
  await getInviteCode(groupId);

  const rows = invites.map(inv => ({
    group_id: groupId,
    inviter_id: user.id, // RLS: group_invites_insert_by_member needs inviter_id = auth.uid()
    invite_email: inv.email?.trim() || null,
    invite_phone: inv.phone?.trim() || null,
    invite_code: generateGroupInviteCode(),
    is_couple: !!inv.isCouple,
    delivery_method: inv.email ? 'email' : 'sms',
    delivery_status: 'pending',
    status: 'pending',
  }));
  const { data: inserted, error } = await supabase.from('group_invites').insert(rows).select('id');
  if (error) throw error;

  for (const row of inserted || []) {
    try {
      const { data: fnData, error: fnErr } = await withTimeout(
        supabase.functions.invoke('send-group-invite', { body: { inviteId: row.id } }),
        30000,
        'send-group-invite'
      );
      if (fnErr || (fnData as any)?.delivery_status === 'failed' || (fnData as any)?.error) {
        console.warn('[sendGroupInvites] Invite delivery failed:', fnErr?.message || (fnData as any)?.reason || (fnData as any)?.error);
      }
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
  await getInviteCodeForInvite(inviteId);
  const { data, error } = await supabase.functions.invoke('send-group-invite', { body: { inviteId } });
  if (error) throw new Error(error.message);
  if ((data as any)?.error) throw new Error((data as any).error);
}

async function getInviteCodeForInvite(inviteId: string): Promise<void> {
  const { data: invite, error } = await supabase.from('group_invites').select('group_id').eq('id', inviteId).single();
  if (error || !invite) throw error || new Error('Invite not found');
  await getInviteCode(invite.group_id);
}

/**
 * Email/phone invites carry the group's shareable join code (see send-group-invite), so there is nothing to look up by
 * address: people join through joinGroupByCode. group_invites rows are only readable by the inviter (RLS), so an
 * address-based lookup could never return anything for the invitee; kept as an explicit empty result for old callers.
 */
export async function checkPendingInvitesForUser(_email?: string, _phone?: string) {
  return [] as any[];
}

/** Joins through the join_group_by_code RPC (membership inserts are RPC-only). */
export async function acceptGroupInvite(inviteCode: string, userId: string): Promise<{ groupId: string } | null> {
  const r = await joinGroupByCode(userId, inviteCode);
  return { groupId: r.groupId };
}

export async function declineGroupInvite(_inviteCode: string): Promise<void> {
  // Nothing to record: the invitee never owned a group_invites row. Declining just leaves the group alone.
}

export async function likeListingForGroup(userId: string, groupId: string, listingId: string): Promise<void> {
  if (!userId) throw new Error('Not authenticated');
  const { error } = await supabase.from('group_listing_likes').upsert({
    group_id: groupId,
    listing_id: listingId,
    user_id: userId,
  }, { onConflict: 'group_id,listing_id,user_id', ignoreDuplicates: true });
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
      .select('listing_id, user_id')
      .eq('group_id', groupId);
    if (error) throw error;
    // Phone check Dec 7 2026: group_listing_likes has no FK to users, so the embed failed; load the likers separately.
    const likerIds = [...new Set((likes || []).map((l: any) => l.user_id).filter(Boolean))];
    const { data: likerRows } = likerIds.length
      ? await supabase.from('users').select('id, display_name, first_name, avatar_url').in('id', likerIds)
      : { data: [] as any[] };
    const likerMap = new Map((likerRows || []).map((u: any) => [u.id, u]));
    for (const l of (likes || []) as any[]) l.user = likerMap.get(l.user_id) || null;

    const byListing: Record<string, { users: { user_id: string; name: string; avatar_url: string | null }[] }> = {};
    for (const like of (likes || [])) {
      if (!byListing[like.listing_id]) {
        byListing[like.listing_id] = { users: [] };
      }
      const userRef = (like as any).user as SupabaseUserRef | null;
      byListing[like.listing_id].users.push({
        user_id: like.user_id,
        name: displayNameOf(userRef, 'Unknown'),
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
        listing:listings(id, title, address, city, photos)
      `)
      .eq('group_id', groupId)
      .order('tour_date', { ascending: true });
    if (error) throw error;
    if (data && data.length > 0) {
      // Phone check Dec 7 2026: group_tour_events.created_by has no FK to users (the embed failed); attach the creator separately.
      const creatorIds = [...new Set(data.map((t: any) => t.created_by).filter(Boolean))];
      const { data: creators } = creatorIds.length
        ? await supabase.from('users').select('id, display_name, avatar_url').in('id', creatorIds)
        : { data: [] as any[] };
      const cMap = new Map((creators || []).map((u: any) => [u.id, u]));
      return data.map((t: any) => ({ ...t, creator: cMap.get(t.created_by) || null }));
    }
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
      sender:users!sender_id(id, display_name, avatar_url)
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
