/**
 * Host: incoming whole-apartment tour requests and inquiries (draft 161), shown inside the host's existing Inquiries
 * screen. The host sees only what the renter chose to share (name, move-in, household size, pets, budget range, note).
 * No match or compatibility score. Actions: reply in the existing chat, confirm one of the renter's times, suggest
 * another time, decline, or close.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput, ActivityIndicator, ScrollView } from 'react-native';
import { Btn, Chip, Pill, Hint, type Palette } from './ui';
import {
  listHostApartmentInquiries, markApartmentInquiriesViewed, hostRespondApartmentInquiry, type ApartmentInquiry, type HostAction,
} from '../../services/apartmentInquiryService';
import {
  INQUIRY_STATUS_TONE, inquiryStatusLabel, isOpenInquiry, sortInquiriesBestFit, fmtTourTime, sharedSummaryLines, TOUR_SLOTS, nextNyDates, nyDayLabel, nyLocalToIso,
} from '../../utils/wholeApartment';
import { HostTourAvailabilityEditor, HostTourCalendar } from '../tours/HostTourTools';
import TourCalendarActions, { tourCalendarInputFromInquiry } from '../tours/TourCalendarActions';

export default function HostApartmentInquiries({
  p, onOpenChat, confirm, listingId, onCount, hasOtherInquiries = false, hideTours = false,
}: {
  p: Palette;
  onOpenChat: (matchId: string, otherId: string, otherName: string) => void;
  confirm: (message: string) => Promise<boolean>;
  /** Only this listing (host inbox listing filter). */
  listingId?: string | null;
  onCount?: (open: number) => void;
  /** Suppress the empty-state hint when room/listing inquiry cards are shown below. */
  hasOtherInquiries?: boolean;
  /** Batch 6 host inbox: no tour or showing UI. */
  hideTours?: boolean;
}) {
  const [rows, setRows] = useState<ApartmentInquiry[]>([]);
  const [available, setAvailable] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [suggest, setSuggest] = useState<Record<string, { day: string | null; slot: string | null }>>({});
  const [showPast, setShowPast] = useState(false);
  const days = nextNyDates(14);

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await listHostApartmentInquiries();
      setAvailable(r.available);
      const fresh = r.rows.filter((x) => x.status === 'sent').map((x) => x.id);
      if (fresh.length) { try { await markApartmentInquiriesViewed(fresh); } catch { /* shown as sent until next load */ } }
      setRows(r.rows.map((x) => (fresh.includes(x.id) ? { ...x, status: 'viewed' as const } : x)));
    } catch (e: any) { setError(e?.message || 'Could not load apartment inquiries.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const visibleRows = hideTours ? rows.filter((r) => r.kind !== 'tour') : rows;
  const scoped = listingId ? visibleRows.filter((r) => r.listingId === listingId) : visibleRows;
  const open = sortInquiriesBestFit(scoped.filter((r) => isOpenInquiry(r.status)));
  const past = scoped.filter((r) => !isOpenInquiry(r.status));
  useEffect(() => { onCount?.(open.length); }, [open.length]);

  const respond = async (r: ApartmentInquiry, action: HostAction, timeIso?: string | null) => {
    if (action === 'decline' && !(await confirm(`Decline ${r.otherName}'s inquiry? They'll be told this one won't work out.`))) return;
    if (action === 'close' && !(await confirm('Close this inquiry? It moves to Past.'))) return;
    setBusy(r.id); setError(null);
    try { await hostRespondApartmentInquiry(r.id, action, timeIso ?? null, notes[r.id]); setNotes({ ...notes, [r.id]: '' }); await load(); }
    catch (e: any) { setError(e?.message || 'Could not update.'); }
    finally { setBusy(null); }
  };

  if (loading) return hideTours ? null : <ActivityIndicator style={{ marginVertical: 16 }} color={p.primary} />;
  if (!available) return null;
  if (hideTours && !error && open.length === 0 && past.length === 0) return null;

  const renderRow = (r: ApartmentInquiry) => {
    const shared = sharedSummaryLines(r.shared);
    const sg = suggest[r.id] || { day: null, slot: null };
    const sgIso = sg.day && sg.slot ? nyLocalToIso(sg.day, sg.slot) : null;
    const futureTimes = r.proposedTimes.filter((t) => new Date(t).getTime() > Date.now());
    const openRow = isOpenInquiry(r.status);
    return (
      <View key={r.id} testID={`hostapt-row-${r.id}`} style={{ backgroundColor: p.card, borderRadius: 14, borderWidth: 1, borderColor: p.line, padding: 16, gap: 10 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: p.ink, fontWeight: '800', fontSize: 15 }}>{r.otherName} · {r.kind === 'tour' ? 'Tour request' : 'Inquiry'}</Text>
            <Text style={{ color: p.muted, fontSize: 12 }} numberOfLines={1}>{r.listingTitle || 'Your listing'} · whole apartment</Text>
          </View>
          <Pill p={p} label={inquiryStatusLabel(r.status)} tone={INQUIRY_STATUS_TONE[r.status] ?? 'neutral'} />
        </View>
        <View style={{ backgroundColor: p.bg, borderRadius: 10, padding: 10, gap: 3 }}>
          <Text style={{ color: p.ink2, fontSize: 12, fontWeight: '700' }}>What {r.otherName} shared</Text>
          <Text style={{ color: p.ink, fontSize: 13 }}>{shared.length ? shared.join(' · ') : 'Name only'}</Text>
          {r.note ? <Text style={{ color: p.ink2, fontSize: 13, fontStyle: 'italic' }}>“{r.note}”</Text> : null}
        </View>

        {!hideTours && r.status === 'tour_scheduled' && r.tourTime ? (
          <View style={{ gap: 6 }}>
            <Text style={{ color: p.success, fontWeight: '700' }}>Confirmed tour: {fmtTourTime(r.tourTime)}</Text>
            <TourCalendarActions p={p} role="host" autoSync={false} tour={tourCalendarInputFromInquiry(r)} />
          </View>
        ) : null}
        {!hideTours && r.status === 'tour_proposed' && r.hostProposedTime ? <Hint p={p}>You suggested {fmtTourTime(r.hostProposedTime)}. Waiting for {r.otherName}.</Hint> : null}

        {openRow && r.kind === 'tour' && r.status !== 'tour_scheduled' && r.status !== 'tour_proposed' ? (
          <View style={{ gap: 6 }}>
            <Hint p={p}>Times they offered (New York time). Accept one to confirm the tour:</Hint>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {futureTimes.length ? futureTimes.map((t) => (
                <Btn key={t} p={p} small label={`Accept ${fmtTourTime(t)}`} onPress={() => respond(r, 'confirm', t)} disabled={busy === r.id} testID={`hostapt-confirm-${r.id}`} />
              )) : <Hint p={p}>All their times have passed. Suggest a new one below.</Hint>}
            </View>
          </View>
        ) : null}

        {!hideTours && openRow && r.status !== 'tour_scheduled' ? (
          <View style={{ gap: 6 }}>
            <Hint p={p}>{r.kind === 'tour' ? 'Or counter-propose another time:' : 'Or counter-propose a tour time:'}</Hint>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {days.map((d) => <Chip key={d} p={p} label={nyDayLabel(d)} on={sg.day === d} onPress={() => setSuggest({ ...suggest, [r.id]: { ...sg, day: d } })} />)}
            </ScrollView>
            {sg.day ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                {TOUR_SLOTS.map((s) => <Chip key={s.key} p={p} label={s.label} on={sg.slot === s.key} onPress={() => setSuggest({ ...suggest, [r.id]: { ...sg, slot: s.key } })} />)}
                <Btn p={p} small kind="outline" label={sgIso ? `Counter-propose ${fmtTourTime(sgIso)}` : 'Pick a time'} disabled={!sgIso || busy === r.id}
                  onPress={() => respond(r, 'propose', sgIso)} testID={`hostapt-propose-${r.id}`} />
              </View>
            ) : null}
          </View>
        ) : null}

        {openRow ? (
          <TextInput value={notes[r.id] || ''} onChangeText={(v) => setNotes({ ...notes, [r.id]: v.slice(0, 300) })}
            placeholder="Note with your answer (optional), e.g. which buzzer to ring" placeholderTextColor={p.muted} accessibilityLabel="Note to the renter"
            style={{ borderWidth: 1, borderColor: p.line, borderRadius: 10, padding: 10, color: p.ink }} />
        ) : null}

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {r.matchId ? <Btn p={p} small kind="outline" label="Reply in chat" onPress={() => onOpenChat(r.matchId!, r.otherId, r.otherName)} testID={`hostapt-chat-${r.id}`} /> : null}
          {openRow && r.status !== 'tour_scheduled' ? <Btn p={p} small kind="ghost" label="Decline" onPress={() => respond(r, 'decline')} disabled={busy === r.id} testID={`hostapt-decline-${r.id}`} /> : null}
          {openRow && r.status === 'tour_scheduled' ? <Btn p={p} small kind="ghost" label="Close" onPress={() => respond(r, 'close')} disabled={busy === r.id} testID={`hostapt-close-${r.id}`} /> : null}
        </View>
      </View>
    );
  };

  return (
    <View style={{ gap: 12 }} testID="host-apartment-inquiries">
      {!hideTours ? <><HostTourCalendar p={p} />
      <HostTourAvailabilityEditor p={p} /></> : null}
      {error ? <Text style={{ color: p.danger }}>{error}</Text> : null}
      {!hideTours && open.length === 0 && !hasOtherInquiries ? <Hint p={p}>No whole-apartment tour requests or inquiries right now.</Hint> : open.map(renderRow)}
      {past.length ? (
        <View style={{ gap: 10 }}>
          <Btn p={p} small kind="ghost" label={showPast ? `Hide past (${past.length})` : `Show past (${past.length})`} onPress={() => setShowPast(!showPast)} />
          {showPast ? past.map(renderRow) : null}
        </View>
      ) : null}
    </View>
  );
}
