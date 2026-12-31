/** Batch 1 renter boost card, driven by live boost status. Other states use Designer's 10-boost spec. */
import React, { useCallback, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { useProfileBoostStatus } from '../../hooks/useProfileBoost';
import { formatBoostClock, formatEtDayTime, type ProfileBoostStatus } from '../../services/profileBoostGrantsService';
import { BOOST_COPY } from '../../constants/boostDraftStrings';
import { B1, D3Button, D3Card, D3SkeletonCard } from '../d3/batch1Tokens';
import { Bar, T } from '../boost/BoostKit';

export function batch1BoostCardState(status: ProfileBoostStatus | null, secondsLeft: number) {
  if (!status || !status.available || !status.eligible) return null;
  if (status.isBoosted && secondsLeft > 0) {
    return {
      kind: 'active' as const,
      title: BOOST_COPY.cardActiveTitle,
      line: BOOST_COPY.cardActiveLine(formatBoostClock(secondsLeft), formatEtDayTime(status.expiresAt)),
    };
  }
  if (status.weeklyAvailable) {
    return {
      kind: 'free' as const,
      title: BOOST_COPY.cardTitle,
      line: '1 free weekly boost ready. Put your profile in front of more NYC roommates for 24 hours.',
    };
  }
  if (status.bankedEarned > 0) {
    return { kind: 'earned' as const, title: BOOST_COPY.cardTitle, line: BOOST_COPY.cardEarnedLine(status.bankedEarned) };
  }
  return {
    kind: 'used' as const,
    title: BOOST_COPY.cardTitle,
    line: status.profileComplete ? BOOST_COPY.cardNoneLine : BOOST_COPY.cardUsedLine,
  };
}

export function Batch1ProfileBoostCard({ onOpenBoost, onInvite }: { onOpenBoost: () => void; onInvite: () => void }) {
  const { status, loading, secondsLeft, refresh } = useProfileBoostStatus();
  const focusedOnce = useRef(false);

  // The first load happens in the hook. Reload when returning from the Boost screen.
  useFocusEffect(useCallback(() => {
    if (!focusedOnce.current) {
      focusedOnce.current = true;
      return;
    }
    void refresh().catch(() => {});
  }, [refresh]));

  if (loading && !status) return <D3SkeletonCard height={220} />;
  const view = batch1BoostCardState(status, secondsLeft);
  // Loading, unavailable and ineligible profile-card states have no dedicated boost-card spec.
  // Match the existing boost card: never offer a free boost without a live, eligible status.
  if (!view) return null;

  const title = <Text style={[s.cardTitle, { marginBottom: 6 }]}>{view.title}</Text>;
  return (
    <D3Card tint testID="profile-boost-card">
      {view.kind === 'earned' || view.kind === 'used' ? (
        <Pressable
          onPress={onOpenBoost}
          accessibilityRole="button"
          accessibilityLabel={view.title + '. ' + view.line}
          style={s.openRow}
          testID="profile-boost-open"
        >
          <View style={{ flex: 1 }}>
            {title}
            <Text style={s.bioText}>{view.line}</Text>
          </View>
          <Feather name="chevron-right" size={22} color={T.sub} />
        </Pressable>
      ) : (
        <Pressable
          onPress={onOpenBoost}
          accessibilityRole="button"
          accessibilityLabel={view.title + '. ' + view.line}
          testID="profile-boost-open"
        >
          {title}
          <Text style={s.bioText}>{view.line}</Text>
        </Pressable>
      )}

      {view.kind === 'free' ? (
        <D3Button
          label="Activate free boost"
          onPress={onOpenBoost}
          style={{ marginTop: 12, width: '100%' }}
          testID="profile-activate-boost"
        />
      ) : null}

      {view.kind === 'active' ? (
        <>
          <View style={{ marginTop: 12 }} testID="profile-boost-progress">
            <Bar fraction={secondsLeft / 86400} />
          </View>
          <D3Button
            label={BOOST_COPY.cardSeeStats}
            variant="outline"
            onPress={onOpenBoost}
            style={{ marginTop: 12, width: '100%' }}
            testID="profile-boost-stats"
          />
        </>
      ) : null}

      <Pressable onPress={onInvite} accessibilityRole="link" style={s.boostInviteBtn}>
        <Text style={s.editLinkText}>Invite a friend for an extra boost →</Text>
      </Pressable>
    </D3Card>
  );
}

const s = StyleSheet.create({
  cardTitle: { fontSize: 18, fontWeight: '700', color: B1.ink, fontFamily: B1.fontHeading },
  bioText: { fontSize: 14, lineHeight: 21, color: B1.inkSecondary, fontFamily: B1.fontBody },
  openRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  boostInviteBtn: { marginTop: 10, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  editLinkText: { fontSize: 14, fontWeight: '600', color: B1.link, fontFamily: B1.fontBody },
});
