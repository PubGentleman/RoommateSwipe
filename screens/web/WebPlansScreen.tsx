import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';

const PLANS = [
  { id: 'free', name: 'Free', price: '$0', period: '/mo', features: ['10 swipes/day', 'Basic matching', '1 active group', 'Standard support'] },
  { id: 'plus', name: 'Plus', price: '$14.99', period: '/mo', popular: true, features: ['Unlimited swipes', 'See who liked you', 'Match priorities', '5 boosts/mo', 'Priority support'] },
  { id: 'elite', name: 'Elite', price: '$29.99', period: '/mo', features: ['Everything in Plus', 'AI auto-match', 'Profile views', 'Background check', 'Concierge'] },
];

export default function WebPlansScreen() {
  const navigation = useNavigation<any>();
  const [billing, setBilling] = useState<'monthly' | 'yearly'>('monthly');
  const [selected, setSelected] = useState('plus');

  return (
    <WebPage bg={C.bg}>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 1080, width: '100%', alignSelf: 'center' }}>
      <View style={{ alignItems: 'center', marginBottom: 24 }}>
        <H2>Choose your plan</H2>
        <Sub>Cancel anytime · 7-day free trial</Sub>
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 16, padding: 4, backgroundColor: C.bg2, borderRadius: 999 }}>
          {(['monthly', 'yearly'] as const).map((b) => (
            <Pressable key={b} onPress={() => setBilling(b)} style={[s.toggle, billing === b && s.toggleActive]}>
              <Text style={[s.toggleText, billing === b && s.toggleTextActive]}>{b === 'monthly' ? 'Monthly' : 'Yearly · save 20%'}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap', justifyContent: 'center' }}>
        {PLANS.map((p) => {
          const isSelected = selected === p.id;
          const price = billing === 'yearly' && p.price !== '$0' ? `$${(parseFloat(p.price.slice(1)) * 12 * 0.8).toFixed(0)}` : p.price;
          return (
            <Pressable key={p.id} onPress={() => setSelected(p.id)} style={[s.plan, isSelected && s.planActive, p.popular && s.planPopular]}>
              {p.popular ? <View style={s.popular}><Text style={{ fontSize: 11, fontWeight: '800', color: '#fff' }}>MOST POPULAR</Text></View> : null}
              <Text style={{ fontSize: 18, fontWeight: '800', color: C.ink }}>{p.name}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginTop: 8, marginBottom: 16 }}>
                <Text style={{ fontSize: 36, fontWeight: '900', color: C.ink }}>{price}</Text>
                <Text style={{ fontSize: 14, color: C.ink3, marginBottom: 6 }}>{billing === 'yearly' ? '/yr' : p.period}</Text>
              </View>
              {p.features.map((f) => (
                <View key={f} style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                  <Text style={{ color: C.success, fontSize: 14 }}>✓</Text>
                  <Text style={{ fontSize: 13, color: C.ink2, flex: 1 }}>{f}</Text>
                </View>
              ))}
              <Button label={isSelected ? 'Selected' : 'Choose'} variant={isSelected ? 'primary' : 'outline'} onPress={() => setSelected(p.id)} full style={{ marginTop: 16 }} />
            </Pressable>
          );
        })}
      </View>

      <View style={{ alignItems: 'center', marginTop: 32 }}>
        <Button label="Continue" onPress={() => navigation.navigate('WebPayment')} />
        <Text style={{ fontSize: 12, color: C.ink3, marginTop: 12 }}>Secure payment via Stripe · No commitment</Text>
      </View>
    </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  toggle: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999 },
  toggleActive: { backgroundColor: C.bg },
  toggleText: { fontSize: 13, fontWeight: '600', color: C.ink3 },
  toggleTextActive: { color: C.ink },
  plan: { width: 280, padding: 24, borderRadius: R.lg, backgroundColor: C.bg, borderWidth: 2, borderColor: C.lineLight, position: 'relative' as any },
  planActive: { borderColor: C.primary },
  planPopular: { borderColor: C.primary },
  popular: { position: 'absolute' as any, top: -10, left: 24, backgroundColor: C.primary, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
});
