/**
 * Smart Pricing comparable-listing card for host listing create/edit (CTO-147, Dec 26 2026). Web + iOS.
 *
 * Shows a suggested monthly range (25th-75th percentile of REAL comparable Rhome listings, median highlighted), a
 * market-position pill once the host types a rent, a plain-English explanation with the real comp count, a one-tap
 * "Use $X/mo" that only prefills the rent input (never saves or publishes), and a subtle external
 * "Check StreetEasy comps" link (never scraped) that is also shown when Rhome has too few comps.
 * Works for every host type. Flat design, >= 14px text.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator, Linking, Platform } from 'react-native';
import { fetchComparableComps } from '../services/smartPricingService';
import {
  computeComparablePricing,
  comparableRentToUse,
  usd,
  MARKET_POSITION_LABEL,
  type ComparableCompRow,
  type ComparablePricingResult,
  type ComparablePricingSubject,
} from '../utils/smartPricing';

export interface SmartPricingCardProps {
  subject: ComparablePricingSubject;
  /** Called with the median rent. The parent only sets its rent input. */
  onUse: (rent: number) => void;
  /** False when the rent field is computed from per-room prices; the Use button is hidden then. */
  rentEditable?: boolean;
  debounceMs?: number;
  /** Test hook: inject comps instead of reading the database. */
  loadComps?: () => Promise<{ comps: ComparableCompRow[]; loadFailed: boolean }>;
}

export function openExternalCompsLink(url: string): void {
  if (!/^https:\/\/streeteasy\.com\//.test(url)) return;
  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(url, '_blank', 'noopener,noreferrer');
    return;
  }
  Linking.openURL(url).catch(() => {});
}

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

const PILL_BG: Record<string, string> = { below_market: '#E8F1FF', competitive: '#E6F6EC', above_market: '#FFF1D6' };

