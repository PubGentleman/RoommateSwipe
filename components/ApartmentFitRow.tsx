/**
 * "% fit" + a short reason for the signed-in renter (utils/apartmentFit.ts). Shared by web and phone.
 * Renders nothing when there is no result (viewer isn't a renter, or still loading).
 */
import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import type { FitResult } from '../utils/apartmentFit';

export function fitColor(score: number): string {
  if (score >= 80) return '#3ECF8E';
  if (score >= 60) return '#F5A623';
  return '#9AA0A6';
}

export default function ApartmentFitRow({
  result, ink = '#E8E8E8', muted = '#9AA0A6', compact = false, onPressPrompt, labelPrefix,
}: {
  result: FitResult | null | undefined;
  ink?: string;
  muted?: string;
  compact?: boolean;
  onPressPrompt?: () => void;
  /** "Apartment fit" when shown next to the live-in host score ("Apartment fit 90%" instead of "90% fit"). */
  labelPrefix?: string;
}) {
  if (!result) return null;
  if (result.status === 'ok') {
    const c = fitColor(result.score);
    return (
      <View style={[s.row, compact && { marginTop: 4 }]} accessibilityLabel={labelPrefix ? `${labelPrefix} ${result.score}%. ${result.reason}` : `${result.score}% fit. ${result.reason}`}>
        <View style={[s.pill, { borderColor: c + '66', backgroundColor: c + '1F' }]}>
          <Text style={[s.pillText, { color: c }]}>{labelPrefix ? `${labelPrefix} ${result.score}%` : `${result.score}% fit`}</Text>
        </View>
        {result.reason ? <Text style={[s.reason, { color: ink }]} numberOfLines={compact ? 1 : 2}>{result.reason}</Text> : null}
      </View>
    );
  }
  if (result.status === 'need_data') {
    const body = <Text style={[s.muted, { color: muted }, onPressPrompt && s.link]} numberOfLines={1}>{result.prompt}</Text>;
    return (
      <View style={[s.row, compact && { marginTop: 4 }]}>
        {onPressPrompt ? <Pressable onPress={(e: any) => { e?.stopPropagation?.(); onPressPrompt(); }} accessibilityRole="link">{body}</Pressable> : body}
      </View>
    );
  }
  return (
    <View style={[s.row, compact && { marginTop: 4 }]}>
      <Text style={[s.muted, { color: muted }]} numberOfLines={1}>{result.reason}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'nowrap' },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  pillText: { fontSize: 11, fontWeight: '800' },
  reason: { fontSize: 12, flexShrink: 1 },
  muted: { fontSize: 12 },
  link: { textDecorationLine: 'underline' },
});
