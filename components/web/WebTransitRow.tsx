import React from 'react';
import { View, Text } from 'react-native';
import SubwayLineBadge from '../SubwayLineBadge';
import type { ListingTransitView } from '../../utils/transitFit';

/**
 * Train lines (colored badges), the closest stop with walk time, and "About X min to work" for web listing cards.
 * Lines the renter asked for get a ring. The work time is private to the viewer (it comes from their own private commute prefs).
 */
import { palette } from '../../constants/tokens';
export default function WebTransitRow({
  view, myLines = [], commuteMin, commuteApprox, ink = '#4A4A5A', muted = '#8A8A95', accent = palette.coral, maxBadges = 7,
  readable = false,
}: {
  view: ListingTransitView | null;
  myLines?: string[];
  commuteMin?: number | null;
  commuteApprox?: boolean;
  ink?: string; muted?: string; accent?: string; maxBadges?: number;
  /** A1 card typography: 14px floor and 24px subway bullets. */
  readable?: boolean;
}) {
  if (!view && !commuteMin) return null;
  const lines = view?.lines || [];
  const shown = lines.slice(0, maxBadges);
  const extra = lines.length - shown.length;
  return (
    <View style={{ marginTop: 6, gap: 4 }} accessibilityLabel="Transit">
      {lines.length > 0 ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>
          {shown.map((l) => {
            const mine = myLines.includes(l.line);
            return (
              <View key={l.line} accessibilityLabel={`${l.line} train${mine ? ', one of your lines' : ''}`}
                style={mine ? { borderWidth: 2, borderColor: accent, borderRadius: 999, padding: 1 } : { padding: 3 }}>
                <SubwayLineBadge line={l.line} size={readable ? "md" : "sm"} />
              </View>
            );
          })}
          {extra > 0 ? <Text style={{ fontSize: readable ? 14 : 11, color: muted }}>+{extra}</Text> : null}
          {view?.stop ? (
            <Text style={{ fontSize: readable ? 14 : 12, color: ink, marginLeft: 4 }} numberOfLines={readable ? 2 : 1}>
              {view.stop.name} · {view.stop.walkMin} min walk
            </Text>
          ) : view?.source === 'neighborhood' ? (
            <Text style={{ fontSize: readable ? 14 : 11, color: muted, marginLeft: 4 }}>Lines in this area</Text>
          ) : null}
        </View>
      ) : null}
      {commuteMin ? (
        <Text style={{ fontSize: readable ? 14 : 12, fontWeight: '700', color: accent }} accessibilityLabel={`About ${commuteMin} minutes to work`}>
          {commuteApprox ? 'About' : 'About'} {commuteMin} min to work
        </Text>
      ) : null}
    </View>
  );
}
