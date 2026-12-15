/**
 * Screen-level gates for the paid renter plans. While RENTER_PAYWALL_ENABLED is OFF (or the account is exempt / entitled)
 * these render their children unchanged.
 *  - mode 'blur': the real screen stays visible but blurred and not interactive, with the upgrade card on top
 *    (Errol, Dec 14 2026 11:31 PM ET: "show a blurred preview of the Roommates deck that leads to the paywall").
 *  - mode 'lock': the upgrade card replaces the screen content (no hidden, degraded results).
 */
import React from 'react';
import { View } from 'react-native';
import { useRenterAccess } from '../../hooks/useRenterAccess';
import { RenterBlurredPreview, RenterFeatureLock } from './RenterFeatureLock';
import { RENTER_PAYWALL_ENABLED } from '../../constants/renterPaywall';
import type { RenterFeature, EliteExtra } from '../../supabase/functions/_shared/renterPaywall.ts';
import { RenterHiddenLikesTeaser } from './RenterHiddenLikesTeaser';

const FEATURES: readonly string[] = ['roommate_swipe', 'roommate_chat', 'groups', 'pi', 'contact_share'];

export function RenterGateArea({ reason, mode = 'lock', children }: { reason: RenterFeature | EliteExtra; mode?: 'blur' | 'lock'; children: React.ReactNode }) {
  if (!RENTER_PAYWALL_ENABLED) return <>{children}</>;
  return <RenterGateAreaOn reason={reason} mode={mode}>{children}</RenterGateAreaOn>;
}

function RenterGateAreaOn({ reason, mode, children }: { reason: RenterFeature | EliteExtra; mode: 'blur' | 'lock'; children: React.ReactNode }) {
  const ra = useRenterAccess();
  const locked = FEATURES.includes(reason) ? ra.locked(reason as RenterFeature) : ra.eliteLocked(reason as EliteExtra);
  if (ra.loading || !locked) return <>{children}</>;
  if (mode === 'blur') {
    if (reason !== 'see_who_liked') return <RenterBlurredPreview reason={reason}>{children}</RenterBlurredPreview>;
    // Who liked you: the count is shown (names stay hidden server-side until Elite).
    return (
      <View style={{ flex: 1 }}>
        <RenterHiddenLikesTeaser />
        <RenterBlurredPreview reason={reason}>{children}</RenterBlurredPreview>
      </View>
    );
  }
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 20 }}>
      <RenterFeatureLock reason={reason} />
    </View>
  );
}

export function withRenterGate<P extends object>(Component: React.ComponentType<P>, reason: RenterFeature | EliteExtra, mode: 'blur' | 'lock' = 'lock') {
  const Gated = (props: P) => (
    <RenterGateArea reason={reason} mode={mode}>
      <Component {...props} />
    </RenterGateArea>
  );
  Gated.displayName = `withRenterGate(${Component.displayName || Component.name || 'Screen'})`;
  return Gated;
}
