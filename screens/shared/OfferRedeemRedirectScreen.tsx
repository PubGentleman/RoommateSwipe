/**
 * CTO-245: the old "Redeem Code" screen is replaced by offer links. Gifts now arrive as a link
 * (rhomeapp.io/offer/...), so this route explains that and sends people to their plan.
 */
import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '../../components/VectorIcons';

export const OFFER_REDEEM_REDIRECT_COPY = {
  title: 'Gifts come as links now',
  body: 'If someone sent you a Rhome gift, open the link they shared. It adds the free time to your account.',
  plan: 'See my plan',
};

export default function OfferRedeemRedirectScreen() {
  const nav = useNavigation<any>();
  return (
    <View style={s.wrap} testID="offer-redeem-redirect">
      <View style={s.icon}><Feather name="gift" size={28} color="#111111" /></View>
      <Text accessibilityRole="header" style={s.title}>{OFFER_REDEEM_REDIRECT_COPY.title}</Text>
      <Text style={s.body}>{OFFER_REDEEM_REDIRECT_COPY.body}</Text>
      <Pressable accessibilityRole="button" style={s.btn} onPress={() => { try { nav.navigate('Profile'); } catch { try { nav.goBack(); } catch { /* no-op */ } } }}>
        <Text style={s.btnText}>{OFFER_REDEEM_REDIRECT_COPY.plan}</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#F2F3F5', alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  icon: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#FFE9E6', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '800', color: '#111111', textAlign: 'center' },
  body: { fontSize: 15, lineHeight: 22, color: '#5F6368', textAlign: 'center', maxWidth: 420 },
  btn: { minHeight: 48, borderRadius: 12, backgroundColor: '#FF5A4A', paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  btnText: { fontSize: 16, fontWeight: '700', color: '#111111' },
});
