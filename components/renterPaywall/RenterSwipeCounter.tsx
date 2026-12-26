/**
 * Daily roommate swipe counter (paid renter plans). Plus: "37 of 50 swipes left today" (amber at 10 or fewer, and a
 * "Go unlimited" link to Elite at 0). Elite: "Unlimited swipes". Renders nothing while the switch is OFF, for exempt
 * accounts, and for free renters (their deck is locked behind the paywall anyway).
 * Count source: public.my_renter_access().swipes_today (same count as the server's Plus 50/day trigger), kept current
 * locally after each swipe / undo.
 */
import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useRenterAccess } from '../../hooks/useRenterAccess';
import { requestRenterPaywall } from '../../utils/renterPaywallEvents';
import { RENTER_PAYWALL_ENABLED } from '../../constants/renterPaywall';

import { palette } from '../../constants/tokens';
export function RenterSwipeCounterView({ label, left, compact }: { label: string | null; left: number | null; compact?: boolean }) {
  if (!label) return null;
  const low = left !== null && left <= 10;
  const out = left === 0;
  return (
    <View style={[s.pill, low ? s.pillLow : null, compact ? s.compact : null]} testID="renter-swipe-counter" accessibilityRole="text" accessibilityLabel={label}>
      <Text style={[s.text, low ? s.textLow : null]}>{label}</Text>
      {out ? (
        <Pressable onPress={() => requestRenterPaywall('swipe_limit')} accessibilityRole="button" testID="renter-swipe-counter-upgrade">
          <Text style={s.link}>Go unlimited with Elite</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function RenterSwipeCounter({ compact }: { compact?: boolean }) {
  if (!RENTER_PAYWALL_ENABLED) return null;
  return <RenterSwipeCounterOn compact={compact} />;
}

function RenterSwipeCounterOn({ compact }: { compact?: boolean }) {
  const ra = useRenterAccess();
  return <RenterSwipeCounterView label={ra.swipeLabel} left={ra.swipesLeft} compact={compact} />;
}

const s = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: '#F1F5F9' },
  pillLow: { backgroundColor: '#FFF4E5' },
  compact: { paddingVertical: 4, paddingHorizontal: 10 },
  text: { fontSize: 13, fontWeight: '600', color: '#334155' },
  textLow: { color: '#9A4D00' },
  link: { fontSize: 13, fontWeight: '700', color: palette.coral, textDecorationLine: 'underline' },
});
