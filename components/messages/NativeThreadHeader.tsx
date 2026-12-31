import { SharedThreadHeader } from './SharedThread';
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
    <SharedThreadHeader
  name={name}
  avatarUrl={photo}
  verified={!!(!isGroup && isVerifiedStatus(verification as any))}
  subtitle={<>
            {!showListing ? <Text numberOfLines={1} ellipsizeMode="tail" style={sub}>{subtitle}</Text> : null}
          

      {!isGroup ? (
        <ThreadContextLines
          mode="desktop"
          subRow={false}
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
    
</>}
  onProfile={openProfile}
  profileLabel={isGroup ? 'View group info: ' + name : 'View profile of ' + name}
  showBack={true}
  onBack={() => navigation.goBack()}
  backTestID={"chat-back"}
  onPi={onPi}
  onMenu={onMore}
  menuLabel={MC.MSG_MORE_A11Y}
  menuTestID={"chat-more-options"}
  topInset={topInset}
/>

  );
}
