import React, { useState } from 'react';
import { Text, Platform, Linking } from 'react-native';
import { createBillingPortalUrl, openBillingPortal } from '../../services/billingPortalService';
import { B8Card, B8Text, B8Button } from './b8primitives';

function formatPortalError(e: any): string {
  const msg = String(e?.message || '');
  if (/approved rhome domain/i.test(msg)) {
    return 'Stripe billing portal is available on rhomeapp.io (preview domains are not yet enabled in the billing edge function).';
  }
  return msg || 'Could not open Stripe portal';
}

/** Opens the existing billing portal; it does not start a checkout or charge anyone. */
export default function BillingPortalB8({ testID = 'billing-portal' }: { testID?: string }) {
  const [portalLoading, setPortalLoading] = useState(false);
  const [portalError, setPortalError] = useState<string | null>(null);
  const onOpen = async () => {
    if (portalLoading) return;
    setPortalLoading(true);
    setPortalError(null);
    try {
      if (Platform.OS === 'web') await openBillingPortal();
      else {
        const url = await createBillingPortalUrl('https://rhomeapp.io/profile/subscription');
        await Linking.openURL(url);
      }
    } catch (e: any) {
      const msg = formatPortalError(e);
      setPortalError(msg);
    } finally {
      setPortalLoading(false);
    }
  };
  return (
    <B8Card title="Billing portal" testID={testID}>
      <B8Text muted>View stored payment methods and invoices in the billing portal.</B8Text>
      {portalError ? <Text accessibilityRole="alert" testID="billing-portal-error" style={{ color: '#B91C1C', fontSize: 14 }}>{portalError}</Text> : null}
      <B8Button label={portalLoading ? 'Opening Stripe portal…' : 'Open Stripe portal'} variant="outline" disabled={portalLoading} onPress={onOpen} testID={testID + '-open'} style={{ alignSelf: 'flex-start', marginTop: 12 }} />
    </B8Card>
  );
}
