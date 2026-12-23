// group-invites-1215: "Add to group" (admin -> renter they matched / chat with), member suggestions, invite cards, group fit.
// Every rule is enforced on the server (invite_to_group, suggest_group_member, respond_to_group_invite, ...); this file only calls
// the RPCs, sends the push through send-push-notification (push only; the in-app notification row is written by the RPC) and
// shapes data for the screens.
import { supabase } from '../lib/supabase';
import { getMyGroups } from './groupService';
import { getUserProfile } from './profileService';
import { buildRoommateProfile, buildUserForMatch } from '../screens/web/_matchMappers';
import { groupFitForViewer, type GroupFit } from '../utils/groupFit';
import { effectiveInviteStatus, groupActionsFor, sortGroupsByActivity, type InviteStatus, type MyGroupRow } from '../utils/groupInvite';

async function push(userId: string, type: 'group_invite' | 'group_suggestion', data: Record<string, string>) {
  try {
    await supabase.functions.invoke('send-push-notification', { body: { userId, type, data } });
  } catch {
    /* push is best effort (phones only); the in-app notification and the chat card are already there */
  }
}

function rpcError(error: any): never {
  throw new Error(error?.message || 'Something went wrong. Try again.');
}

/** My roommate groups, most recently active first, with my role in each. */
export async function getMyGroupsForActions(userId: string): Promise<MyGroupRow[]> {
  const groups = (await getMyGroups(userId)) as any[];
  return sortGroupsByActivity(groups || []);
}

/** Same rule as the server (private.renter_dm_match): a mutual match or a renter 1:1 chat with messages; not a listing thread. */
export async function isConnectedRenter(userId: string, otherUserId: string): Promise<boolean> {
  const { data } = await supabase.from('matches').select('id, status, listing_id, is_support_thread')
    .or(`and(user_id_1.eq.${userId},user_id_2.eq.${otherUserId}),and(user_id_1.eq.${otherUserId},user_id_2.eq.${userId})`)
    .is('listing_id', null);
  const rows = ((data || []) as any[]).filter((m) => !m.is_support_thread);
  if (rows.some((m) => m.status === 'matched')) return true;
  for (const m of rows) {
    const { count } = await supabase.from('messages').select('id', { count: 'exact', head: true }).eq('match_id', m.id);
    if ((count || 0) > 0) return true;
  }
  return false;
}

export async function getGroupActions(userId: string, otherUserId: string) {
  const [groups, connected] = await Promise.all([getMyGroupsForActions(userId), isConnectedRenter(userId, otherUserId)]);
  return { ...groupActionsFor(groups, userId, otherUserId), connected };
}

export async function inviteToGroup(groupId: string, inviteeId: string): Promise<{ inviteId: string; matchId?: string | null }> {
  const { data, error } = await supabase.rpc('invite_to_group', { p_group_id: groupId, p_invitee_id: inviteeId });
  if (error) rpcError(error);
  const inviteId = (data as any)?.invite_id;
  if (inviteId) await push(inviteeId, 'group_invite', { inviteId });
  return { inviteId, matchId: (data as any)?.match_id ?? null };
}

export async function suggestMember(groupId: string, inviteeId: string): Promise<{ suggestionId: string }> {
  const { data, error } = await supabase.rpc('suggest_group_member', { p_group_id: groupId, p_invitee_id: inviteeId });
  if (error) rpcError(error);
  const suggestionId = (data as any)?.suggestion_id;
  const admins: string[] = Array.isArray((data as any)?.admin_ids) ? (data as any).admin_ids : [];
  if (suggestionId) for (const a of admins) await push(a, 'group_suggestion', { suggestionId });
  return { suggestionId };
}

export async function respondToSuggestion(suggestionId: string, approve: boolean) {
  const { data, error } = await supabase.rpc('respond_to_group_suggestion', { p_suggestion_id: suggestionId, p_approve: approve });
  if (error) rpcError(error);
  const inviteId = (data as any)?.invite_id;
  const inviteeId = (data as any)?.invitee_id;
  if (approve && inviteId && inviteeId) await push(inviteeId, 'group_invite', { inviteId });
  return data as any;
}

