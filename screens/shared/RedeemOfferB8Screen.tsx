import React, { useState } from 'react';
import { TextInput, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { B8, B8Page, B8Card, B8Button, B8Text, BODY } from '../../components/batch8/b8ui';

/** S24 Redeem promo redirect: offer link handoff to rhomeapp.io/offer/:code. */
export default function RedeemOfferB8Screen() {
  const nav = useNavigation<any>();
  const [code, setCode] = useState('');
  const clean = code.trim().replace(/[^A-Za-z0-9_-]/g, '');
  const onContinue = () => {
    if (!clean) return;
    if (Platform.OS === 'web' && typeof window !== 'undefined') { window.location.assign('/offer/' + encodeURIComponent(clean)); return; }
    try { nav.navigate('WebOfferLink' as any, { code: clean }); } catch { /* no-op */ }
  };
  return (
    <B8Page title="Offer link" testID="redeem-offer">
      <B8Card title="Have a Rhome gift link?" testID="redeem-offer-card">
        <B8Text muted>Promo codes now open directly at rhomeapp.io/offer/CODE. Your free time starts when paid plans launch.</B8Text>
        <TextInput
          value={code}
          onChangeText={setCode}
          placeholder="Enter your offer code"
          placeholderTextColor={B8.muted}
          autoCapitalize="none"
          accessibilityLabel="Offer code"
          testID="redeem-offer-code"
          style={[{ marginTop: 12, minHeight: 48, borderWidth: 1, borderColor: B8.lineStrong, borderRadius: 12, paddingHorizontal: 14, fontSize: 16, color: B8.ink, backgroundColor: B8.card }, BODY]}
        />
        <B8Button label="Continue" variant={clean ? 'coral' : 'disabled'} disabled={!clean} onPress={onContinue} testID="redeem-offer-continue" style={{ marginTop: 12, alignSelf: 'flex-start' }} />
      </B8Card>
    </B8Page>
  );
}
