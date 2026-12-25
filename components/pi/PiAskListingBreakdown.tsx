/**
 * Listing Detail "Ask Pi" plain-English breakdown (CTO-61). Calls pi-listing-breakdown through
 * services/piLiveAiService.ts. When live Pi is paused it still shows the instant logistics breakdown returned by the
 * service (or a local one built from the listing row), with the paused note.
 */
import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { PiBadge, PI_POWERED_LABEL } from '../ui/PiBadge';
import { getPiListingBreakdown, PI_PAUSED_MESSAGE, type PiLiveResponse, type PiLogisticsRow } from '../../services/piLiveAiService';
import { localListingBreakdown } from '../../utils/piLocalListingBreakdown';
import { piSafeText } from '../../services/piDailyFeedModel';

type Budget = { budgetMin?: number | null; budgetMax?: number | null; budgetNoLimit?: boolean | null };

export function PiAskListingBreakdown({ listingId, listing, budget }: { listingId: string; listing?: any; budget?: Budget | null }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<PiLiveResponse | null>(null);

  const run = async () => {
    if (open) { setOpen(false); return; }
    setOpen(true);
    if (res || busy) return;
    setBusy(true);
    const r = await getPiListingBreakdown(listingId, budget ?? null);
    setRes(r);
    setBusy(false);
  };

  const b = res?.breakdown ?? null;
  const local = localListingBreakdown(listing);
  const rows: PiLogisticsRow[] = b
    ? [
        { label: 'Rent', value: b.rent },
        { label: 'Room type', value: b.roomType },
        { label: 'Neighborhood & transit', value: b.neighborhoodLogistics },
        { label: 'Move-in & lease', value: b.moveInAndLease },
        { label: 'House rules', value: b.houseRules },
      ].filter((r) => piSafeText(r.value))
    : (res?.logisticsTable?.length ? res.logisticsTable.filter((r) => piSafeText(r.value)) : local.rows);
  const questions = (b?.hostQuestions?.length ? b.hostQuestions : local.hostQuestions).map((q) => piSafeText(q)).filter(Boolean).slice(0, 2) as string[];
  const paused = res && !res.live ? (res.message ?? PI_PAUSED_MESSAGE) : null;

  return (
    <View style={st.wrap} testID="pi-ask-listing">
      <Pressable onPress={run} style={st.btn} accessibilityRole="button" accessibilityLabel="Ask Pi for a plain-English breakdown of this listing" accessibilityState={{ expanded: open, busy }} testID="pi-ask-listing-button">
        <PiBadge size={28} />
        <Text style={st.btnText}>{open ? 'Hide Pi breakdown' : 'Ask Pi'}</Text>
      </Pressable>
      {open ? (
        <View style={st.panel} testID="pi-ask-listing-panel">
          {busy ? <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><ActivityIndicator color="#111111" /><Text style={st.body}>Pi is breaking down this listing…</Text></View> : null}
          {!busy && res ? (
            <>
              {paused ? <Text style={st.paused}>{paused}</Text> : null}
              {piSafeText(b?.summary) ? <Text style={st.body}>{b!.summary}</Text> : null}
              <View style={st.table}>
                {rows.map((r) => (
                  <View key={r.label} style={st.tr}>
                    <Text style={st.label}>{r.label}</Text>
                    <Text style={st.value}>{r.value}</Text>
                  </View>
                ))}
              </View>
              {res.budgetDelta?.label && piSafeText(res.budgetDelta.label) ? <Text style={st.body}>{res.budgetDelta.label}</Text> : null}
              {(res.whyYouMatch ?? []).map((w) => piSafeText(w)).filter(Boolean).map((w, i) => <Text key={i} style={st.body}>• {w}</Text>)}
              <Text style={st.label}>QUESTIONS TO ASK THE HOST</Text>
              {questions.map((q, i) => <Text key={i} style={st.body}>{i + 1}. {q}</Text>)}
              <Text style={st.attrib}>{PI_POWERED_LABEL}</Text>
            </>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { marginVertical: 12, gap: 8 },
  btn: { alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 12, borderRadius: 4, backgroundColor: '#FFB000', borderWidth: 1, borderColor: '#111111', flexDirection: 'row', alignItems: 'center', gap: 8 },
  btnText: { fontSize: 16, lineHeight: 20, fontWeight: '700', color: '#111111' },
  panel: { borderWidth: 1, borderColor: '#111111', backgroundColor: '#FFFFFF', padding: 12, gap: 8 },
  paused: { fontSize: 14, lineHeight: 20, color: '#7A4B00', backgroundColor: '#FFF1D6', padding: 8 },
  body: { fontSize: 15, lineHeight: 21, color: '#111111' },
  table: { borderWidth: 1, borderColor: '#111111' },
  tr: { paddingHorizontal: 10, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#111111', gap: 2 },
  label: { fontSize: 14, lineHeight: 18, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase', color: '#4A4F55' },
  value: { fontSize: 15, lineHeight: 21, color: '#111111' },
  attrib: { fontSize: 14, lineHeight: 18, color: '#4A4F55', textAlign: 'right' },
});
