import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ExploreScreen } from '../screens/renter/ExploreScreen';
import { HostPublicProfileScreen } from '../screens/renter/HostPublicProfileScreen';
import { ActivityFeedScreen } from '../screens/shared/ActivityFeedScreen';
import { EventsScreen } from '../screens/shared/EventsScreen';
import { EventDetailScreen } from '../screens/shared/EventDetailScreen';
import { SavedSearchFilters } from '../services/savedSearchService';

export type ExploreStackParamList = {
  ExploreMain: { viewListingId?: string; applySavedFilters?: SavedSearchFilters; savedSearchId?: string } | undefined;
  HostPublicProfile: {
    hostId: string;
    hostName: string;
    hostType: 'individual' | 'agent' | 'company';
  };
  ActivityFeed: undefined;
  Events: undefined;
  EventDetail: { eventId: string };
};

const Stack = createNativeStackNavigator<ExploreStackParamList>();

export const ExploreStackNavigator = () => (
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="ExploreMain" component={ExploreScreen} />
    <Stack.Screen name="HostPublicProfile" component={HostPublicProfileScreen} />
    <Stack.Screen name="ActivityFeed" component={ActivityFeedScreen} />
    <Stack.Screen name="Events" component={EventsScreen} />
    <Stack.Screen name="EventDetail" component={EventDetailScreen} />
  </Stack.Navigator>
);
