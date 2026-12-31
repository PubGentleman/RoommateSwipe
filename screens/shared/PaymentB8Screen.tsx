import React from 'react';
import { Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { BETA_MODE } from '../../constants/betaConfig';
import WebPaymentCheckoutScreen from '../web/WebPaymentCheckoutScreen';
import { B8Page, B8Card, B8Notice, B8Button, B8Text, BETA_LINE } from '../../components/batch8/b8ui';

function NativePostBetaPayment() {
  // Loaded only after beta on native; avoids a cycle through WebPaymentScreen.
  const { PaymentScreen } = require('./PaymentScreen');
  return <PaymentScreen />;
}

/** S19 Payment. During beta purchases are off and Legal's line is shown; after beta the existing checkout runs. */
export default function PaymentB8Screen(props: any) {
  const navigation = useNavigation<any>();
  if (!BETA_MODE) return Platform.OS === 'web' ? <WebPaymentCheckoutScreen {...props} /> : <NativePostBetaPayment />;
  const go = (web: string, native: string) => { try { navigation.navigate((Platform.OS === 'web' ? web : native) as any); } catch { /* no-op */ } };
  return (
    <B8Page title="Payment" testID="payment-beta">
      <B8Card title="Payment methods" testID="payment-beta-card">
        <B8Notice testID="payment-beta-line">{BETA_LINE}</B8Notice>
        <B8Text muted style={{ marginTop: 8 }}>No payment method is required during beta. Paid plans are coming soon.</B8Text>
        <B8Button label="View plans" onPress={() => go('WebPlans', 'Plans')} testID="payment-view-plans" style={{ alignSelf: 'flex-start', marginTop: 12 }} />
      </B8Card>
    </B8Page>
  );
}
