import React from 'react';
import { useNavigation } from '@react-navigation/native';
import { BETA_MODE } from '../../constants/betaConfig';
import BillingPortalB8 from '../../components/batch8/BillingPortalB8';
import { B8Page, B8Card, B8Notice, B8Button, B8Text, BETA_LINE } from '../../components/batch8/b8ui';

/** S19 Payment methods. Cards stay with the billing provider, both during and after beta. */
export default function WebPaymentMethodsScreen() {
  const navigation = useNavigation<any>();
  return (
    <B8Page title="Payment methods" testID="payment-methods">
      <B8Card title="Payment methods" testID="payment-methods-card">
        {BETA_MODE ? <B8Notice testID="payment-beta-line">{BETA_LINE}</B8Notice> : null}
        <B8Text muted style={{ marginTop: 8 }}>{BETA_MODE ? 'No payment method is required during beta. Paid plans are coming soon.' : 'Your payment methods are managed in the billing portal.'}</B8Text>
        <B8Button label="Manage subscription" onPress={() => navigation.navigate('WebManageSubscription' as any)} testID="payment-methods-manage" style={{ alignSelf: 'flex-start', marginTop: 12 }} />
      </B8Card>
      <BillingPortalB8 testID="payment-methods-portal" />
    </B8Page>
  );
}
