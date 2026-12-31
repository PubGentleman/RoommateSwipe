import { Batch5ChatAlias, Batch5ListingDetailAlias, Batch5RoommateDetailAlias, Batch5CreateAlias, Batch5PromoteAlias, Batch5ExploreAlias } from './batch5WebAliases';
import WebGroupsScreen from '../screens/web/WebGroupsScreen';
import WebMyGroupScreen from '../screens/web/WebMyGroupScreen';
import WebGroupSetupScreen from '../screens/web/WebGroupSetupScreen';
import WebGroupInfoScreen from '../screens/web/WebGroupInfoScreen';
import WebGroupInviteScreen from '../screens/web/WebGroupInviteScreen';
import WebApartmentGroupScreen from '../screens/web/WebApartmentGroupScreen';
import WebGroupApartmentSuggestionsScreen from '../screens/web/WebGroupApartmentSuggestionsScreen';
import WebPiInviteScreen from '../screens/web/WebPiInviteScreen';
import RoommateGroupDetailScreen from '../screens/shared/RoommateGroupDetailScreen';
import GroupInviteAcceptScreen from '../screens/renter/GroupInviteAcceptScreen';
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { MessagesScreen } from '../screens/shared/MessagesScreen';
import { ChatScreen } from '../screens/shared/ChatScreen';
import { FeatureErrorBoundary } from '../components/FeatureErrorBoundary';

const ChatScreenWithBoundary = React.memo((props: any) => (
  <FeatureErrorBoundary featureName="Chat"><ChatScreen {...props} /></FeatureErrorBoundary>
));
import { CreateGroupScreen } from '../screens/shared/CreateGroupScreen';
import { GroupInviteScreen } from '../screens/shared/GroupInviteScreen';
import { PromoteAdminScreen } from '../screens/shared/PromoteAdminScreen';
import { ListingGroupsScreen } from '../screens/shared/ListingGroupsScreen';
import { HostGroupOutreachScreen } from '../screens/host/HostGroupOutreachScreen';
import { GroupInfoScreen } from '../screens/shared/GroupInfoScreen';
import { RoommateProfile } from '../types/models';
import ConversationMediaScreen from '../screens/shared/ConversationMediaScreen';

export type HostMessagesStackParamList = {
  MessagesList: { role: 'host' | 'agent' | 'company' };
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
  HostGroupOutreach: {
    listingId: string;
    listingTitle: string;
  };
  GroupInfo: {
    groupId: string;
    groupName?: string;
  };
  ConversationMedia: { matchId: string; title?: string };
};

const Stack = createNativeStackNavigator<HostMessagesStackParamList>();

export const HostMessagesStackNavigator = ({ route }: any) => {
  const passedRole = route?.params?.role || 'host';
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen
        name="MessagesList"
        component={MessagesScreen}
        initialParams={{ role: passedRole }}
      />
      <Stack.Screen name="Chat" component={ChatScreenWithBoundary} />
      <Stack.Screen name="CreateGroup" component={CreateGroupScreen} />
      <Stack.Screen name="GroupInvite" component={GroupInviteScreen} />
      <Stack.Screen name="PromoteAdmin" component={PromoteAdminScreen} />
      <Stack.Screen name="ListingGroups" component={ListingGroupsScreen} />
      <Stack.Screen name="HostGroupOutreach" component={HostGroupOutreachScreen} />
      <Stack.Screen name="GroupInfo" component={GroupInfoScreen} />
      <Stack.Screen name="ConversationMedia" component={ConversationMediaScreen} />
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
};
