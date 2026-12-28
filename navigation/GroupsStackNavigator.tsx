import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { GroupsScreen } from '../screens/renter/GroupsScreen';
import { ChatScreen } from '../screens/shared/ChatScreen';
import { FeatureErrorBoundary } from '../components/FeatureErrorBoundary';

const ChatScreenWithBoundary = React.memo((props: any) => (
  <FeatureErrorBoundary featureName="Chat"><ChatScreen {...props} /></FeatureErrorBoundary>
));
import { CreateGroupScreen } from '../screens/shared/CreateGroupScreen';
import { GroupInviteScreen } from '../screens/shared/GroupInviteScreen';
import { PromoteAdminScreen } from '../screens/shared/PromoteAdminScreen';
import { ListingGroupsScreen } from '../screens/shared/ListingGroupsScreen';
import { GroupInfoScreen } from '../screens/shared/GroupInfoScreen';
import { InterestedUsersScreen } from '../screens/shared/InterestedUsersScreen';
import ApartmentPreferencesScreen from '../screens/shared/ApartmentPreferencesScreen';
import GroupApartmentSuggestionsScreen from '../screens/renter/GroupApartmentSuggestionsScreen';
import { AIGroupInviteScreen } from '../screens/shared/AIGroupInviteScreen';
import { CompanyGroupInviteScreen } from '../screens/shared/CompanyGroupInviteScreen';
import { PiGroupInviteScreen } from '../screens/renter/PiGroupInviteScreen';
import { PiReplacementVoteScreen } from '../screens/renter/PiReplacementVoteScreen';
import MyGroupScreen from '../screens/renter/MyGroupScreen';
import GroupInviteAcceptScreen from '../screens/renter/GroupInviteAcceptScreen';
import GroupSetupScreen from '../screens/renter/GroupSetupScreen';
import InviteFriendsScreen from '../screens/renter/InviteFriendsScreen';
import OpenGroupsScreen from '../screens/renter/OpenGroupsScreen';
import GroupRequestScreen from '../screens/renter/GroupRequestScreen';
import GroupRequestReviewScreen from '../screens/renter/GroupRequestReviewScreen';
import { EventsScreen } from '../screens/shared/EventsScreen';
import RoommateGroupDetailScreen from '../screens/shared/RoommateGroupDetailScreen';
import { EventDetailScreen } from '../screens/shared/EventDetailScreen';
import { CreateEventScreen } from '../screens/shared/CreateEventScreen';
import { RoommateProfile, OpenGroupListing } from '../types/models';

export type GroupsStackParamList = {
  GroupsList: undefined;
  Chat: {
    conversationId: string;
    otherUser?: RoommateProfile;
    inquiryGroup?: any;
  };
  CreateGroup: {
    matchedUserId?: string;
    matchedUserName?: string;
    preselectedListingId?: string;
  };
  GroupInvite: {
    groupId: string;
    groupName: string;
    listingId?: string | null;
  };
  PromoteAdmin: {
    groupId: string;
    groupName: string;
  };
  ListingGroups: {
    listingId: string;
  };
  GroupInfo: {
    groupId: string;
    groupName?: string;
  };
  RoommateGroupDetail: { groupId: string; listing?: OpenGroupListing };
  InterestedUsers: {
    groupId: string;
    groupName: string;
  };
  ApartmentPreferences: undefined;
  GroupApartmentSuggestions: {
    groupId: string;
    isNewlyComplete?: boolean;
  };
  AIGroupInvite: {
    groupId: string;
  };
  CompanyGroupInvite: {
    listingId: string;
    groupId: string;
  };
  PiGroupInvite: {
    groupId?: string;
  };
  PiReplacementVote: {
    groupId: string;
  };
  MyGroup: undefined;
  GroupInviteAccept: {
    inviteCode: string;
  };
  GroupSetup: undefined;
  OpenGroups: undefined;
  GroupRequest: {
    group: OpenGroupListing;
  };
  GroupRequestReview: {
    groupId: string;
    groupType: 'pi_auto' | 'preformed';
    isLead?: boolean;
    memberCount?: number;
  };
  InviteFriends: {
    groupId: string;
    inviteCode: string;
    groupName?: string;
  };
  Events: undefined;
  EventDetail: { eventId: string };
  CreateEvent: { groupId?: string };
};

const Stack = createNativeStackNavigator<GroupsStackParamList>();

export const GroupsStackNavigator = () => {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="GroupsList" component={GroupsScreen} />
      <Stack.Screen name="Chat" component={ChatScreenWithBoundary} />
      <Stack.Screen name="CreateGroup" component={CreateGroupScreen} />
      <Stack.Screen name="GroupInvite" component={GroupInviteScreen} />
      <Stack.Screen name="PromoteAdmin" component={PromoteAdminScreen} />
      <Stack.Screen name="ListingGroups" component={ListingGroupsScreen} />
      <Stack.Screen name="GroupInfo" component={GroupInfoScreen} />
      <Stack.Screen name="RoommateGroupDetail" component={RoommateGroupDetailScreen} />
      <Stack.Screen name="InterestedUsers" component={InterestedUsersScreen} />
      <Stack.Screen name="ApartmentPreferences" component={ApartmentPreferencesScreen} />
      <Stack.Screen name="GroupApartmentSuggestions" component={GroupApartmentSuggestionsScreen} />
      <Stack.Screen name="AIGroupInvite" component={AIGroupInviteScreen} />
      <Stack.Screen name="CompanyGroupInvite" component={CompanyGroupInviteScreen} />
      <Stack.Screen name="PiGroupInvite" component={PiGroupInviteScreen} />
      <Stack.Screen name="PiReplacementVote" component={PiReplacementVoteScreen} />
      <Stack.Screen name="MyGroup" component={MyGroupScreen} />
      <Stack.Screen name="GroupInviteAccept" component={GroupInviteAcceptScreen} />
      <Stack.Screen name="OpenGroups" component={OpenGroupsScreen} />
      <Stack.Screen name="GroupRequest" component={GroupRequestScreen} />
      <Stack.Screen name="GroupRequestReview" component={GroupRequestReviewScreen} />
      <Stack.Screen name="Events" component={EventsScreen} />
      <Stack.Screen name="EventDetail" component={EventDetailScreen} />
      <Stack.Screen name="CreateEvent" component={CreateEventScreen} />
      <Stack.Screen name="GroupSetup">
        {({ navigation: nav }) => (
          <GroupSetupScreen
            onComplete={(groupId, inviteCode) => {
              nav.replace('InviteFriends', { groupId, inviteCode });
            }}
            onSkip={() => nav.goBack()}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="InviteFriends">
        {({ route, navigation: nav }) => (
          <InviteFriendsScreen
            groupId={route.params.groupId}
            inviteCode={route.params.inviteCode}
            groupName={route.params.groupName}
            onDone={() => nav.navigate('GroupsList')}
          />
        )}
      </Stack.Screen>
    </Stack.Navigator>
  );
};
