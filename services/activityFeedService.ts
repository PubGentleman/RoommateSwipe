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
    matches: ['new_match', 'super_interest_received', 'match_milestone', 'compatibility_update', 'interest_received'],
    groups: ['group_invite', 'group_join', 'group_joined', 'group_message', 'group_member_added', 'group_formed', 'group_property_linked'],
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

export function mapNotificationToFeedEvent(n: any): FeedEvent {
  const typeMap: Record<string, string> = {
    match: 'new_match',
    super_interest: 'super_interest_received',
    interest_received: 'interest_received',
    group_invite: 'group_invite',
    group_join: 'group_join',
    group_message: 'group_message',
    listing_match: 'listing_match',
    price_drop: 'listing_price_drop',
  };
  const eventType = typeMap[String(n.type || '')] || String(n.type || 'notification');
  const d = n.data || {};
  const actionUrl = d.matchId
    ? `/match/${d.matchId}`
    : d.groupId
      ? `/group/${d.groupId}/info`
      : d.listingId
        ? `/listing/${d.listingId}`
        : undefined;
  return {
    id: `notif:${n.id}`,
    userId: n.user_id,
    eventType,
    title: n.title || 'Activity update',
    body: n.body || undefined,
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
