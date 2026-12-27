/**
 * Renters the signed-in renter can invite into a new group: mutual roommate matches and active renter 1:1 chats.
 * Same connection rule the server enforces for invite_to_group (private.renter_dm_match): a mutual match, or a renter
 * 1:1 chat with messages; never listing/contact-host threads or support threads.
 * Privacy: reads only public columns (display name, avatar, budget range, preferred neighborhoods). Never work address,
 * income, contact details, or protected attributes.
 */
import { supabase } from '../lib/supabase';
import { displayNameOf } from '../utils/displayName';
import { neighborhoodsOf, type RenterCandidate } from '../utils/streamlinedCreateGroup';

export async function getGroupRenterCandidates(userId: string): Promise<RenterCandidate[]> {
  if (!userId) return [];
  const { data: rows, error } = await supabase
    .from('matches')
    .select('id, user_id_1, user_id_2, status, listing_id, is_support_thread, created_at')
    .or(`user_id_1.eq.${userId},user_id_2.eq.${userId}`)
    .is('listing_id', null)
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message || 'Could not load your matches');

  const matches = ((rows || []) as any[]).filter((m) => m && !m.listing_id && !m.is_support_thread);
  const sourceById = new Map<string, 'match' | 'chat'>();
  const pendingChatMatchIds: string[] = [];
  const otherOf = (m: any) => (m.user_id_1 === userId ? m.user_id_2 : m.user_id_2 === userId ? m.user_id_1 : null);

  for (const m of matches) {
    const other = otherOf(m);
    if (!other || other === userId) continue;
    if (m.status === 'matched') sourceById.set(other, 'match');
    else if (!sourceById.has(other)) pendingChatMatchIds.push(m.id);
  }

  if (pendingChatMatchIds.length) {
    const { data: msgs } = await supabase.from('messages').select('match_id').in('match_id', pendingChatMatchIds).limit(2000);
    const withMessages = new Set(((msgs || []) as any[]).map((x) => x.match_id));
    for (const m of matches) {
      const other = otherOf(m);
      if (!other || other === userId || sourceById.has(other)) continue;
      if (withMessages.has(m.id)) sourceById.set(other, 'chat');
    }
  }

  const ids = [...sourceById.keys()];
  if (!ids.length) return [];

  const [{ data: users }, { data: profiles }] = await Promise.all([
    supabase.from('users').select('id, display_name, avatar_url, role, neighborhood, preferred_neighborhoods').in('id', ids),
    supabase.from('profiles').select('user_id, budget_min, budget_max, preferred_neighborhoods').in('user_id', ids),
  ]);
  const profileById = new Map<string, any>(((profiles || []) as any[]).map((p) => [p.user_id, p]));

  const order = new Map(ids.map((id, i) => [id, i]));
  return ((users || []) as any[])
    .filter((u) => u && (u.role || 'renter') === 'renter')
    .map((u) => {
      const p = profileById.get(u.id) || {};
      let neighborhoods = neighborhoodsOf(p.preferred_neighborhoods);
      if (!neighborhoods.length) neighborhoods = neighborhoodsOf(u.preferred_neighborhoods);
      if (!neighborhoods.length && u.neighborhood) neighborhoods = [String(u.neighborhood)];
      return {
        id: u.id,
        name: displayNameOf(u, 'Roommate'),
        photo: u.avatar_url || null,
        budgetMin: p.budget_min ?? null,
        budgetMax: p.budget_max ?? null,
        neighborhoods,
        source: sourceById.get(u.id) || 'match',
      } as RenterCandidate;
    })
    .sort((a, b) => (a.source === b.source ? (order.get(a.id)! - order.get(b.id)!) : a.source === 'match' ? -1 : 1));
}
