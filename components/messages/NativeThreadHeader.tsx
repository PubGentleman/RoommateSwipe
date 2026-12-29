import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useVerificationStatus } from '../../hooks/useVerificationStatuses';
import { isVerifiedStatus } from '../../utils/verificationBadges';
import { M3, MessagesAvatar, VerifiedIcon, PiPill, IconButton } from './MessagesD3';
import { ThreadContextLines } from './ThreadContextLines';
import * as MC from '../../constants/messagesCopy';

export function NativeThreadHeader({
  navigation, conversationId, otherUser, viewer, hostInfo, groupName, groupCount,
  listingId, listingTitle, topInset, onPi, onMore,
}: {
  navigation: any; conversationId: string; otherUser?: any; viewer?: any;
  hostInfo?: { hostType: 'individual' | 'company' | 'agent'; companyName?: string } | null;
  groupName?: string; groupCount: number; listingId?: string | null; listingTitle?: string | null;
  topInset: number; onPi: () => void; onMore: () => void;
}) {
  const isGroup = conversationId.startsWith('group-');
  const name = isGroup ? (groupName || 'Group chat') : (otherUser?.name || 'Conversation');
  const photo = isGroup ? null : (otherUser?.photos?.[0] || otherUser?.profilePicture || null);
  const verification = useVerificationStatus(!isGroup && otherUser?.id ? otherUser.id : null);
  const isHost = !!hostInfo;
  const city = otherUser?.city || otherUser?.location || null;
  const kind = hostInfo?.hostType === 'agent' ? 'Agent'
    : hostInfo?.hostType === 'company' ? (hostInfo.companyName || 'Property Management')
    : isHost ? 'Host'
    : (viewer?.role === 'host' && otherUser?.role === 'renter') ? 'Renter' : 'Roommate';
  const subtitle = isGroup
    ? (groupCount > 0 ? 'Group chat · ' + groupCount + (groupCount === 1 ? ' member' : ' members') : 'Group chat')
    : kind + (typeof city === 'string' && city ? ' · ' + city : '');
  const showListing = !isGroup && !!listingId;

  const openProfile = () => {
    try {
      if (isGroup) {
        navigation.navigate('GroupInfo', { groupId: conversationId.replace('group-', ''), groupName: name });
        return;
      }
      if (!otherUser?.id) return;
      const tab = navigation.getParent?.() || navigation;
      if (isHost || (showListing && viewer?.role !== 'host')) {
        if (viewer?.role === 'host') {
          tab.navigate('Profile', { screen: 'HostPublicProfile', params: { hostId: otherUser.id, hostName: name, hostType: hostInfo?.hostType || 'individual' } });
        } else {
          tab.navigate('Explore', { screen: 'HostPublicProfile', params: { hostId: otherUser.id, hostName: name, hostType: hostInfo?.hostType || 'individual' } });
        }
      } else if (viewer?.role === 'host') {
        tab.navigate('Dashboard', { screen: 'RenterProfileDetail', params: { renter: { id: otherUser.id, name, photos: photo ? [photo] : [] } } });
      } else {
        tab.navigate('Roommates', { screen: 'RoommatesList', params: { viewUserId: otherUser.id } });
      }
    } catch { /* no-op */ }
  };

  const sub = { fontSize: 14, lineHeight: 20, color: M3.secondary };
  return (
    <View testID="chat-header" style={{ backgroundColor: '#FFFFFF', paddingTop: topInset, borderBottomWidth: 1, borderBottomColor: M3.hairline }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: showListing ? 56 : 64, paddingHorizontal: 8 }}>
        <IconButton icon="chevron-left" label="Back" testID="chat-back" onPress={() => navigation.goBack()} />
        <Pressable
          onPress={openProfile}
          accessibilityRole="button"
          accessibilityLabel={isGroup ? 'View group info: ' + name : 'View profile of ' + name}
          testID="chat-view-profile"
          style={{ flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 }}
        >
          <MessagesAvatar uri={photo} name={name} size={36} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text numberOfLines={1} ellipsizeMode="tail" style={{ fontSize: 17, fontWeight: '700', color: M3.ink, flexShrink: 1 }}>{name}</Text>
              <VerifiedIcon verified={!isGroup && isVerifiedStatus(verification as any)} />
            </View>
            {!showListing ? <Text numberOfLines={1} ellipsizeMode="tail" style={sub}>{subtitle}</Text> : null}
          </View>
        </Pressable>
        <PiPill onPress={onPi} />
        <IconButton icon="more-vertical" label={MC.MSG_MORE_A11Y} testID="chat-more-options" onPress={onMore} />
      </View>
      {!isGroup ? (
        <ThreadContextLines
          mode="stack"
          indent={100}
          listingText={showListing ? 'Listing: ' + (listingTitle || 'View listing') : null}
          onListingPress={showListing ? () => {
            const tabNav = navigation.getParent?.() || navigation;
            if (viewer?.role === 'host') tabNav.navigate('Listings', { viewListingId: listingId });
            else tabNav.navigate('Explore', { screen: 'ExploreMain', params: { viewListingId: listingId } });
          } : undefined}
          listingTestID="chat-listing-link"
          renterId={otherUser?.id || null}
        />
      ) : null}
    </View>
  );
}
