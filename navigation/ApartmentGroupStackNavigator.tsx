import { Batch5ChatAlias, Batch5ListingDetailAlias, Batch5RoommateDetailAlias, Batch5CreateAlias, Batch5PromoteAlias, Batch5ExploreAlias } from './batch5WebAliases';
import WebGroupsScreen from '../screens/web/WebGroupsScreen';
import WebMyGroupScreen from '../screens/web/WebMyGroupScreen';
import WebGroupSetupScreen from '../screens/web/WebGroupSetupScreen';
import WebGroupInfoScreen from '../screens/web/WebGroupInfoScreen';
import WebGroupInviteScreen from '../screens/web/WebGroupInviteScreen';
import WebApartmentGroupScreen from '../screens/web/WebApartmentGroupScreen';
import WebGroupApartmentSuggestionsScreen from '../screens/web/WebGroupApartmentSuggestionsScreen';
import RoommateGroupDetailScreen from '../screens/shared/RoommateGroupDetailScreen';
import GroupInviteAcceptScreen from '../screens/renter/GroupInviteAcceptScreen';
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import ApartmentGroupScreen from '../screens/renter/ApartmentGroupScreen';
import GroupSetupScreen from '../screens/renter/GroupSetupScreen';
import InviteFriendsScreen from '../screens/renter/InviteFriendsScreen';
import { useNavigation } from '@react-navigation/native';

const Stack = createNativeStackNavigator();

function GroupSetupWrapper() {
  const navigation = useNavigation<any>();
  return (
    <GroupSetupScreen
      onComplete={(groupId, inviteCode) => {
        navigation.replace('InviteFriends', { groupId, inviteCode });
      }}
      onSkip={() => navigation.goBack()}
    />
  );
}

function InviteFriendsWrapper({ route }: any) {
  const navigation = useNavigation<any>();
  const { groupId, inviteCode, groupName } = route.params || {};
  return (
    <InviteFriendsScreen
      groupId={groupId}
      inviteCode={inviteCode}
      groupName={groupName}
      onDone={() => navigation.navigate('ApartmentGroupHome')}
    />
  );
}

export const ApartmentGroupStackNavigator = () => (
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="ApartmentGroupHome" component={ApartmentGroupScreen} />
    <Stack.Screen name="GroupSetup" component={GroupSetupWrapper} />
    <Stack.Screen name="InviteFriends" component={InviteFriendsWrapper} />
    <Stack.Screen name="WebGroups" component={WebGroupsScreen} />
    <Stack.Screen name="WebMyGroup" component={WebMyGroupScreen} />
    <Stack.Screen name="WebGroupSetup" component={WebGroupSetupScreen} />
    <Stack.Screen name="WebNewGroup" component={Batch5CreateAlias} />
    <Stack.Screen name="WebGroupInfo" component={WebGroupInfoScreen} />
    <Stack.Screen name="WebGroupInvite" component={WebGroupInviteScreen} />
    <Stack.Screen name="WebApartmentGroup" component={WebApartmentGroupScreen} />
    <Stack.Screen name="WebGroupApartmentSuggestions" component={WebGroupApartmentSuggestionsScreen} />
    <Stack.Screen name="WebMessages" component={Batch5ChatAlias} />
    <Stack.Screen name="WebPromoteAdmin" component={Batch5PromoteAlias} />
    <Stack.Screen name="WebRoommateGroupDetail" component={RoommateGroupDetailScreen} />
    <Stack.Screen name="WebListingDetail" component={Batch5ListingDetailAlias} />
    <Stack.Screen name="WebRoommateDetail" component={Batch5RoommateDetailAlias} />
    <Stack.Screen name="WebExplore" component={Batch5ExploreAlias} />
      <Stack.Screen name="WebAcceptGroupInvite" component={GroupInviteAcceptScreen} />
  </Stack.Navigator>
);
