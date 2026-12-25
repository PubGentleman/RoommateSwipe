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

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function cleanBreakdownValue(label: string, raw: string | null | undefined): string {
  if (!raw) return '';
  let s = String(raw).trim();
  // Format ISO dates (e.g. 2026-12-31 -> Dec 31, 2026).
  s = s.replace(/\b(\d{4})-(\d{2})-(\d{2})(?:T[0-9:.+-]+Z?)?\b/g, (full, y, mo, d) => {
    const mi = Number(mo), di = Number(d);
    return mi >= 1 && mi <= 12 && di >= 1 && di <= 31 ? `${MONTHS_SHORT[mi - 1]} ${di}, ${y}` : full;
  });
  if (label.toLowerCase() === 'rent') {
    if (/^\d{3,6}(?:\.\d{1,2})?$/.test(s)) s = `$${Math.round(Number(s)).toLocaleString('en-US')}/mo`;
    else s = s.replace(/\bRENT\s+(\d{3,6})\b/gi, (_m, n) => `$${Number(n).toLocaleString('en-US')}/mo`);
  }
  if (label.toLowerCase() === 'room type') {
    s = s.replace(/entire[_\s]apartment\s+sublet/gi, 'Entire apartment')
      .replace(/entire_apartment/gi, 'Entire apartment')
      .replace(/private_room/gi, 'Private room')
      .replace(/shared_room/gi, 'Shared room');
  }
  // Guard against old cached "This is a foot entire apartment" text.
  s = s.replace(/\bThis is a foot\s+/gi, 'This is an ');
  return s;
}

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
      ].map((r) => ({ ...r, value: cleanBreakdownValue(r.label, r.value) })).filter((r) => piSafeText(r.value))
    : (res?.logisticsTable?.length
        ? res.logisticsTable.map((r) => ({ ...r, value: cleanBreakdownValue(r.label, r.value) })).filter((r) => piSafeText(r.value))
        : local.rows);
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
              {piSafeText(b?.summary) ? <Text style={st.body}>{cleanBreakdownValue('summary', b!.summary)}</Text> : null}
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
