/**
 * "% fit" + a short reason for the signed-in renter (utils/apartmentFit.ts). Shared by web and phone.
 * Renders nothing when there is no result (viewer isn't a renter, or still loading).
 */
import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';
import type { FitResult } from '../utils/apartmentFit';

/** Plain-language explanation behind every "% fit" badge (Explore, saved listings, listing details). */
export const FIT_EXPLANATION =
  'Your fit % shows how well this place matches what you told us: your budget, preferred neighborhoods, move-in date and lifestyle. A higher % means a closer match. It never hides a listing.';

/** Small info button + popover explaining the "% fit" badge. Opens on press, closes on a second press or Close. */
export function FitInfoButton({ muted = '#9AA0A6', open, onToggle }: { muted?: string; open: boolean; onToggle: () => void }) {
  return (
    <View style={s.infoWrap}>
      <Pressable
        testID="fit-info-button"
        onPress={(e: any) => { e?.stopPropagation?.(); e?.preventDefault?.(); onToggle(); }}
        accessibilityRole="button"
        accessibilityLabel="What does % fit mean?"
        accessibilityHint={FIT_EXPLANATION}
        accessibilityState={{ expanded: open }}
        hitSlop={8}
        style={s.infoBtn}
      >
        <Feather name="info" size={13} color={muted} />
      </Pressable>
    </View>
  );
}

function FitInfoPopover({ muted, ink, onClose }: { muted: string; ink: string; onClose: () => void }) {
  return (
    <View testID="fit-info-popover" accessibilityRole={"text" as any} accessibilityLiveRegion="polite" style={s.popover}>
      <Text style={[s.popoverText, { color: ink }]}>{FIT_EXPLANATION}</Text>
      <Pressable
        testID="fit-info-close"
        onPress={(e: any) => { e?.stopPropagation?.(); onClose(); }}
        accessibilityRole="button"
        accessibilityLabel="Close fit explanation"
        style={s.popoverClose}
      >
        <Text style={[s.popoverCloseText, { color: muted }]}>Close</Text>
      </Pressable>
    </View>
  );
}

export function fitColor(score: number): string {
  if (score >= 80) return '#3ECF8E';
  if (score >= 60) return '#F5A623';
  return '#9AA0A6';
}

export default function ApartmentFitRow({
  result, ink = '#E8E8E8', muted = '#9AA0A6', compact = false, onPressPrompt, labelPrefix, readable = false,
}: {
  result: FitResult | null | undefined;
  ink?: string;
  muted?: string;
  compact?: boolean;
  onPressPrompt?: () => void;
  /** "Apartment fit" when shown next to the live-in host score ("Apartment fit 90%" instead of "90% fit"). */
  labelPrefix?: string;
  /** A1 card typography: 14px floor and 44px prompt hit area. */
  readable?: boolean;
}) {
  const [infoOpen, setInfoOpen] = useState(false);
  useEffect(() => {
    if (!infoOpen || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setInfoOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [infoOpen]);
  if (!result) return null;
  if (result.status === 'ok') {
    const c = fitColor(result.score);
    return (
      <View>
      <View style={[s.row, compact && { marginTop: 4 }, readable && { flexWrap: 'wrap', width: '100%' }]} accessibilityLabel={labelPrefix ? `${labelPrefix} ${result.score}%. ${result.reason}` : `${result.score}% fit. ${result.reason}`}>
        <View style={[s.pill, { borderColor: c + '66', backgroundColor: c + '1F' }]}>
          <Text style={[s.pillText, readable && { fontSize: 14 }, { color: c }]}>{labelPrefix ? `${labelPrefix} ${result.score}%` : `${result.score}% fit`}</Text>
        </View>
        <FitInfoButton muted={muted} open={infoOpen} onToggle={() => setInfoOpen((v) => !v)} />
        {result.reason ? <Text style={[s.reason, readable && { fontSize: 14 }, { color: ink }]} numberOfLines={compact ? 1 : 2}>{result.reason}</Text> : null}
      </View>
      {infoOpen ? <FitInfoPopover muted={muted} ink={ink} onClose={() => setInfoOpen(false)} /> : null}
      </View>
    );
  }
  if (result.status === 'need_data') {
    const body = <Text style={[s.muted, readable && { flexShrink: 1, maxWidth: '100%' }, { color: muted }, readable && { fontSize: 14, lineHeight: 19, color: '#7A4100' }, onPressPrompt && s.link]} numberOfLines={readable ? undefined : 1}>{result.prompt}</Text>;
    return (
      <View style={[s.row, compact && { marginTop: 4 }, readable && { flexWrap: 'wrap', width: '100%' }]}>
        {onPressPrompt ? <Pressable style={readable ? { minHeight: 44, justifyContent: 'center', flexShrink: 1, maxWidth: '100%' } : undefined} onPress={(e: any) => { e?.stopPropagation?.(); onPressPrompt(); }} accessibilityRole="link">{body}</Pressable> : body}
      </View>
    );
  }
  return (
    <View style={[s.row, compact && { marginTop: 4 }]}>
      <Text style={[s.muted, { color: muted }, readable && { fontSize: 14 }]} numberOfLines={readable ? 2 : 1}>{result.reason}</Text>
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
  infoWrap: { position: 'relative' as any, zIndex: 20 },
  infoBtn: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  popover: {
    marginTop: 6, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(128,128,128,0.35)',
    backgroundColor: 'rgba(128,128,128,0.10)',
  },
  popoverText: { fontSize: 12, lineHeight: 17, },
  popoverClose: { alignSelf: 'flex-end' as any, marginTop: 6, paddingVertical: 2, paddingHorizontal: 4 },
  popoverCloseText: { fontSize: 12, fontWeight: '700' },
});
