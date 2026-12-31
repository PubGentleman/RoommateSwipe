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
    <Stack.Screen name={"WebGroups" as any} component={WebGroupsScreen} />
    <Stack.Screen name={"WebMyGroup" as any} component={WebMyGroupScreen} />
    <Stack.Screen name={"WebGroupSetup" as any} component={WebGroupSetupScreen} />
    <Stack.Screen name={"WebNewGroup" as any} component={Batch5CreateAlias} />
    <Stack.Screen name={"WebGroupInfo" as any} component={WebGroupInfoScreen} />
    <Stack.Screen name={"WebGroupInvite" as any} component={WebGroupInviteScreen} />
    <Stack.Screen name={"WebApartmentGroup" as any} component={WebApartmentGroupScreen} />
    <Stack.Screen name={"WebGroupApartmentSuggestions" as any} component={WebGroupApartmentSuggestionsScreen} />
    <Stack.Screen name={"WebMessages" as any} component={Batch5ChatAlias} />
    <Stack.Screen name={"WebPromoteAdmin" as any} component={Batch5PromoteAlias} />
    <Stack.Screen name={"WebRoommateGroupDetail" as any} component={RoommateGroupDetailScreen} />
    <Stack.Screen name={"WebListingDetail" as any} component={Batch5ListingDetailAlias} />
    <Stack.Screen name={"WebRoommateDetail" as any} component={Batch5RoommateDetailAlias} />
    <Stack.Screen name={"WebExplore" as any} component={Batch5ExploreAlias} />
      <Stack.Screen name={"WebAcceptGroupInvite" as any} component={GroupInviteAcceptScreen} />
  </Stack.Navigator>
);
