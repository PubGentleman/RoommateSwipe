/**
 * "Phone verified" / "ID verified" chips for one person, from SERVER-TRUSTED status only (hooks/useVerificationStatuses).
 * Renders nothing when the person has no checks. Display only: never feeds matching or ranking.
 */
import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Feather } from '../VectorIcons';
import { useVerificationStatus, useVerificationStatuses } from '../../hooks/useVerificationStatuses';
import { badgesFromStatus, isVerifiedStatus, type VerificationStatus } from '../../utils/verificationBadges';
import { PHONE_VERIFICATION_ACTIVE, SELFIE_CHECK_ACTIVE } from '../../constants/verificationFlags';

export function VerificationStatusChips({ status, compact, tone = 'light' }: { status: VerificationStatus | null | undefined; compact?: boolean; tone?: 'light' | 'dark' }) {
  const badges = badgesFromStatus(status);
  if (!badges.length) return null;
  return (
    <View style={s.row} testID="verification-badges">
      {badges.map((b) => (
        <View key={b.key} accessible accessibilityLabel={b.a11y} testID={`verification-badge-${b.key}`} style={[s.chip, tone === 'dark' ? s.chipDark : null, compact ? s.chipCompact : null]}>
          <Feather name={b.key === 'phone' ? 'smartphone' : 'check-circle'} size={compact ? 10 : 12} color={tone === 'dark' ? '#FFFFFF' : '#1D4ED8'} />
          <Text style={[s.text, tone === 'dark' ? s.textDark : null, compact ? s.textCompact : null]}>{b.label}</Text>
        </View>
      ))}
    </View>
  );
}

/** Badges for another person (or yourself) by user id. */
export function VerificationBadgesFor({ userId, compact, tone }: { userId: string | null | undefined; compact?: boolean; tone?: 'light' | 'dark' }) {
  const status = useVerificationStatus(userId);
  return <VerificationStatusChips status={status} compact={compact} tone={tone} />;
}

export { useVerificationStatuses, isVerifiedStatus };

/**
 * Renter's own status + "Get verified" entry. Hidden entirely while both checks are OFF (flags default OFF), so nothing
 * broken or "coming soon" shows. `onPress` opens the verification screen.
 */
export function MyVerificationCard({ userId, onPress }: { userId: string | null | undefined; onPress: () => void }) {
  const status = useVerificationStatus(userId);
  const checksOpen = PHONE_VERIFICATION_ACTIVE || SELFIE_CHECK_ACTIVE;
  const any = isVerifiedStatus(status) || status?.selfie === true;
  // Checks OFF (default): show the renter's own badges only if they already have one; never a "Get verified" entry.
  if (!checksOpen && !any) return null;
  return (
    <View style={s.card} testID="my-verification-card">
      <Text style={s.cardTitle}>Your verification</Text>
      {any ? <VerificationStatusChips status={status} /> : <Text style={s.cardSub}>You have no checks yet.</Text>}
      {checksOpen ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Get verified" onPress={onPress} style={s.btn} testID="get-verified-entry">
          <Text style={s.btnText}>Get verified</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#E8F0FE', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderColor: '#C7D7FB' },
  chipDark: { backgroundColor: 'rgba(255,255,255,0.22)', borderColor: 'rgba(255,255,255,0.45)' },
  chipCompact: { paddingHorizontal: 6, paddingVertical: 2 },
  text: { color: '#1D4ED8', fontSize: 12, fontWeight: '700' },
  textDark: { color: '#FFFFFF' },
  textCompact: { fontSize: 11 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0', padding: 14, marginVertical: 8, gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  cardSub: { fontSize: 13, color: '#475569' },
  btn: { alignSelf: 'flex-start', backgroundColor: '#1D4ED8', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, minHeight: 44, justifyContent: 'center' },
  btnText: { color: '#FFFFFF', fontWeight: '700' },
});
