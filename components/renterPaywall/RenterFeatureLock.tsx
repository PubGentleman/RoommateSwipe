/**
 * Locked state shown in place of a paid roommate tool while the renter paywall applies (never a silent, degraded result).
 * `variant="overlay"` lays the card over blurred / dimmed content (Roommates deck preview); `"inline"` is a plain card;
 * `"bar"` replaces a chat composer.
 */
import React from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { requestRenterPaywall, type PaywallReason } from '../../utils/renterPaywallEvents';
import { paywallReasonLabel, RENTER_FREE_LINE } from '../../constants/renterPaywall';

import { palette } from '../../constants/tokens';
export function RenterFeatureLock({ reason, variant = 'inline', title, testID }: { reason: PaywallReason; variant?: 'inline' | 'overlay' | 'bar'; title?: string; testID?: string }) {
  const open = () => requestRenterPaywall(reason);
  if (variant === 'bar') {
    return (
      <View style={s.bar} testID={testID ?? 'renter-lock-bar'}>
        <Text style={s.barText} numberOfLines={2}>{paywallReasonLabel(reason)}</Text>
        <Pressable onPress={open} style={s.btnSm} accessibilityRole="button"><Text style={s.btnText}>See plans</Text></Pressable>
      </View>
    );
  }
  const card = (
    <View style={s.card} testID={testID ?? 'renter-lock'}>
      <Text style={s.title}>{title ?? 'Unlock roommate matching'}</Text>
      <Text style={s.body}>{paywallReasonLabel(reason)}</Text>
      <Text style={s.free}>{RENTER_FREE_LINE}</Text>
      <Pressable onPress={open} style={s.btn} accessibilityRole="button" testID="renter-lock-cta"><Text style={s.btnText}>See Plus and Elite</Text></Pressable>
    </View>
  );
  if (variant === 'overlay') return <View style={s.overlay} pointerEvents="box-none">{card}</View>;
  return card;
}

/** Wraps a preview so it is visible but blurred / not interactive, with the lock card on top. */
export function RenterBlurredPreview({ reason, children, testID }: { reason: PaywallReason; children: React.ReactNode; testID?: string }) {
  const blur: any = Platform.OS === 'web' ? { filter: 'blur(8px)' } : { opacity: 0.25 };
  return (
    <View style={{ flex: 1 }} testID={testID ?? 'renter-blurred-preview'}>
      <View style={[{ flex: 1 }, blur]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{children}</View>
      <RenterFeatureLock reason={reason} variant="overlay" />
    </View>
  );
}

const s = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { backgroundColor: '#fff', borderRadius: 18, padding: 20, maxWidth: 420, width: '100%', alignSelf: 'center', shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 6, borderWidth: 1, borderColor: '#eceef2' },
  title: { fontSize: 20, fontWeight: '800', color: '#1f2430' },
  body: { marginTop: 8, fontSize: 15, color: '#1f2430', lineHeight: 21 },
  free: { marginTop: 8, fontSize: 13, color: '#5b6170', lineHeight: 18 },
  btn: { marginTop: 16, backgroundColor: palette.coral, borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  btnSm: { backgroundColor: palette.coral, borderRadius: 10, paddingVertical: 9, paddingHorizontal: 14, marginLeft: 10 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  bar: { flexDirection: 'row', alignItems: 'center', padding: 12, borderTopWidth: 1, borderTopColor: '#eceef2', backgroundColor: '#fff8f7' },
  barText: { flex: 1, fontSize: 13, color: '#1f2430' },
});
