/**
 * "Apartment fit X%" + "You & the host Y%" on live-in listings (renters), and "You & them Y%" on interested renters (live-in hosts).
 * Web and iOS. The household score comes from the livein-host-score Edge Function (roommate algorithm, server-side); this file only
 * shows it. Tapping the score opens the breakdown ("Both early birds", "Different guest habits", ...).
 * Renders exactly the old Apartment fit row while LIVE_IN_HOST_MATCHING_ENABLED is off or the listing has no live-in host score.
 */
import React from 'react';
import { View, Text, Pressable, Modal, StyleSheet, ScrollView } from 'react-native';
import ApartmentFitRow, { fitColor } from './ApartmentFitRow';
import type { FitResult } from '../utils/apartmentFit';
import { LIVE_IN_HOST_MATCHING_ENABLED } from '../constants/liveInHostFlag';
import {
  requestRenterHostScore, requestHostRenterScore, subscribeLiveInScores, getCachedScore, hostPairKey, markHostBreakdownViewed, recordLiveInSignal,
} from '../services/liveInHostService';
import { isLiveInHostListing, type HouseholdScorePayload } from '../supabase/functions/_shared/liveInHost';

import { palette } from '../constants/tokens';
type ListingLike = { id: string; hostLivesIn?: boolean | null; host_lives_in?: boolean | null; roomType?: string | null; roomTypeRaw?: string | null; room_type?: string | null };

export function listingIsLiveIn(l: ListingLike | null | undefined): boolean {
  if (!l) return false;
  return isLiveInHostListing({ host_lives_in: l.hostLivesIn ?? l.host_lives_in ?? null, room_type: l.roomTypeRaw ?? l.room_type ?? l.roomType ?? null });
}

function useCached(key: string | null): HouseholdScorePayload | null {
  const [, force] = React.useReducer((x: number) => x + 1, 0);
  React.useEffect(() => (key ? subscribeLiveInScores(force) : undefined), [key]);
  return key ? getCachedScore(key)?.value ?? null : null;
}

/** Renter side: the "You & the host" payload for a listing, or null (not live-in, no answers, switch off, still loading). */
export function useRenterHostScore(listing: ListingLike | null | undefined, enabled: boolean = LIVE_IN_HOST_MATCHING_ENABLED): HouseholdScorePayload | null {
  const id = listing?.id ?? null;
  const live = enabled && listingIsLiveIn(listing);
  React.useEffect(() => { if (live && id) requestRenterHostScore(id, enabled); }, [live, id, enabled]);
  return useCached(live && id ? 'l:' + id : null);
}

/** Host side: "You & them" for a renter who reached out about one of my live-in listings. */
export function useHostRenterScore(listingId: string | null | undefined, renterId: string | null | undefined, enabled: boolean = LIVE_IN_HOST_MATCHING_ENABLED): HouseholdScorePayload | null {
  const ok = enabled && !!listingId && !!renterId;
  React.useEffect(() => { if (ok) requestHostRenterScore(listingId!, renterId!, enabled); }, [ok, listingId, renterId, enabled]);
  return useCached(ok ? 'h:' + hostPairKey(listingId!, renterId!) : null);
}

export function HouseholdScorePill({ label, payload, onPress, compact, readable = false }: { label: string; payload: HouseholdScorePayload; onPress: () => void; compact?: boolean; readable?: boolean }) {
  const c = fitColor(payload.score);
  return (
    <Pressable
      testID="household-score-pill"
      onPress={(e: any) => { e?.stopPropagation?.(); onPress(); }}
      accessibilityRole="button"
      accessibilityLabel={label + ' ' + payload.score + '%. Show why'}
      style={[st.pill, { borderColor: c + '66', backgroundColor: c + '1F' }, compact && { paddingVertical: 1 }]}
      hitSlop={6}
    >
      <Text style={[st.pillText, readable && { fontSize: 14 }, { color: c }]}>{label} {payload.score}%</Text>
      <Text style={[st.pillText, readable && { fontSize: 14 }, { color: c, marginLeft: 4 }]}>{'\u203A'}</Text>
    </Pressable>
  );
}

const BAND_TEXT: Record<string, string> = { strong: 'Strong match', partial: 'Partly aligned', different: 'Different' };
const BAND_COLOR: Record<string, string> = { strong: '#3ECF8E', partial: '#F5A623', different: '#E85D5D' };