export async function respondToGroupInvite(inviteId: string, accept: boolean): Promise<{ groupId: string; accepted: boolean }> {
  const { data, error } = await supabase.rpc('respond_to_group_invite', { p_invite_id: inviteId, p_accept: accept });
  if (error) rpcError(error);
  return { groupId: (data as any)?.group_id, accepted: !!(data as any)?.accepted };
}

export async function cancelGroupInvite(inviteId: string) {
  const { error } = await supabase.rpc('cancel_group_invite', { p_invite_id: inviteId });
  if (error) rpcError(error);
}

export interface GroupInviteListRow {
  id: string; invitee_id: string; invitee_name: string; invitee_photo: string | null; inviter_id: string; inviter_name: string;
  status: InviteStatus; created_at: string; responded_at: string | null;
}
export async function listGroupInvites(groupId: string): Promise<GroupInviteListRow[]> {
  const { data, error } = await supabase.rpc('list_group_invites', { p_group_id: groupId });
  if (error) return [];
  return (data || []) as any;
}

export interface MyInviteRow {
  id: string; group_id: string; group_name: string; inviter_id: string; inviter_name: string; created_at: string; expires_at: string;
  member_count: number; max_members: number; members: { id: string; name: string; photo: string | null; role: string }[];
}
export async function listMyGroupInvites(): Promise<MyInviteRow[]> {
  const { data, error } = await supabase.rpc('list_my_group_invites');
  if (error) return [];
  return (data || []) as any;
}

/** Group IDs where the current user previously declined a direct invite (used to warn before Discover join). */
export async function listMyDeclinedInviteGroupIds(userId: string): Promise<string[]> {
  if (!userId) return [];
  const { data, error } = await supabase
    .from('group_invites')
    .select('group_id')
    .eq('invitee_id', userId)
    .eq('status', 'declined');
  if (error) return [];
  return [...new Set((data || []).map((r: any) => String(r.group_id)).filter(Boolean))];
}

export interface SuggestionRow {
  id: string; group_id: string; group_name: string; suggester_id: string; suggester_name: string; invitee_id: string;
  invitee_name: string; invitee_photo: string | null; status: string; created_at: string;
}
export async function listGroupSuggestions(groupId?: string | null): Promise<SuggestionRow[]> {
  const { data, error } = await supabase.rpc('list_group_suggestions', { p_group_id: groupId ?? null });
  if (error) return [];
  return (data || []) as any;
}

export interface GroupCard {
  id: string; name: string; member_count: number; max_members: number; budget_min: number | null; budget_max: number | null;
  budget_source: 'group' | 'members' | null; move_in_date: string | null; move_in_source: 'group' | 'members' | null; city: string | null;
  members: { id: string; name: string; photo: string | null; role: string }[];
}
export async function getGroupCard(groupId: string): Promise<GroupCard | null> {
  const { data, error } = await supabase.rpc('get_group_card', { p_group_id: groupId });
  if (error || !data) return null;
  return data as any;
}

/** Live status of invite cards in a chat (both sides can read their own invites). */
export async function getInviteStatuses(inviteIds: string[]): Promise<Record<string, InviteStatus | null>> {
  const ids = [...new Set(inviteIds.filter((x) => /^[0-9a-f-]{36}$/i.test(x)))];
  if (!ids.length) return {};
  const { data } = await supabase.from('group_invites').select('id, status, created_at, delivery_status').in('id', ids);
  const out: Record<string, InviteStatus | null> = {};
  for (const r of (data || []) as any[]) out[r.id] = effectiveInviteStatus(r);
  return out;
}

const profileCache = new Map<string, Promise<{ user: any; profile: any } | null>>();
function loadProfile(id: string) {
  if (!profileCache.has(id)) profileCache.set(id, getUserProfile(id).catch(() => null));
  return profileCache.get(id)!;
}

/** Viewer's match % with each member and overall; same profiles + scorer on web and native. */
export async function getGroupFit(viewerId: string, memberIds: string[]): Promise<GroupFit> {
  const [me, ...rows] = await Promise.all([loadProfile(viewerId), ...memberIds.filter((id) => id !== viewerId).map(loadProfile)]);
  if (!me?.user) return { overall: null, members: [], dealbreakers: 0 };
  const viewer = buildUserForMatch(me.user, me.profile);
  const members = rows.filter((r): r is { user: any; profile: any } => !!r?.user).map((r) => buildRoommateProfile(r.user, r.profile));
  return groupFitForViewer(viewer, members, viewerId);
}
