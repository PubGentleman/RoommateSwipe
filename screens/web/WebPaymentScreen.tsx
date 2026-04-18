import React from 'react';
import { View, Text, ScrollView, TextInput, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';

export default function WebPaymentScreen() {
  const navigation = useNavigation<any>();
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 980, width: '100%', alignSelf: 'center' }}>
      <H2>Checkout</H2>
      <Sub>Complete your subscription</Sub>

      <View style={{ flexDirection: 'row', gap: 24, marginTop: 24, flexWrap: 'wrap' }}>
        <Card style={{ flex: 2, minWidth: 360 }}>
          <H3>Payment method</H3>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <View style={[s.method, s.methodActive]}><Text style={{ fontSize: 14, fontWeight: '700', color: C.primary }}>💳 Card</Text></View>
            <View style={s.method}><Text style={{ fontSize: 14, fontWeight: '600', color: C.ink2 }}>🍎 Apple Pay</Text></View>
            <View style={s.method}><Text style={{ fontSize: 14, fontWeight: '600', color: C.ink2 }}>G Pay</Text></View>
          </View>

          <View style={{ marginTop: 20, gap: 12 }}>
            <Field label="Card number" placeholder="1234 5678 9012 3456" />
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1 }}><Field label="Expiry" placeholder="MM/YY" /></View>
              <View style={{ flex: 1 }}><Field label="CVC" placeholder="123" /></View>
            </View>
            <Field label="Name on card" placeholder="Jane Doe" />
            <Field label="Billing zip" placeholder="11201" />
          </View>
        </Card>

        <Card style={{ flex: 1, minWidth: 280 }}>
          <H3>Order summary</H3>
          <View style={{ marginTop: 12, gap: 10 }}>
            <Row label="Plus plan (monthly)" value="$14.99" />
            <Row label="Promo (RHOME20)" value="-$3.00" success />
            <View style={{ height: 1, backgroundColor: C.lineLight, marginVertical: 4 }} />
            <Row label="Subtotal" value="$11.99" />
            <Row label="Tax" value="$1.07" />
            <View style={{ height: 1, backgroundColor: C.lineLight, marginVertical: 4 }} />
            <Row label="Total today" value="$13.06" bold />
          </View>
          <Badge variant="success">7-day free trial</Badge>
          <Button label="Confirm & pay" onPress={() => { notify('Payment confirmed'); try { navigation.goBack(); } catch { /* no-op */ } }} full style={{ marginTop: 16 }} />
          <Text style={{ fontSize: 11, color: C.ink3, textAlign: 'center', marginTop: 10 }}>Powered by Stripe · Cancel anytime</Text>
        </Card>
      </View>
    </ScrollView>
    </WebPage>
  );
}

function Field({ label, placeholder }: { label: string; placeholder: string }) {
  return (
    <View>
      <Text style={{ fontSize: 12, fontWeight: '600', color: C.ink2, marginBottom: 6 }}>{label}</Text>
      <TextInput placeholder={placeholder} placeholderTextColor={C.ink4} style={s.input} />
    </View>
  );
}

function Row({ label, value, bold, success }: { label: string; value: string; bold?: boolean; success?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={{ fontSize: 13, color: C.ink3 }}>{label}</Text>
      <Text style={{ fontSize: bold ? 16 : 13, fontWeight: bold ? '800' : '600', color: success ? C.success : C.ink }}>{value}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  method: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, borderWidth: 1.5, borderColor: C.line },
  methodActive: { borderColor: C.primary, backgroundColor: C.primaryLight },
  input: { height: 44, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, fontSize: 14, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
});
