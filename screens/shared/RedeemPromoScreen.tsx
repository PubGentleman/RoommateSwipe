import React, { useState } from 'react';
import WebRedeemPromoScreen from '../web/WebRedeemPromoScreen';
import { View, TextInput, Pressable, StyleSheet, ActivityIndicator, Platform } from 'react-native';
import { Feather } from '../../components/VectorIcons';
import { ThemedText } from '../../components/ThemedText';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { Spacing, BorderRadius } from '../../constants/theme';
import { redeemPromoCode } from '../../services/promoCodeService';
import { AppHeader } from '../../components/AppHeader';

import { palette } from '../../constants/tokens';
export const RedeemPromoScreen = () => {
  if (Platform.OS === 'web') return <WebRedeemPromoScreen />;
  const { theme } = useTheme();
  const styles = createStyles(theme);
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

  const inputBg = theme.surface2;
  const inputBorder = theme.surface3;

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <AppHeader title="Redeem Code" mode="back" />
      <View style={styles.content}>
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.surface2 }]}>
          <View style={styles.iconWrap}>
            <Feather name="gift" size={32} color={palette.coral} />
          </View>
          <ThemedText style={[styles.title, { color: theme.text }]}>
            {redeemed ? 'Code Redeemed' : 'Have a promo code?'}
          </ThemedText>
          <ThemedText style={[styles.subtitle, { color: theme.textMuted }]}>
            {redeemed ? 'Your premium access has been activated.' : 'Enter your code below to unlock premium features.'}
          </ThemedText>

          {!redeemed ? (
            <>
              <TextInput
                style={[styles.input, { backgroundColor: inputBg, borderColor: inputBorder, color: theme.text }]}
                value={code}
                onChangeText={setCode}
                placeholder="Enter promo code"
                placeholderTextColor={theme.textFaint}
                autoCapitalize="characters"
                autoCorrect={false}
                spellCheck={false}
                textContentType="none"
              />
              <Pressable
                style={[styles.redeemBtn, redeeming && { opacity: 0.6 }]}
                onPress={handleRedeem}
                disabled={redeeming}
              >
                {redeeming ? (
                  <ActivityIndicator color={theme.text} size="small" />
                ) : (
                  <ThemedText style={styles.redeemBtnText}>Redeem</ThemedText>
                )}
              </Pressable>
            </>
          ) : (
            <View style={styles.successIcon}>
              <Feather name="check-circle" size={48} color="#22c55e" />
            </View>
          )}
        </View>
      </View>
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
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
    backgroundColor: palette.coral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  redeemBtnText: { color: theme.text, fontSize: 16, fontWeight: '700' },
  successIcon: { marginTop: Spacing.md },
});
