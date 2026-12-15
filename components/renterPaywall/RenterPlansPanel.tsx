/** Inline (non-modal) Plus / Elite plans, for the Plans screens while the renter paywall is ON. */
import React from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import { RenterPaywallView } from './RenterPaywallView';
import { useRenterPurchase } from '../../hooks/useRenterPurchase';

export function RenterPlansPanel() {
  const buy = useRenterPurchase({ active: true });
  const { width } = useWindowDimensions();
  return (
    <RenterPaywallView
      platform={buy.platform}
      currentTier={buy.tier}
      busy={buy.busy}
      error={buy.error}
      notice={buy.notice}
      wide={Platform.OS === 'web' && width >= 768}
      onBuy={buy.onBuy}
      onRestore={buy.onRestore}
      onManage={buy.onManage}
    />
  );
}
export default RenterPlansPanel;
