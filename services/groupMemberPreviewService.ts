/**
 * Public member previews for group cards and the group detail view (Dec 27 2026).
 *
 * Source of the member list: get_group_card (id, display name, avatar, role) which only answers for discoverable groups,
 * groups the caller belongs to, or groups that invited the caller. Extra facts come from PUBLIC columns only
 * (lib/publicColumns.ts): users(age, occupation, bio, identity_verified, selfie_verified) and profiles(photos).
 * Never email, phone, work address/location, income or credit.
 */
import { supabase } from '../lib/supabase';
import { getGroupCard, type GroupCard } from './groupInviteService';
import { firstNameOf, memberFactsForViewer, type GroupCardMember } from '../utils/groupCardMembers';
import type { AgeViewer } from '../utils/ageDisplay';

export interface GroupMemberPreview extends GroupCardMember {
  firstName: string;
  age: number | null;
  occupation: string | null;
  bio: string | null;
  verified: boolean;
}

export interface GroupPreviewDetail {
  card: GroupCard | null;
  members: GroupMemberPreview[];
}

const USER_PREVIEW_SELECT = 'id, role, display_name, avatar_url, age, occupation, bio, identity_verified, selfie_verified';

async function enrich(members: GroupCardMember[], viewer: AgeViewer): Promise<GroupMemberPreview[]> {
  const ids = members.map((m) => m.id).filter(Boolean);
  const users = new Map<string, any>();
  const photos = new Map<string, string>();
  if (ids.length) {
    try {
      const { data } = await supabase.from('users').select(USER_PREVIEW_SELECT).in('id', ids);
      (data || []).forEach((u: any) => users.set(u.id, u));
    } catch { /* fall back to card names/photos */ }
    try {
      const { data } = await supabase.from('profiles').select('user_id, photos').in('user_id', ids);
      (data || []).forEach((p: any) => {
        const first = Array.isArray(p.photos) ? p.photos.find((x: any) => typeof x === 'string' && x) : null;
        if (first) photos.set(p.user_id, first);
      });
    } catch { /* no-op */ }
  }
  return members.map((m) => {
    const u = users.get(m.id) || {};
    const facts = memberFactsForViewer(viewer, { id: m.id, role: u.role || 'renter', age: u.age, occupation: u.occupation, bio: u.bio });
    const name = m.name || u.display_name || 'Member';
    return {
      id: m.id,
      name,
      firstName: firstNameOf(name),
      photo: m.photo || u.avatar_url || photos.get(m.id) || null,
      role: m.role ?? null,
      age: facts.age,
      occupation: facts.occupation,
      bio: facts.bio,
      verified: u.identity_verified === true || u.selfie_verified === true,
    };
  });
}

/** Members of one group (public fields), enriched with viewer-safe facts. */
export async function getGroupMemberPreviews(groupId: string, viewer: AgeViewer): Promise<GroupPreviewDetail> {
  const card = await getGroupCard(groupId).catch(() => null);
  const base: GroupCardMember[] = (card?.members || []).map((m) => ({ id: m.id, name: m.name, photo: m.photo, role: m.role }));
  return { card, members: await enrich(base, viewer) };
}

/** Card previews for many groups at once (avatar stack + first names on each card). */
export async function getGroupCardMembersBatch(groupIds: string[]): Promise<Record<string, GroupCardMember[]>> {
  const ids = Array.from(new Set(groupIds.filter(Boolean))).slice(0, 40);
  const out: Record<string, GroupCardMember[]> = {};
  await Promise.all(ids.map(async (id) => {
    const card = await getGroupCard(id).catch(() => null);
    out[id] = (card?.members || []).map((m) => ({ id: m.id, name: m.name, photo: m.photo || null, role: m.role }));
  }));
  return out;
}