export function HouseholdBreakdownSheet({
  visible, onClose, title, payload, onNotForMe, dark = false,
}: { visible: boolean; onClose: () => void; title: string; payload: HouseholdScorePayload | null; onNotForMe?: () => void; dark?: boolean }) {
  const ink = dark ? '#F2F2F2' : '#1A1A1A';
  const muted = dark ? '#A0A4AA' : '#5F6368';
  const bg = dark ? '#16181C' : '#FFFFFF';
  const line = dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
  if (!payload) return null;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={st.backdrop} onPress={onClose} accessibilityLabel="Close">
        <Pressable style={[st.sheet, { backgroundColor: bg }]} onPress={(e: any) => e?.stopPropagation?.()} testID="household-breakdown">
          <ScrollView contentContainerStyle={{ padding: 20 }}>
            <Text style={[st.title, { color: ink }]}>{title} · {payload.score}%</Text>
            <Text style={[st.sub, { color: muted }]}>How you'd live together: sleep, tidiness, noise, guests, smoking, pets and more. Rent, location and move-in are in Apartment fit.</Text>
            {payload.reasons.map((r) => (
              <Text key={r} style={[st.line, { color: ink }]}>{'\u2713'}  {r}</Text>
            ))}
            {payload.concern ? <Text style={[st.line, { color: '#F5A623' }]}>!  {payload.concern}</Text> : null}
            {(payload.notes ?? []).map((n) => <Text key={n} style={[st.note, { color: muted }]}>{n}</Text>)}
            {payload.rows.length ? (
              <View style={{ marginTop: 14, borderTopWidth: 1, borderTopColor: line, paddingTop: 10 }}>
                {payload.rows.map((r) => (
                  <View key={r.category} style={st.row}>
                    <Text style={[st.rowLabel, { color: ink }]}>{r.label}</Text>
                    <Text style={[st.rowBand, { color: BAND_COLOR[r.match] }]}>{BAND_TEXT[r.match]}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {payload.confidenceNote ? <Text style={[st.note, { color: muted }]}>{payload.confidenceNote}</Text> : null}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 18, justifyContent: 'flex-end' }}>
              {onNotForMe ? (
                <Pressable testID="household-not-for-me" onPress={onNotForMe} accessibilityRole="button" style={[st.btn, { borderColor: line, borderWidth: 1 }]}>
                  <Text style={[st.btnText, { color: muted }]}>Not my kind of household</Text>
                </Pressable>
              ) : null}
              <Pressable onPress={onClose} accessibilityRole="button" style={[st.btn, { backgroundColor: palette.coral }]}>
                <Text style={[st.btnText, { color: '#FFFFFF' }]}>Done</Text>
              </Pressable>
            </View>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/**
 * Drop-in replacement for <ApartmentFitRow> on listing cards and details. With a live-in host score it shows
 * "Apartment fit X%" and "You & the host Y%" side by side; otherwise it is exactly ApartmentFitRow.
 */
export function FitWithHostRow({
  listing, fit, ink, muted, compact, onPressPrompt, dark = false, enabled = LIVE_IN_HOST_MATCHING_ENABLED, readable = false,
}: {
  listing: ListingLike | null | undefined;
  fit: FitResult | null | undefined;
  ink?: string; muted?: string; compact?: boolean; onPressPrompt?: () => void; dark?: boolean; enabled?: boolean;
  /** A1 card typography: 14px floor. */
  readable?: boolean;
}) {
  const host = useRenterHostScore(listing, enabled);
  const [open, setOpen] = React.useState(false);
  const [thanks, setThanks] = React.useState(false);
  if (!host) return <ApartmentFitRow result={fit} ink={ink} muted={muted} compact={compact} onPressPrompt={onPressPrompt} readable={readable} />;
  const id = listing!.id;
  return (
    <View testID="fit-with-host-row">
      {fit ? <ApartmentFitRow result={fit} ink={ink} muted={muted} compact={compact} onPressPrompt={onPressPrompt} labelPrefix="Apartment fit" readable={readable} /> : null}
      <View style={[st.hostRow, compact && { marginTop: 4 }]}>
        <HouseholdScorePill label="You & the host" payload={host} compact={compact} readable={readable} onPress={() => { markHostBreakdownViewed(id); setOpen(true); }} />
        {!compact && host.reasons[0] ? <Text style={[st.reason, { color: ink ?? '#E8E8E8' }]} numberOfLines={1}>{host.reasons[0]}</Text> : null}
        {thanks ? <Text style={[st.reason, { color: muted ?? '#9AA0A6' }]} numberOfLines={1}>Thanks, noted for your roommate matches.</Text> : null}
      </View>
      <HouseholdBreakdownSheet
        visible={open}
        onClose={() => setOpen(false)}
        title="You & the host"
        payload={host}
        dark={dark}
        onNotForMe={() => { recordLiveInSignal({ event: 'renter_not_for_me', listingId: id }, enabled).catch(() => undefined); setOpen(false); setThanks(true); }}
      />
    </View>
  );
}

/** Host side: "You & them Y%" on an interested renter (inquiries / I'm Interested). Renders nothing without a score. */
export function HostRenterScorePill({ listingId, renterId, compact, dark = false, enabled = LIVE_IN_HOST_MATCHING_ENABLED }: { listingId?: string | null; renterId?: string | null; compact?: boolean; dark?: boolean; enabled?: boolean }) {
  const s = useHostRenterScore(listingId, renterId, enabled);
  const [open, setOpen] = React.useState(false);
  if (!s) return null;
  return (
    <View style={{ marginTop: compact ? 4 : 6 }} testID="host-renter-score">
      <HouseholdScorePill label="You & them" payload={s} compact={compact} onPress={() => setOpen(true)} />
      <HouseholdBreakdownSheet visible={open} onClose={() => setOpen(false)} title="You & them" payload={s} dark={dark} />
    </View>
  );
}

const st = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-start' },
  pillText: { fontSize: 11, fontWeight: '800' },
  hostRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  reason: { fontSize: 12, flexShrink: 1 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  sheet: { width: '100%', maxWidth: 440, maxHeight: '85%', borderRadius: 16, overflow: 'hidden' },
  title: { fontSize: 18, fontWeight: '800', marginBottom: 6 },
  sub: { fontSize: 13, lineHeight: 18, marginBottom: 12 },
  line: { fontSize: 14, lineHeight: 20, marginBottom: 6 },
  note: { fontSize: 12, lineHeight: 17, marginTop: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
  rowLabel: { fontSize: 13 },
  rowBand: { fontSize: 13, fontWeight: '700' },
  btn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
  btnText: { fontSize: 14, fontWeight: '700' },
});
