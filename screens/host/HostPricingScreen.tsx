import React from 'react';
import ManageSubscriptionPanel from '../../components/batch8/ManageSubscriptionPanel';

// Retired in Redesign Batch 8. Existing routes open the combined Manage subscription screen.
// When merging Batch 3, keep its redesigned pricing for normal visits and render this panel for legacyManagement.
export const HostPricingScreen = () => <ManageSubscriptionPanel />;
export default HostPricingScreen;
