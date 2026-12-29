import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { supabase } from '../../lib/supabase';
import { displayNameOf } from '../../utils/displayName';
import { useVerificationStatus } from '../../hooks/useVerificationStatuses';
import { isVerifiedStatus } from '../verification/VerificationStatusBadges';
import { M3, MessagesAvatar, VerifiedIcon, PiPill, IconButton } from './MessagesD3';
import { ThreadContextLines } from './ThreadContextLines';
import * as MC from '../../constants/messagesCopy';

type Person = { id: string; name: string; photo: string | null; hostType?: 'individual' | 'agent' | 'company' };

/** Spec 09 header for native inquiry threads, plus the Dec 29 gender-line addendum. */
export function NativeInquiryHeader({
  navigation, inquiry, groupId, viewerId, otherUser, topInset, onPi, onMore,
}: {
  navigation: any;
  inquiry: any;
  groupId?: string | null;
  viewerId?: string | null;
  otherUser?: any;
  topInset: number;
  onPi: () => void;
  onMore: () => void;
}) {
  const hostId: string | null = inquiry?.hostId || null;
  const viewerIsHost = !!viewerId && (viewerId === hostId);
  const [loaded, setLoaded] = useState<{ key: string; person: Person | null; renters: number; listingId: string | null; listingTitle: string | null } | null>(null);
  const key = String(groupId || inquiry?.id || '') + ':' + String(viewerId || '');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let person: Person | null = null;
      let renters = 0;
      let listingId: string | null = inquiry?.listingId || null;
      let listingTitle: string | null = inquiry?.listingTitle || null;
      try {
        let target: string | null = null;
        if (viewerIsHost) {
          if (groupId) {
            const { data } = await (supabase as any)
              .from('group_members')
              .select('user_id, role, status, users!group_members_user_id_fkey ( id, display_name, first_name, role, avatar_url )')
              .eq('group_id', groupId)
              .eq('status', 'active');
            const others = (data || []).filter((m: any) => m.user_id && m.user_id !== viewerId && m.user_id !== hostId);
            renters = others.length;
            if (others.length === 1) {
              const m = others[0];
              const u = Array.isArray(m.users) ? m.users[0] : m.users;
              target = m.user_id;
              person = { id: m.user_id, name: displayNameOf(u, 'Renter'), photo: u?.avatar_url || null };
            }
          }
        } else {
          target = hostId;
        }
        if (target && !person) {
          const { data } = await (supabase as any).from('users').select('id, display_name, first_name, avatar_url, host_type').eq('id', target).maybeSingle();
          if (data) person = { id: String(data.id), name: displayNameOf(data, viewerIsHost ? 'Renter' : (inquiry?.hostName || 'Host')), photo: data.avatar_url || null, hostType: data.host_type === 'company' ? 'company' : data.host_type === 'agent' ? 'agent' : 'individual' };
        }
        if (groupId && (!listingId || !listingTitle)) {
          const { data } = await (supabase as any)
            .from('groups')
            .select('listing_id, listings!groups_listing_id_fkey ( id, title )')
            .eq('id', groupId)
            .maybeSingle();
          const l = Array.isArray(data?.listings) ? data.listings[0] : data?.listings;
          listingId = listingId || data?.listing_id || null;
          listingTitle = listingTitle || l?.title || null;
        } else if (listingId && !listingTitle) {
          const { data } = await (supabase as any).from('listings').select('id, title').eq('id', listingId).maybeSingle();
          listingTitle = data?.title || null;
        }
      } catch {
        // Keep the values already supplied by the route.
      }
      if (!cancelled) setLoaded({ key, person, renters, listingId, listingTitle });
    })();
    return () => { cancelled = true; };
    // The inquiry object may be recreated by the parent; reload only when the thread changes.
  }, [key]);

  const data = loaded && loaded.key === key ? loaded : null;
  const fallbackPerson: Person | null = otherUser?.id && otherUser.id !== viewerId
    ? { id: String(otherUser.id), name: otherUser.name || displayNameOf(otherUser, ''), photo: otherUser.photos?.[0] || otherUser.profilePicture || null }
    : (!viewerIsHost && hostId ? { id: hostId, name: inquiry?.hostName || 'Host', photo: null } : null);
  const multiple = (data?.renters || 0) > 1;
  const person = multiple ? null : (data?.person || fallbackPerson);
  const name = person?.name || (multiple ? (inquiry?.name || 'Group chat') : '');
  const verification = useVerificationStatus(person?.id || null);
  const listingId = data?.listingId || inquiry?.listingId || null;
  const listingTitle = data?.listingTitle || inquiry?.listingTitle || null;

  const openProfile = () => {
    try {
      if (!person) {
        if (groupId) navigation.navigate('GroupInfo', { groupId, groupName: name || 'Group chat' });
        return;
      }
      const tab = navigation.getParent?.() || navigation;
      if (viewerIsHost) {
        tab.navigate('Dashboard', { screen: 'RenterProfileDetail', params: { renter: { id: person.id, name: person.name, photos: person.photo ? [person.photo] : [] } } });
      } else {
        tab.navigate('Explore', { screen: 'HostPublicProfile', params: { hostId: person.id, hostName: person.name, hostType: person.hostType || 'individual' } });
      }
    } catch { /* no-op */ }
  };

  return (
    <View testID="chat-header" style={{ backgroundColor: '#FFFFFF', paddingTop: topInset, borderBottomWidth: 1, borderBottomColor: M3.hairline }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 56, paddingHorizontal: 8 }}>
        <IconButton icon="chevron-left" label="Back" testID="chat-back" onPress={() => navigation.goBack()} />
        <Pressable
          onPress={openProfile}
          accessibilityRole="button"
          accessibilityLabel={person ? 'View profile of ' + name : 'View group info: ' + name}
          testID="chat-view-profile"
          style={{ flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 }}
        >
          <MessagesAvatar uri={person?.photo || null} name={name} size={36} />
          <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center' }}>
            <Text numberOfLines={1} ellipsizeMode="tail" style={{ fontSize: 17, fontWeight: '700', color: M3.ink, flexShrink: 1 }}>{name}</Text>
            <VerifiedIcon verified={!!person && isVerifiedStatus(verification as any)} />
          </View>
        </Pressable>
        <PiPill onPress={onPi} />
        <IconButton icon="more-vertical" label={MC.MSG_MORE_A11Y} testID="chat-more-options" onPress={onMore} />
      </View>
      <ThreadContextLines
        mode="stack"
        indent={100}
        listingText={'Listing: ' + (listingTitle || 'View listing')}
        onListingPress={listingId ? () => {
          const tabNav = navigation.getParent?.();
          if (tabNav) tabNav.navigate('Explore', { screen: 'ExploreMain', params: { viewListingId: listingId } });
        } : undefined}
        listingTestID="chat-listing-link"
        renterId={viewerIsHost && person ? person.id : null}
      />
    </View>
  );
}
