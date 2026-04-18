import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { EventsScreen } from '../screens/shared/EventsScreen';
import { EventDetailScreen } from '../screens/shared/EventDetailScreen';
import { CreateEventScreen } from '../screens/shared/CreateEventScreen';

export type EventsStackParamList = {
  EventsMain: undefined;
  EventDetail: { eventId: string };
  CreateEvent: { groupId?: string };
};

const Stack = createNativeStackNavigator<EventsStackParamList>();

export const EventsStackNavigator = () => (
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="EventsMain" component={EventsScreen} />
    <Stack.Screen name="EventDetail" component={EventDetailScreen} />
    <Stack.Screen name="CreateEvent" component={CreateEventScreen} />
  </Stack.Navigator>
);
