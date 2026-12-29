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
import { rowPassesBasics } from '../utils/deckBasics';
import { isWithinActivityCutoff } from '../utils/activityDecay';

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

/**
 * Other discoverable Rhome renters for the in-place Create Group picker (Dec 28 2026), so a renter with 0 matches can
 * still browse and pick people without leaving Create Group. Same public roommate pool as the swipe deck (renters who
 * finished onboarding), minus yourself, blocked users (both ways) and people you reported.
 * Fair Housing: no protected-class filtering (no gender, age, etc.); occupation is display-only.
 * Privacy: public columns only (display name, avatar, occupation, budget range, preferred neighborhoods).
 * Note: invite_to_group only delivers in-app invites to matches / renter chats, so these renters are marked 'discover'
 * and the screens tell the creator to share the invite link with them instead of calling the RPC.
 */

export async function getDiscoverableGroupRenters(userId: string, limit = 60): Promise<RenterCandidate[]> {
  if (!userId) return [];
  const [blocked, blockedBy, reports] = await Promise.all([
    supabase.from('blocked_users').select('blocked_id').eq('blocker_id', userId),
    supabase.from('blocked_users').select('blocker_id').eq('blocked_id', userId),
    supabase.from('reports').select('reported_id').eq('reporter_id', userId).eq('reported_type', 'user'),
  ]);
  const exclude = new Set<string>([
    userId,
    ...((blocked.data || []) as any[]).map((b) => b.blocked_id),
    ...((blockedBy.data || []) as any[]).map((b) => b.blocker_id),
    ...((reports.data || []) as any[]).map((r) => r.reported_id),
  ].filter((id) => typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id)));

  // Same discoverability rules as the /Roommates deck (services/discoverService): renters who finished onboarding,
  // not paused, with a photo, looking for roommates, active within the deck's cutoff, not restricted, and not hidden.
  let q = supabase
    .from('users')
    .select('id, display_name, avatar_url, role, occupation, neighborhood, preferred_neighborhoods, city, last_active_at, account_restricted, profile:profiles(budget_min, budget_max, preferred_neighborhoods, photos, search_paused, apartment_search_type)')
    .eq('role', 'renter')
    .eq('onboarding_step', 'complete');
  const ex = [...exclude];
  if (ex.length) q = q.not('id', 'in', '(' + ex.join(',') + ')');
  const { data, error } = await q.order('last_active_at', { ascending: false, nullsFirst: false }).limit(limit);
  if (error) throw new Error(error.message || 'Could not load renters');

  return ((data || []) as any[])
    .filter((u) => u && u.id && !exclude.has(u.id) && (u.role || 'renter') === 'renter')
    .map((u) => ({ ...u, profile: Array.isArray(u.profile) ? u.profile[0] : u.profile }))
    .filter((u) => rowPassesBasics(u))
    .filter((u) => isWithinActivityCutoff(u.last_active_at))
    .filter((u) => u.account_restricted !== true)
    .map((u) => {
      const p = (Array.isArray(u.profile) ? u.profile[0] : u.profile) || {};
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
        occupation: typeof u.occupation === 'string' && u.occupation.trim() ? u.occupation.trim() : null,
        source: 'discover',
      } as RenterCandidate;
    });
}
