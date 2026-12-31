import React from 'react';
import { Platform } from 'react-native';
import WebPricingScreen from './marketing/WebPricingScreen';
import ManageSubscriptionPanel from '../../components/batch8/ManageSubscriptionPanel';

// Normal web visits show Redesign Batch 3 pricing. Management visits show Batch 8 Manage subscription.
export default function WebHostPricingScreen({ route }: { route?: { params?: { legacyManagement?: boolean } } }) {
  if (Platform.OS === 'web' && !route?.params?.legacyManagement) {
    return <WebPricingScreen />;
  }
  return <ManageSubscriptionPanel />;
}