export function SmartPricingCard({ subject, onUse, rentEditable = true, debounceMs = 350, loadComps }: SmartPricingCardProps) {
  const [comps, setComps] = useState<ComparableCompRow[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [used, setUsed] = useState<number | null>(null);
  const loader = useRef(loadComps);

  useEffect(() => {
    let alive = true;
    (loader.current ?? fetchComparableComps)()
      .then((r) => { if (alive) { setComps(r.comps); setLoadFailed(r.loadFailed); } })
      .catch(() => { if (alive) { setComps([]); setLoadFailed(true); } });
    return () => { alive = false; };
  }, []);

  const snapshot = useMemo(() => JSON.stringify({
    listingId: subject.listingId ?? null,
    neighborhood: subject.neighborhood ?? null,
    city: subject.city ?? null,
    borough: subject.borough ?? null,
    zip: subject.zip ?? null,
    roomType: subject.roomType ?? null,
    bedrooms: subject.bedrooms ?? null,
    openRooms: subject.openRooms ?? null,
    enteredPrice: subject.enteredPrice ?? null,
  }), [subject]);
  const debounced = useDebounced(snapshot, debounceMs);

  const result: ComparablePricingResult | null = useMemo(() => {
    if (comps == null) return null;
    return computeComparablePricing(JSON.parse(debounced) as ComparablePricingSubject, comps);
  }, [comps, debounced]);

  const streetEasyUrl = result?.streetEasyUrl ?? computeComparablePricing(subject, []).streetEasyUrl;
  const entered = Number(subject.enteredPrice);
  const usedNow = used != null && Number.isFinite(entered) && Math.round(entered) === used;

  const use = () => {
    const rent = comparableRentToUse(result, { rentEditable });
    if (rent == null) return;
    onUse(rent);
    setUsed(rent);
  };

  const streetEasyLink = (
    <Pressable
      onPress={() => openExternalCompsLink(streetEasyUrl)}
      accessibilityRole="link"
      accessibilityLabel="Check StreetEasy comps (opens StreetEasy in a new tab)"
      testID="smart-pricing-streeteasy"
      style={st.link}
    >
      <Text style={st.linkText}>Check StreetEasy comps ↗</Text>
    </Pressable>
  );

  return (
    <View style={st.card} testID="smart-pricing-card">
      <View style={st.head}>
        <Text style={st.title}>Smart Pricing</Text>
        {result?.status === 'ok' && result.marketPosition ? (
          <View style={[st.pill, { backgroundColor: PILL_BG[result.marketPosition] }]} testID="smart-pricing-position">
            <Text style={st.pillText}>{MARKET_POSITION_LABEL[result.marketPosition]}</Text>
          </View>
        ) : null}
      </View>

      {comps == null ? (
        <View style={st.row} testID="smart-pricing-loading">
          <ActivityIndicator color="#111111" />
          <Text style={st.body}>Checking comparable listings…</Text>
        </View>
      ) : loadFailed ? (
        <Text style={st.body} testID="smart-pricing-error">Comparable listings couldn't be loaded right now. You can still set your rent.</Text>
      ) : result?.status === 'ok' ? (
        <>
          <View style={st.rangeRow}>
            <Text style={st.range} testID="smart-pricing-range">{usd(result.suggestedLow)} – {usd(result.suggestedHigh)}/mo</Text>
            <Text style={st.median} testID="smart-pricing-median">Median {usd(result.suggestedMedian)}/mo</Text>
          </View>
          <Text style={st.body} testID="smart-pricing-explanation">{result.explanation}</Text>
          <Text style={st.caption} testID="smart-pricing-count">
            {result.compCount} comparable {result.compCount === 1 ? 'listing' : 'listings'} on Rhome
            {result.historicalFilledCount > 0 ? ` (${result.activeCompCount} active, ${result.historicalFilledCount} filled)` : ''}
            {' · '}{result.scope === 'neighborhood' ? 'Neighborhood' : 'Borough'}: {result.scopeLabel}
          </Text>
          {rentEditable ? (
            <Pressable onPress={use} accessibilityRole="button" testID="smart-pricing-use" style={st.use}>
              <Text style={st.useText}>{usedNow ? `Using ${usd(result.useRent)}/mo` : `Use ${usd(result.useRent)}/mo`}</Text>
            </Pressable>
          ) : (
            <Text style={st.caption} testID="smart-pricing-per-room-note">Your rent is worked out from the room prices, so Smart Pricing won't fill it in.</Text>
          )}
          {rentEditable ? <Text style={st.caption}>"Use" only fills the rent field. Nothing is saved or published until you do.</Text> : null}
        </>
      ) : (
        <Text style={st.body} testID="smart-pricing-empty">{result?.explanation ?? 'Not enough comparable listings in this area yet to suggest a price'}.</Text>
      )}
      {comps != null ? streetEasyLink : null}
    </View>
  );
}

const st = StyleSheet.create({
  card: { borderWidth: 1, borderColor: '#D9D9D9', backgroundColor: '#FAFAFA', borderRadius: 8, padding: 12, gap: 8, marginTop: 8, marginBottom: 16 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 16, lineHeight: 20, fontWeight: '700', color: '#111111' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rangeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  range: { fontSize: 20, lineHeight: 26, fontWeight: '800', color: '#111111' },
  median: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: '#111111', backgroundColor: '#FFE08A', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, borderWidth: 1, borderColor: '#E4E6EB' },
  pillText: { fontSize: 14, lineHeight: 18, fontWeight: '700', color: '#111111' },
  body: { fontSize: 15, lineHeight: 21, color: '#111111' },
  caption: { fontSize: 14, lineHeight: 18, color: '#444444' },
  use: { alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 14, borderRadius: 999, backgroundColor: '#FF5A4A', justifyContent: 'center' },
  useText: { fontSize: 16, lineHeight: 20, fontWeight: '700', color: '#111111' },
  link: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
  linkText: { fontSize: 14, lineHeight: 18, color: '#444444', textDecorationLine: 'underline' },
});

export default SmartPricingCard;
