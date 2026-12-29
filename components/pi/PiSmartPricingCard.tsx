/**
 * Pi Smart Pricing card for host listing create/edit price steps (CTO-124, Dec 25 2026). iOS + web.
 *
 * Amber #FFB000 Pi badge, 1px #111111 keylines, >= 14px text, no PI_ACCENT, flat design.
 * Shows the suggested monthly range, the real comp count / honest confidence badge, plain-English reasons, the
 * NYC reference disclosure when live comps are thin, and a one-tap "Apply $X/mo" that only fills the rent input.
 * It never saves, publishes, or changes listing status.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { PiBadge } from '../ui/PiBadge';
import { getSmartPricingSuggestion } from '../../services/smartPricingService';
import { smartPricingRentToApply, usd, type SmartPricingResult, type SmartPricingSubject } from '../../utils/smartPricing';

export interface PiSmartPricingCardProps {
  subject: SmartPricingSubject;
  /** Called with the recommended rent. The parent only sets its rent input. */
  onApply: (rent: number) => void;
  /** False when the rent field is computed from per-room prices; Apply is hidden then. */
  rentEditable?: boolean;
  currentRent?: number | null;
}

export function PiSmartPricingCard({ subject, onApply, rentEditable = true, currentRent }: PiSmartPricingCardProps) {
  const [result, setResult] = useState<(SmartPricingResult & { loadFailed?: boolean }) | null>(null);
  const [busy, setBusy] = useState(true);
  const [applied, setApplied] = useState<number | null>(null);

  const key = useMemo(() => JSON.stringify([
    subject.listingId ?? null, subject.neighborhood ?? null, subject.city ?? null, subject.borough ?? null, subject.zip ?? null,
    subject.roomType ?? null, [...(subject.amenities ?? [])].sort(), subject.bedrooms ?? null, subject.openRooms ?? null,
  ]), [subject]);

  useEffect(() => {
    let alive = true;
    setBusy(true);
    getSmartPricingSuggestion(subject)
      .then((r) => { if (alive) { setResult(r); setBusy(false); } })
      .catch(() => { if (alive) { setResult(null); setBusy(false); } });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const apply = () => {
    const rent = smartPricingRentToApply(result, { rentEditable });
    if (rent == null) return;
    onApply(rent);
    setApplied(rent);
  };

  const appliedNow = applied != null && currentRent != null && Math.round(currentRent) === applied;

  return (
    <View style={st.card} testID="pi-smart-pricing">
      <View style={st.head}>
        <PiBadge size={24} />
        <Text style={st.title}>Pi Smart Pricing</Text>
      </View>
      {busy ? (
        <View style={st.row}><ActivityIndicator color="#111111" /><Text style={st.body}>Pi is checking comparable listings…</Text></View>
      ) : !result ? (
        <Text style={st.body}>Pi couldn't load a price suggestion right now. You can still set your rent.</Text>
      ) : (
        <>
          <View style={st.rangeRow}>
            <Text style={st.range} testID="pi-smart-pricing-range">{result.headline}</Text>
            <View style={st.badge} testID="pi-smart-pricing-confidence">
              <Text style={st.badgeText}>{result.confidenceLabel}</Text>
            </View>
          </View>
          <Text style={st.body} testID="pi-smart-pricing-recommended">Recommended: {usd(result.recommended)}/mo</Text>
          {result.disclosure ? <Text style={st.disclosure} testID="pi-smart-pricing-disclosure">{result.disclosure}</Text> : null}
          {result.loadFailed ? <Text style={st.body}>Live listings couldn't be loaded, so this uses the reference range.</Text> : null}
          <View style={st.list}>
            {result.explanation.map((line, i) => (
              <Text key={i} style={st.bullet}>• {line}</Text>
            ))}
            <Text style={st.bullet} testID="pi-smart-pricing-deposit">• {result.depositNote}</Text>
          </View>
          {rentEditable ? (
            <Pressable
              onPress={apply}
              style={st.apply}
              accessibilityRole="button"
              accessibilityLabel={`${result.applyLabel}. Fills in the rent field only; nothing is saved or published.`}
              testID="pi-smart-pricing-apply"
            >
              <Text style={st.applyText}>{appliedNow ? `Applied ${usd(result.recommended)}/mo` : result.applyLabel}</Text>
            </Pressable>
          ) : (
            <Text style={st.body} testID="pi-smart-pricing-per-room-note">Your rent is worked out from the room prices, so Pi won't fill it in.</Text>
          )}
          <Text style={st.small}>Apply only fills the rent field. Nothing is saved or published until you do.</Text>
        </>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  card: { borderWidth: 1, borderColor: '#E4E6EB', borderRadius: 16, backgroundColor: '#FFFFFF', padding: 14, gap: 8, marginTop: 4, marginBottom: 16 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 16, lineHeight: 20, fontWeight: '700', color: '#111111' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rangeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  range: { fontSize: 22, lineHeight: 28, fontWeight: '800', color: '#111111' },
  badge: { borderRadius: 999, backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FF5A4A', paddingHorizontal: 10, paddingVertical: 3 },
  badgeText: { fontSize: 14, lineHeight: 18, fontWeight: '700', color: '#C62F28' },
  body: { fontSize: 15, lineHeight: 21, color: '#111111' },
  disclosure: { fontSize: 14, lineHeight: 19, fontWeight: '600', color: '#111111', borderLeftWidth: 3, borderLeftColor: '#FF5A4A', paddingLeft: 8 },
  list: { gap: 4 },
  bullet: { fontSize: 14, lineHeight: 19, color: '#111111' },
  apply: { alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 14, borderRadius: 999, backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FF5A4A', justifyContent: 'center' },
  applyText: { fontSize: 16, lineHeight: 20, fontWeight: '700', color: '#C62F28' },
  small: { fontSize: 14, lineHeight: 18, color: '#111111' },
});

export default PiSmartPricingCard;
