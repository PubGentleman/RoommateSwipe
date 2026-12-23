/** Data for the /invite-roommates matched-roommate picker. Invites reuse invite_to_group / suggest_group_member. */
import { supabase } from '../lib/supabase';
import { displayNameOf } from '../utils/displayName';
import { matchedRoommateIds, type MatchRowLite } from '../utils/matchedRoommatePicker';

export interface MatchedRoommate { id: string; name: string; photo?: string | null }

export async function getMatchedRoommates(userId: string): Promise<MatchedRoommate[]> {
  if (!userId) return [];
  const { data, error } = await supabase
    .from('matches')
    .select('id, user_id_1, user_id_2, status, listing_id, is_support_thread')
    .or(`user_id_1.eq.${userId},user_id_2.eq.${userId}`)
    .eq('status', 'matched');
  if (error) throw new Error(error.message || 'Could not load your matches');
  const ids = matchedRoommateIds((data || []) as MatchRowLite[], userId);
  if (!ids.length) return [];
  const { data: users } = await supabase.from('users').select('id, display_name, avatar_url, role').in('id', ids);
  const byId = new Map<string, any>(((users || []) as any[]).map((u) => [u.id, u]));
  return ids
    .map((id) => byId.get(id))
    .filter((u) => u && (u.role || 'renter') === 'renter')
    .map((u) => ({ id: u.id, name: displayNameOf(u, 'Roommate'), photo: u.avatar_url || null }));
}

export async function getGroupInviteState(groupId: string): Promise<{ memberIds: Set<string>; invitedIds: Set<string> }> {
  const [{ data: members }, { data: invites }] = await Promise.all([
    supabase.from('group_members').select('user_id, status').eq('group_id', groupId),
    supabase.from('group_invites').select('invitee_id').eq('group_id', groupId).eq('status', 'pending'),
  ]);
  return {
    memberIds: new Set(((members || []) as any[]).filter((m) => (m.status || 'active') === 'active').map((m) => m.user_id)),
    invitedIds: new Set(((invites || []) as any[]).map((i) => i.invitee_id).filter(Boolean)),
  };
}
