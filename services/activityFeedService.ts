import { supabase } from '../lib/supabase';

export interface FeedEvent {
  id: string;
  userId: string;
  eventType: string;
  title: string;
  body?: string;
  metadata: Record<string, any>;
  read: boolean;
  actionUrl?: string;
  createdAt: string;
}

export async function getFeedEvents(
  userId: string,
  limit = 30,
  offset = 0,
  filter?: 'all' | 'matches' | 'groups' | 'listings' | 'social'
): Promise<FeedEvent[]> {
  let query = supabase
    .from('activity_feed')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  const tabTypes: Record<string, string[]> = {
    matches: ['new_match', 'match_milestone', 'compatibility_update'],
    groups: ['group_invite', 'group_join', 'group_joined', 'group_declined', 'group_removed', 'group_message', 'group_member_added', 'group_formed', 'group_property_linked'],
    listings: ['listing_saved', 'listing_price_drop', 'listing_new_in_area', 'listing_match', 'host_reply'],
    social: ['profile_view', 'roommate_moved', 'testimonial_received'],
  };
  if (filter && filter !== 'all' && tabTypes[filter]) {
    query = query.in('event_type', tabTypes[filter]);
  }

  const { data, error } = await query;
  if (error) throw error;
  const feedRows = (data || []).map(mapFeedEvent);
  if (feedRows.length > 0 || offset > 0) return feedRows;

  // Fallback to notifications table so Activity isn't empty when activity_feed has no writers yet.
  const { data: notifs, error: nErr } = await supabase
    .from('notifications')
    .select('id, user_id, type, title, body, data, read, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (nErr || !notifs?.length) return feedRows;

  const mapped = notifs
    .map(mapNotificationToFeedEvent)
    .filter((ev) => !filter || filter === 'all' || !tabTypes[filter] || tabTypes[filter].includes(ev.eventType));

  // Hydrate generic "You matched with someone!" match rows from safe users.display_name (no sensitive host-facing fields).
  const missingNameIds = Array.from(new Set(
    mapped
      .filter((ev) => ev.eventType === 'new_match' && isGenericMatchBody(ev.body))
      .map((ev) => ev.metadata?.other_user_id || ev.metadata?.otherUserId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0),
  ));
  if (missingNameIds.length > 0) {
    try {
      const { data: userRows } = await supabase
        .from('users')
        .select('id, display_name')
        .in('id', missingNameIds);
      const nameById = new Map<string, string>();
      for (const row of (userRows || []) as Array<{ id?: string; display_name?: string | null }>) {
        const clean = String(row?.display_name || '').trim();
        if (row?.id && clean) nameById.set(row.id, clean);
      }
      return mapped.map((ev) => {
        if (ev.eventType !== 'new_match' || !isGenericMatchBody(ev.body)) return ev;
        const otherId = ev.metadata?.other_user_id || ev.metadata?.otherUserId;
        const otherName = otherId ? nameById.get(otherId) : undefined;
        return otherName ? { ...ev, body: `You matched with ${otherName}!` } : ev;
      });
    } catch {
      // Keep clean fallback text if lookup fails.
    }
  }
  return mapped;
}

export async function getUnreadFeedCount(userId: string): Promise<number> {
  const { count, error } = await supabase
    .from('activity_feed')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('read', false);
  if (error) return 0;
  return count || 0;
}

export async function markFeedRead(userId: string, eventIds?: string[]) {
  let query = supabase
    .from('activity_feed')
    .update({ read: true })
    .eq('user_id', userId)
    .eq('read', false);

  if (eventIds && eventIds.length > 0) {
    const feedIds = eventIds.filter((id) => !id.startsWith('notif:'));
    if (feedIds.length === 0) return;
    query = query.in('id', feedIds);
  }

  await query;
}

export function subscribeToFeed(userId: string, onNewEvent: (event: FeedEvent) => void) {
  const channel = supabase
    .channel(`feed-${userId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'activity_feed',
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        onNewEvent(mapFeedEvent(payload.new as any));
      }
    )
    .subscribe();

  return () => { supabase.removeChannel(channel); };
}

export async function createFeedEvent(
  userId: string,
  eventType: string,
  title: string,
  body: string | null,
  metadata: Record<string, any>,
  actionUrl?: string
) {
  const { error } = await supabase
    .from('activity_feed')
    .insert({
      user_id: userId,
      event_type: eventType,
      title,
      body,
      metadata,
      action_url: actionUrl,
    });
  if (error) console.warn('[ActivityFeed] Insert failed:', error);
}

export async function createPriceDropEvents(
  listingId: string,
  listingTitle: string,
  oldPrice: number,
  newPrice: number,
  listingPhoto?: string
) {
  const { data: saves } = await supabase
    .from('saved_listings')
    .select('user_id')
    .eq('listing_id', listingId);

  if (!saves || saves.length === 0) return;

  const events = saves.map((save: any) => ({
    user_id: save.user_id,
    event_type: 'listing_price_drop',
    title: `Price dropped on ${listingTitle}`,
    body: `$${oldPrice.toLocaleString()} \u2192 $${newPrice.toLocaleString()}/mo`,
    metadata: { listingId, listingTitle, oldPrice, newPrice, photo: listingPhoto },
    action_url: `/listing/${listingId}`,
  }));

  await supabase.from('activity_feed').insert(events);
}

export async function createProfileViewSummary(userId: string, viewCount: number) {
  if (viewCount <= 0) return;
  await createFeedEvent(
    userId,
    'profile_view',
    `${viewCount} people viewed your profile`,
    'See who checked you out',
    { viewCount },
    '/profile-views'
  );
}

export async function checkMatchMilestones(matchId: string, userId: string, messageCount: number) {
  const milestones = [
    { count: 10, label: '10 messages' },
    { count: 50, label: '50 messages' },
    { count: 100, label: '100 messages' },
  ];

  for (const milestone of milestones) {
    if (messageCount === milestone.count) {
      await createFeedEvent(
        userId,
        'match_milestone',
        `${milestone.label} milestone!`,
        'Your conversation is going strong',
        { matchId, milestone: milestone.label, messageCount },
        `/match/${matchId}`
      );
    }
  }
}

export function isGenericMatchBody(body?: string | null): boolean {
  return !body || /^you matched with someone!?$/i.test(body.trim());
}

export interface ActivityNavTarget {
  route: 'WebChat' | 'WebGroupInfo' | 'WebListingDetail' | 'profile';
  params: Record<string, any>;
}

/**
 * Parse both app-scheme URLs (rhome://chat/<id>) and relative web paths (/match/<id>, /group/<id>/info, /listing/<id>, /l/<id>),
 * falling back to notification metadata (camelCase or snake_case).
 */
export function resolveActivityAction(
  actionUrl?: string | null,
  metadata?: Record<string, any> | null,
): ActivityNavTarget | null {
  const url = String(actionUrl || '').trim();
  if (url) {
    const schemeMatch = url.match(/^[^:]+:\/\/([^/?#]+)\/?([^?#]*)/);
    if (schemeMatch) {
      const target = schemeMatch[1];
      const rest = schemeMatch[2].split('/')[0];
      if (target === 'chat' && rest) return { route: 'WebChat', params: { matchId: rest } };
      if (target === 'group' && rest) return { route: 'WebGroupInfo', params: { id: rest, groupId: rest } };
      if (target === 'listing' && rest) return { route: 'WebListingDetail', params: { listingId: rest } };
      if (target === 'profile' && rest) return { route: 'profile', params: { userId: rest } };
    }
    const pathOnly = url.split('?')[0].split('#')[0];
    const matchPath = pathOnly.match(/^\/(?:match|chat)\/([^/]+)$/);
    if (matchPath) return { route: 'WebChat', params: { matchId: matchPath[1] } };
    const groupPath = pathOnly.match(/^\/group\/([^/]+)(?:\/info)?$/);
    if (groupPath) return { route: 'WebGroupInfo', params: { id: groupPath[1], groupId: groupPath[1] } };
    const listingPath = pathOnly.match(/^\/(?:listing|l)\/([^/]+)$/);
    if (listingPath) return { route: 'WebListingDetail', params: { listingId: listingPath[1] } };
    const profilePath = pathOnly.match(/^\/profile\/([^/]+)$/);
    if (profilePath) return { route: 'profile', params: { userId: profilePath[1] } };
  }
  const d = metadata || {};
  const matchId = d.matchId || d.match_id;
  if (matchId) return { route: 'WebChat', params: { matchId: String(matchId) } };
  const groupId = d.groupId || d.group_id;
  if (groupId) return { route: 'WebGroupInfo', params: { id: String(groupId), groupId: String(groupId) } };
  const listingId = d.listingId || d.listing_id;
  if (listingId) return { route: 'WebListingDetail', params: { listingId: String(listingId) } };
  const userId = d.other_user_id || d.otherUserId;
  if (userId) return { route: 'profile', params: { userId: String(userId) } };
  return null;
}

export function mapNotificationToFeedEvent(n: any): FeedEvent {
  const typeMap: Record<string, string> = {
    match: 'new_match',
    super_interest: 'super_interest_received',
    interest_received: 'interest_received',
    group_invite: 'group_invite',
    group_join: 'group_join',
    group_accepted: 'group_joined',
    group_declined: 'group_declined',
    group_removed: 'group_removed',
    group_suggestion: 'group_invite',
    group_suggestion_approved: 'group_joined',
    group_message: 'group_message',
    listing_match: 'listing_match',
    price_drop: 'listing_price_drop',
  };
  const eventType = typeMap[String(n.type || '')] || String(n.type || 'notification');
  const d = n.data || {};
  const matchId = d.matchId || d.match_id;
  const groupId = d.groupId || d.group_id;
  const listingId = d.listingId || d.listing_id;
  const otherUserName = String(d.other_user_name || d.otherUserName || '').trim();
  const rawBody = n.body || undefined;
  const body = eventType === 'new_match' && isGenericMatchBody(rawBody) && otherUserName
    ? `You matched with ${otherUserName}!`
    : rawBody;
  const actionUrl = matchId
    ? `/match/${matchId}`
    : groupId
      ? `/group/${groupId}/info`
      : listingId
        ? `/listing/${listingId}`
        : undefined;
  return {
    id: `notif:${n.id}`,
    userId: n.user_id,
    eventType,
    title: n.title || 'Activity update',
    body,
    metadata: d,
    read: !!n.read,
    actionUrl,
    createdAt: n.created_at,
  };
}

function mapFeedEvent(row: any): FeedEvent {
  return {
    id: row.id,
    userId: row.user_id,
    eventType: row.event_type,
    title: row.title,
    body: row.body,
    metadata: row.metadata || {},
    read: row.read,
    actionUrl: row.action_url,
    createdAt: row.created_at,
  };
}
