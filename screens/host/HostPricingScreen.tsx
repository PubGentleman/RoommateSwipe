import React from 'react';
import NativeHostPricingRedesign from './NativeHostPricingRedesign';
import ManageSubscriptionPanel from '../../components/batch8/ManageSubscriptionPanel';

// Normal visits show Redesign Batch 3 pricing; management visits show Batch 8 Manage subscription.
export const HostPricingScreen = ({ route }: { route?: { params?: { legacyManagement?: boolean } } } = {}) =>
  route?.params?.legacyManagement ? <ManageSubscriptionPanel /> : <NativeHostPricingRedesign />;
export default HostPricingScreen;
