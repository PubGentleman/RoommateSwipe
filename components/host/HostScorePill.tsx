import React from 'react';
import { Platform, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { Feather } from '@expo/vector-icons';

/**
 * Shared host score pill: group badge on the host Groups deck, the group average and the
 * per-member pills on the host group detail.
 *
 * ALL visual styling lives in HOST_SCORE_PILL below. Values are Designer's spec, applied exactly:
 * /home/box/shared/roommateswipe/host-score-pill-1229/build/score.css (.spill, .spill.onwhite, .spill.empty)
 * Overlay chip: neutral white / #111. Never coral, never amber.
 */
export const HOST_SCORE_PILL = {
  height: 28,
  paddingHorizontal: 10,
  radius: 999,
  gap: 4,
  fontSize: 14,
  lineHeight: 20,
  fontWeight: '600' as const,
  pctWeight: '700' as const,
  borderColor: 'rgba(17,17,17,0.08)',
  borderWidth: Platform.OS === 'ios' ? 0.5 : 1,
  // overlay (on photos / media)
  overlayBg: '#FFFFFF',
  overlayText: '#111111',
  overlayShadow: Platform.OS === 'android'
    ? '0 1px 3px rgba(17,17,17,0.20), 0 2px 6px rgba(17,17,17,0.12)'
    : '0 2px 8px rgba(17,17,17,0.18)',
  // on white surfaces (detail member cards, group average)
  onWhiteBg: '#F2F3F5',
  // empty ("Not enough Pi answers yet")
  emptyBg: '#F2F3F5',
  emptyText: '#5F6368',
  emptyIconSize: 15,
  // loading skeleton
  skeletonBg: '#E6E8EC',
  skeletonWidth: 112,
  /** Below this width the spec swaps to the short label ("fit" / "Pi"). */
  shortBelowWidth: 360,
} as const;

const FONT = Platform.OS === 'web' ? ({ fontFamily: 'Inter, system-ui, sans-serif' } as any) : null;

export type HostScorePillSurface = 'overlay' | 'onwhite';

export function HostScorePill({
  label,
  surface = 'overlay',
  loading = false,
  testID,
  style,
}: {
  /** Full label, e.g. "82% Pi Match", "70% Listing fit", "70% Listing fit · Best fit: X", or "Not enough Pi answers yet". */
  label?: string | null;
  surface?: HostScorePillSurface;
  loading?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { width } = useWindowDimensions();
  const onWhite = surface === 'onwhite';

  if (loading) {
    return (
      <View
        style={[st.base, st.skeleton, onWhite ? st.skeletonOnWhite : null, style]}
        testID={testID ? testID + '-loading' : undefined}
        accessibilityRole="image"
        accessibilityLabel="Loading score"
      />
    );
  }
  if (!label) return null;

  if (label === 'Not enough Pi answers yet') {
    return (
      <View style={[st.base, st.empty, style]} testID={testID} accessibilityRole="image" accessibilityLabel={label}>
        <Feather name="info" size={HOST_SCORE_PILL.emptyIconSize} color={HOST_SCORE_PILL.emptyText} />
        <Text style={[st.text, st.emptyText]} numberOfLines={1}>{label}</Text>
      </View>
    );
  }

  const m = /^(\d+%)\s+(Pi Match|Listing fit)(.*)$/.exec(label);
  const short = width < HOST_SCORE_PILL.shortBelowWidth;
  const aria = m ? `${m[1].replace('%', '')} percent ${m[2].toLowerCase()}${m[3] || ''}` : label;
  return (
    <View
      style={[st.base, onWhite ? st.onWhite : st.overlay, style]}
      testID={testID}
      accessibilityRole="image"
      accessibilityLabel={aria}
    >
      {m ? (
        <>
          <Text style={[st.text, st.pct, onWhite ? st.onWhiteText : st.overlayText]} numberOfLines={1}>{m[1]}</Text>
          <Text style={[st.text, onWhite ? st.onWhiteText : st.overlayText]} numberOfLines={1}>
            {short ? (m[2] === 'Listing fit' ? 'fit' : 'Pi') : m[2]}{m[3] || ''}
          </Text>
        </>
      ) : (
        <Text style={[st.text, onWhite ? st.onWhiteText : st.overlayText]} numberOfLines={1}>{label}</Text>
      )}
    </View>
  );
}

const shadow = (css: string): ViewStyle =>
  Platform.OS === 'web'
    ? ({ boxShadow: css } as any)
    : Platform.OS === 'android'
      ? { elevation: 3 }
      : { shadowColor: '#111111', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.18, shadowRadius: 8 };

const st = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: HOST_SCORE_PILL.gap,
    height: HOST_SCORE_PILL.height,
    paddingHorizontal: HOST_SCORE_PILL.paddingHorizontal,
    borderRadius: HOST_SCORE_PILL.radius,
    borderWidth: HOST_SCORE_PILL.borderWidth,
    borderColor: HOST_SCORE_PILL.borderColor,
    flexShrink: 1,
    maxWidth: '100%',
    alignSelf: 'flex-start',
  },
  overlay: { backgroundColor: HOST_SCORE_PILL.overlayBg, ...shadow(HOST_SCORE_PILL.overlayShadow) },
  onWhite: { backgroundColor: HOST_SCORE_PILL.onWhiteBg },
  empty: { backgroundColor: HOST_SCORE_PILL.emptyBg },
  skeleton: {
    width: HOST_SCORE_PILL.skeletonWidth,
    backgroundColor: HOST_SCORE_PILL.skeletonBg,
    borderColor: 'transparent',
    flexShrink: 0,
  },
  skeletonOnWhite: { backgroundColor: HOST_SCORE_PILL.skeletonBg },
  text: { ...FONT, fontSize: HOST_SCORE_PILL.fontSize, lineHeight: HOST_SCORE_PILL.lineHeight, fontWeight: HOST_SCORE_PILL.fontWeight },
  pct: { fontWeight: HOST_SCORE_PILL.pctWeight },
  overlayText: { color: HOST_SCORE_PILL.overlayText },
  onWhiteText: { color: HOST_SCORE_PILL.overlayText },
  emptyText: { color: HOST_SCORE_PILL.emptyText },
});
