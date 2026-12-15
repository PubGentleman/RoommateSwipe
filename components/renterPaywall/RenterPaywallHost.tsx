/**
 * Mounted once (App.tsx, inside the navigation + RevenueCat providers). Opens the renter paywall whenever
 * requestRenterPaywall() fires. Renders nothing while the client switch is OFF. Buying logic: hooks/useRenterPurchase.ts.
 */
import React, { useEffect, useState, useCallback } from 'react';
import { Modal, Platform, useWindowDimensions, View } from 'react-native';
import { RENTER_PAYWALL_ENABLED } from '../../constants/renterPaywall';
import { onRenterPaywallRequest, type PaywallReason } from '../../utils/renterPaywallEvents';
import { RenterPaywallView } from './RenterPaywallView';
import { useRenterPurchase } from '../../hooks/useRenterPurchase';

export function RenterPaywallHost() {
  if (!RENTER_PAYWALL_ENABLED) return null;
  return <RenterPaywallHostInner />;
}

function RenterPaywallHostInner() {
  const [reason, setReason] = useState<PaywallReason | null>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const buy = useRenterPurchase({ active: open, onUnlocked: close });
  const { width } = useWindowDimensions();

  useEffect(() => onRenterPaywallRequest((r) => { setReason(r); buy.reset(); setOpen(true); }), [buy.reset]);

  if (!open) return null;
  const wide = Platform.OS === 'web' && width >= 768;
  return (
    <Modal visible transparent={Platform.OS === 'web'} animationType="slide" onRequestClose={close}>
      <View style={wide ? { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 } : { flex: 1, backgroundColor: '#fff' }}>
        <View style={wide ? { backgroundColor: '#fff', borderRadius: 20, maxHeight: '92%', overflow: 'hidden', maxWidth: 960, width: '100%', alignSelf: 'center' } : { flex: 1 }}>
          <RenterPaywallView
            platform={buy.platform}
            reason={reason}
            currentTier={buy.tier}
            busy={buy.busy}
            error={buy.error}
            notice={buy.notice}
            wide={wide}
            onBuy={buy.onBuy}
            onRestore={buy.onRestore}
            onManage={buy.onManage}
            onClose={close}
          />
        </View>
      </View>
    </Modal>
  );
}

export default RenterPaywallHost;
