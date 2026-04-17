import React, { useState } from 'react';
import { View, Text, ScrollView, TextInput, StyleSheet } from 'react-native';
import { C, Card, Badge, Button, H2, Sub, WebPage } from './_shell';

export default function WebRedeemPromoScreen() {
  const [code, setCode] = useState('');
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');

  const apply = () => {
    if (!code.trim()) return;
    setStatus(code.toUpperCase() === 'INVALID' ? 'error' : 'success');
  };

  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 560, width: '100%', alignSelf: 'center' }}>
      <H2>🎁 Redeem promo code</H2>
      <Sub>Enter a code to unlock credits or discounts</Sub>

      <Card style={{ marginTop: 20 }}>
        <Text style={{ fontSize: 13, fontWeight: '600', color: C.ink2, marginBottom: 8 }}>Promo code</Text>
        <TextInput
          value={code}
          onChangeText={(t) => { setCode(t); setStatus('idle'); }}
          placeholder="RHOME20"
          placeholderTextColor={C.ink4}
          autoCapitalize="characters"
          style={s.input}
        />
        {status === 'success' ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 }}>
            <Badge variant="success">✓ Code applied</Badge>
            <Text style={{ fontSize: 13, color: C.ink2 }}>$20 credit added to your account</Text>
          </View>
        ) : null}
        {status === 'error' ? <Text style={{ fontSize: 13, color: C.error, marginTop: 12 }}>That code isn't valid or has expired</Text> : null}
        <Button label="Apply code" onPress={apply} full style={{ marginTop: 16 }} />
      </Card>

      <Card style={{ marginTop: 16 }}>
        <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink, marginBottom: 8 }}>Recent redemptions</Text>
        <View style={{ gap: 8 }}>
          {[
            { code: 'WELCOME10', value: '$10 credit', when: 'Mar 12' },
            { code: 'SPRING25', value: '25% off Plus', when: 'Feb 1' },
          ].map((r) => (
            <View key={r.code} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.lineLight }}>
              <View>
                <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink }}>{r.code}</Text>
                <Text style={{ fontSize: 11, color: C.ink3 }}>{r.when}</Text>
              </View>
              <Text style={{ fontSize: 13, fontWeight: '700', color: C.success }}>{r.value}</Text>
            </View>
          ))}
        </View>
      </Card>
    </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  input: { height: 52, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.bg, fontSize: 18, fontWeight: '700', color: C.ink, letterSpacing: 2, ...(({ outlineStyle: 'none' } as any)) },
});
