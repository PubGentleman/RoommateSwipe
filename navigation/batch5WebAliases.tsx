import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { ChatScreen } from '../screens/shared/ChatScreen';
import WebListingDetailScreen from '../screens/web/WebListingDetailScreen';
import WebRoommateDetailScreen from '../screens/web/WebRoommateDetailScreen';
import WebStreamlinedCreateGroupScreen from '../screens/web/WebStreamlinedCreateGroupScreen';
import WebPromoteAdminScreen from '../screens/web/WebPromoteAdminScreen';

/**
 * Native aliases for the Batch 5 web route names used by the shared renter-group screens.
 * Registered only on the native stacks so iOS and Android land on the same Batch 5 screens.
 */

export function Batch5ChatAlias(props: any) {
  const route = useRoute<any>();
  const groupId = route.params?.groupId;
  const conversationId = route.params?.conversationId || (groupId ? 'group-' + groupId : undefined);
  const nextRoute = { ...route, params: { ...(route.params || {}), conversationId } };
  return <ChatScreen {...props} route={nextRoute} />;
}

export function Batch5ListingDetailAlias() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const listingId = route.params?.listingId || route.params?.id;
  useEffect(() => {
    if (!listingId) return;
    try {
      navigation.navigate('Explore', { screen: 'ExploreMain', params: { viewListingId: listingId } });
    } catch { /* no-op */ }
  }, [listingId, navigation]);
  return <WebListingDetailScreen />;
}

export function Batch5RoommateDetailAlias() {
  return <WebRoommateDetailScreen />;
}

export function Batch5CreateAlias() {
  return <WebStreamlinedCreateGroupScreen />;
}

export function Batch5PromoteAlias() {
  return <WebPromoteAdminScreen />;
}

export const batch5NativeAliases = Platform.OS === 'web' ? [] : [
  'WebGroups',
  'WebMyGroup',
  'WebGroupSetup',
  'WebNewGroup',
  'WebGroupInfo',
  'WebGroupInvite',
  'WebApartmentGroup',
  'WebGroupApartmentSuggestions',
  'WebMessages',
  'WebPromoteAdmin',
  'WebRoommateGroupDetail',
  'WebListingDetail',
  'WebRoommateDetail',
  'WebExplore',
  'WebAcceptGroupInvite',
];

export function Batch5ExploreAlias() {
  const navigation = useNavigation<any>();
  useEffect(() => {
    try { navigation.navigate('Explore', { screen: 'ExploreMain' }); } catch { /* no-op */ }
  }, [navigation]);
  return null;
}
