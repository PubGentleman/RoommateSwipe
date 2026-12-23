/**
 * /invite-roommates "Invite a roommate you've matched with" picker (Dec 22 2026).
 * Pure helpers: which matches count as matched roommates, and which of my groups I can invite them into.
 */
import { isRoommateGroup, myRole, type MyGroupRow } from './groupInvite';

export interface MatchRowLite {
  id: string;
  user_id_1: string;
  user_id_2: string;
  status?: string | null;
  listing_id?: string | null;
  is_support_thread?: boolean | null;
}

/** Other user ids from mutual roommate matches (status 'matched', not a listing/contact-host thread, not support). */
export function matchedRoommateIds(rows: readonly MatchRowLite[] | null | undefined, me: string): string[] {
  const out: string[] = [];
  for (const m of rows || []) {
    if (!m || m.status !== 'matched' || m.listing_id || m.is_support_thread) continue;
    const other = m.user_id_1 === me ? m.user_id_2 : m.user_id_2 === me ? m.user_id_1 : null;
    if (!other || other === me || out.includes(other)) continue;
    out.push(other);
  }
  return out;
}

export interface PickerGroup { id: string; name: string; isAdmin: boolean }

/** My active roommate groups for the picker; groups I admin first (only admins can send invites directly). */
export function pickerGroups(groups: readonly MyGroupRow[] | null | undefined, me: string): PickerGroup[] {
  const list = (groups || [])
    .filter((g) => g && isRoommateGroup(g) && myRole(g, me) !== null)
    .map((g) => ({ id: g.id, name: (g.name || 'My group').trim() || 'My group', isAdmin: myRole(g, me) === 'admin' }));
  return [...list.filter((g) => g.isAdmin), ...list.filter((g) => !g.isAdmin)];
}

export type PickerRowState = 'invite' | 'invited' | 'in_group' | 'suggest';

export function pickerRowState(i: { inGroup: boolean; invited: boolean; isAdmin: boolean }): PickerRowState {
  if (i.inGroup) return 'in_group';
  if (i.invited) return 'invited';
  return i.isAdmin ? 'invite' : 'suggest';
}
