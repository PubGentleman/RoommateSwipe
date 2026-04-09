import React, { useState } from 'react';
import { View, TextInput, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { Feather } from '../../components/VectorIcons';
import { ThemedText } from '../../components/ThemedText';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { Spacing, BorderRadius } from '../../constants/theme';
import { redeemPromoCode } from '../../services/promoCodeService';
import { AppHeader } from '../../components/AppHeader';

export const RedeemPromoScreen = () => {
  const { theme, isDark } = useTheme();
  const { user, updateUser } = useAuth();
  const { alert } = useConfirm();
  const [code, setCode] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [redeemed, setRedeemed] = useState(false);

  const handleRedeem = async () => {
    if (!code.trim()) {
      await alert({ title: 'Enter a Code', message: 'Please enter your promo code.', variant: 'warning' });
      return;
    }
    if (!user?.id) return;

    setRedeeming(true);
    try {
      const result = await redeemPromoCode(code.trim(), user.id, user.email);
      if (result.success) {
        setRedeemed(true);
        if (result.durationMonths) {
          const expiresAt = new Date();
          expiresAt.setMonth(expiresAt.getMonth() + result.durationMonths);
          await updateUser({
            subscription: {
              plan: 'elite',
              status: 'active',
              expiresAt: expiresAt.toISOString(),
              billingCycle: 'promo',
            },
          });
        }
        await alert({ title: 'Code Redeemed', message: result.message, variant: 'success' });
      } else {
        await alert({ title: 'Invalid Code', message: result.message, variant: 'warning' });
      }
    } catch (e: any) {
      await alert({ title: 'Error', message: e.message || 'Something went wrong.', variant: 'warning' });
    } finally {
      setRedeeming(false);
    }
  };

  const inputBg = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)';
  const inputBorder = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)';

  return (
    <View style={[s.root, { backgroundColor: theme.background }]}>
      <AppHeader title="Redeem Code" mode="back" />
      <View style={s.content}>
        <View style={[s.card, { backgroundColor: isDark ? '#1a1a1a' : '#f5f5f5', borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)' }]}>
          <View style={s.iconWrap}>
            <Feather name="gift" size={32} color="#ff6b5b" />
          </View>
          <ThemedText style={[s.title, { color: theme.text }]}>
            {redeemed ? 'Code Redeemed' : 'Have a promo code?'}
          </ThemedText>
          <ThemedText style={[s.subtitle, { color: isDark ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.5)' }]}>
            {redeemed ? 'Your premium access has been activated.' : 'Enter your code below to unlock premium features.'}
          </ThemedText>

          {!redeemed ? (
            <>
              <TextInput
                style={[s.input, { backgroundColor: inputBg, borderColor: inputBorder, color: theme.text }]}
                value={code}
                onChangeText={setCode}
                placeholder="Enter promo code"
                placeholderTextColor={isDark ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.3)'}
                autoCapitalize="characters"
                autoCorrect={false}
                spellCheck={false}
                textContentType="none"
              />
              <Pressable
                style={[s.redeemBtn, redeeming && { opacity: 0.6 }]}
                onPress={handleRedeem}
                disabled={redeeming}
              >
                {redeeming ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <ThemedText style={s.redeemBtnText}>Redeem</ThemedText>
                )}
              </Pressable>
            </>
          ) : (
            <View style={s.successIcon}>
              <Feather name="check-circle" size={48} color="#22c55e" />
            </View>
          )}
        </View>
      </View>
    </View>
  );
};

const s = StyleSheet.create({
  root: { flex: 1 },
  content: { flex: 1, padding: Spacing.md, justifyContent: 'center' },
  card: {
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    padding: Spacing.lg,
    alignItems: 'center',
  },
  iconWrap: { marginBottom: Spacing.md },
  title: { fontSize: 20, fontWeight: '700', marginBottom: 6, textAlign: 'center' },
  subtitle: { fontSize: 14, textAlign: 'center', marginBottom: Spacing.lg, lineHeight: 20 },
  input: {
    width: '100%',
    height: 50,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    paddingHorizontal: 16,
    fontSize: 18,
    fontWeight: '600',
    textAlign: 'center',
    letterSpacing: 2,
    marginBottom: Spacing.md,
  },
  redeemBtn: {
    width: '100%',
    height: 50,
    borderRadius: BorderRadius.lg,
    backgroundColor: '#ff6b5b',
    alignItems: 'center',
    justifyContent: 'center',
  },
  redeemBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  successIcon: { marginTop: Spacing.md },
});
